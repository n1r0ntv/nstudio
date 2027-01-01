"""Local-only integrations. Keys can be stored only via Windows DPAPI; no publishing without a UI confirmation."""
import http.client
import base64, json, re, subprocess, sys, tempfile, shutil, threading, time, os, math
from collections import deque
from concurrent.futures import ThreadPoolExecutor
import credential_store as credentials
from pathlib import Path
from urllib.request import Request, urlopen, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from urllib.parse import urlsplit, urljoin
from datetime import date, datetime, timezone

def find_tool(name):
    """Return a real executable for ffmpeg/ffprobe. On Windows, PATH can hold
    .cmd/.bat launcher shims from other apps; cmd.exe re-parses their arguments,
    which breaks yt-dlp's FFmpeg calls (seen: 'Trailing option(s) found')."""
    if os.name != 'nt': return shutil.which(name)
    for folder in os.environ.get('PATH', '').split(os.pathsep):
        candidate = Path(folder.strip('"')) / (name + '.exe')
        if folder and candidate.is_file(): return str(candidate)
    roots = [Path(os.environ.get('LOCALAPPDATA', '')) / 'Microsoft' / 'WinGet' / 'Packages']
    for root in roots:
        if root.is_dir():
            for candidate in sorted(root.glob('Gyan.FFmpeg*/*/bin/' + name + '.exe'), reverse=True):
                if candidate.is_file(): return str(candidate)
    found = shutil.which(name)
    return found if found and found.lower().endswith('.exe') else None

SLUG = re.compile(r'[A-Za-z0-9_-]{1,60}\Z')
CLIP = re.compile(r'https://(?:www\.)?kick\.com/[A-Za-z0-9_-]{1,60}/clips/[A-Za-z0-9_-]{1,100}\Z')
BUFFER_LOCK = threading.Lock()
STATE = {'key': '', 'channels': {}, 'asset': None, 'expires_on': None}
SAVED_ERROR = ''
MAX_UPLOAD = 100 * 1024**2
# Three minutes of a high-bitrate stream is over 180 MiB. Keep in step with CLIP_LIMIT in dist/integrations.js.
MAX_CLIP = 256 * 1024**2

class NoProviderRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Never forward an Authorization header to a redirected endpoint.
        return None

PROVIDER_OPENER = build_opener(NoProviderRedirect())

def request_json(url, data=None, headers=None, timeout=60):
    try:
        with PROVIDER_OPENER.open(Request(url, data=data, headers=headers or {}), timeout=timeout) as response:
            return json.loads(response.read(8*1024**2))
    except HTTPError as exc:
        # Do not echo request headers or private credentials.
        raise RuntimeError(f'Provider returned HTTP {exc.code}. Check permissions, account and service availability.') from None

def graphql(query, variables, key):
    result = request_json('https://api.buffer.com', json.dumps({'query':query,'variables':variables}).encode(), {'Content-Type':'application/json','Authorization':'Bearer '+key})
    if result.get('errors'): raise RuntimeError(str(result['errors'][0].get('message','Buffer rejected request')).replace(key,'[redacted]')[:300])
    return result['data']

def connect(key):
    if not isinstance(key,str) or not 10 <= len(key) <= 4096 or any(c.isspace() for c in key): raise ValueError('Enter a valid Buffer API key.')
    channels = {}
    orgs = graphql('query { account { organizations { id name } } }', {}, key)['account']['organizations']
    for org in orgs:
        oid = org['id']
        # JSON string literals are safe here, including escaped quotes.
        rows = graphql('query { channels(input:{organizationId:'+json.dumps(oid)+'}) { id name displayName service isQueuePaused } }',{},key)['channels']
        for row in rows:
            if str(row['service']).lower() in ('instagram','tiktok','youtube','twitter'):
                channels[row['id']] = {**row,'org':oid,'organization':org.get('name','')}
    STATE.update(key=key,channels=channels,asset=None,upload=None)
    return list(channels.values())

def expiry_date(value):
    if value in (None, ''):
        return None
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        raise ValueError('Enter a valid Buffer key expiration date.')
    return date.fromisoformat(value).isoformat()

def session_status(message=''):
    return {'channels':list(STATE['channels'].values()), 'connected':bool(STATE['key']), 'saved':credentials.exists(), 'message':message, 'expires_on':STATE.get('expires_on')}


def connect_and_remember(key, remember=True, expires_on=None):
    global SAVED_ERROR
    expires_on = expiry_date(expires_on)
    connect(key)  # Validate before replacing an existing saved key.
    STATE['expires_on'] = expires_on
    SAVED_ERROR = ''
    try:
        if remember:
            credentials.save(key, expires_on)
        else:
            credentials.remove()
    except Exception:
        # Never silently claim that saving succeeded. A previous key might remain.
        return session_status('Connected for this session, but Windows could not update the saved key. Check storage or use Forget key.')
    return session_status('Buffer connected. Key encrypted and saved on this PC.' if remember else 'Buffer connected for this session only.')


def restore_session(retry=False):
    global SAVED_ERROR
    if retry and STATE['key']:
        connect(STATE['key'])
        SAVED_ERROR=''
    elif not STATE['key'] and credentials.exists() and (retry or not SAVED_ERROR):
        try:
            record = credentials.load_record()
            STATE['expires_on'] = expiry_date(record.get('expires_on'))
            connect(record['key'])
            SAVED_ERROR = ''
        except Exception:
            SAVED_ERROR = 'Saved key could not reconnect. Check your internet, retry, or enter a replacement if the key expired.'
    return session_status(SAVED_ERROR or ('Buffer connected with saved key.' if STATE['key'] and credentials.exists() else ''))


def remember_session(remember):
    if not STATE['key']: raise ValueError('Connect Buffer first.')
    if remember: credentials.save(STATE['key'], STATE.get('expires_on'))
    else: credentials.remove()
    return session_status('Key encrypted and saved on this PC.' if remember else 'Key retained only for this session.')


def forget_session():
    global SAVED_ERROR
    STATE.update(key='',channels={},asset=None,upload=None,expires_on=None)
    SAVED_ERROR = ''
    try:
        credentials.remove()
    except Exception:
        SAVED_ERROR = 'Disconnected, but Windows could not delete the saved key. Retry Forget key before restarting.'
    return session_status(SAVED_ERROR or 'Disconnected. Saved key removed from this PC.')


MAX_VIDEO = 1024 ** 3
PART_BYTES = 8 * 1024 ** 2
UPLOAD_ENDPOINT = 'https://uploads.buffer.com/uploads'


def _asset(result, org):
    if result.get('status') != 'ready' or not result.get('id') or result.get('type') != 'video':
        raise RuntimeError('Buffer did not return a ready video. No post was created.')
    STATE['asset'] = {'id': result['id'], 'org': org}
    return STATE['asset']


def _upload_headers(org, size):
    enc = lambda s: base64.b64encode(s.encode()).decode()
    return {'Authorization': 'Bearer '+STATE['key'], 'Tus-Resumable': '1.0.0',
            'Upload-Length': str(size), 'Upload-Metadata':
                f'filename {enc("nstudio.mp4")},organizationId {enc(org)}'}


def upload_part(data, org, offset, size, transfer):
    """Bound memory and keep the private tus URL on this PC. No post is
    created until the client explicitly submits the completed asset ID."""
    from urllib.parse import urljoin
    import secrets
    if not STATE['key'] or not any(c['org']==org for c in STATE['channels'].values()):
        raise ValueError('Connect a Buffer account first.')
    if not 0 < len(data) <= PART_BYTES or not 0 <= offset < size <= MAX_VIDEO or offset+len(data)>size:
        raise ValueError('Invalid video part.')
    job = STATE.get('upload')
    if not offset:
        if b'ftyp' not in data[:32]:
            raise ValueError('Choose a valid MP4.')
        if size == len(data):
            return upload_video(data, org)
        STATE.update(asset=None, upload=None)
        req = Request(UPLOAD_ENDPOINT, data=b'', headers=_upload_headers(org,size))
        with PROVIDER_OPENER.open(req, timeout=60) as r:
            location = urljoin(UPLOAD_ENDPOINT, r.headers.get('Location') or '')
            dest = urlsplit(location)
            if r.status != 201 or dest.scheme != 'https' or dest.netloc != 'uploads.buffer.com' or location==UPLOAD_ENDPOINT:
                raise RuntimeError('Buffer did not confirm the video upload location.')
        job = STATE['upload'] = dict(org=org, size=size, offset=0, location=location,
                                     transfer=secrets.token_hex(16))
    elif not job or (job['org'], job['size'], job['offset'], job['transfer']) != (org,size,offset,transfer):
        raise ValueError('Upload session changed. Start the video upload again.')
    headers = {'Authorization':'Bearer '+STATE['key'], 'Tus-Resumable':'1.0.0'}
    next_offset = offset+len(data)
    for attempt in range(2):
        req = Request(job['location'], data=data, method='PATCH', headers={
            **headers, 'Upload-Offset':str(offset), 'Content-Type':'application/offset+octet-stream'})
        try:
            with PROVIDER_OPENER.open(req, timeout=180) as r:
                if next_offset==size and r.status==200:
                    result = _asset(json.loads(r.read(1024**2)),org)
                    STATE['upload']=None
                    return result
                if r.status!=204 or next_offset==size or int(r.headers.get('Upload-Offset',-1))!=next_offset:
                    raise RuntimeError('Buffer did not acknowledge this video part.')
                break
        except HTTPError:
            raise
        except (OSError, http.client.HTTPException):
            if attempt: raise
            # Never blindly replay a PATCH after a lost acknowledgement.
            with PROVIDER_OPENER.open(Request(job['location'],method='HEAD',headers=headers),timeout=30) as check:
                confirmed=int(check.headers.get('Upload-Offset',-1))
            if confirmed==next_offset and confirmed<size: break
            if confirmed!=offset: raise RuntimeError('Upload interrupted. Start the upload again.')
    job['offset']=next_offset
    return {'transfer':job['transfer'],'offset':next_offset}


def upload_video(data, org):
    if not STATE['key']: raise ValueError('Connect Buffer first.')
    if not any(c['org']==org for c in STATE['channels'].values()): raise ValueError('Unknown organization.')
    if not 0<len(data)<=MAX_UPLOAD or b'ftyp' not in data[:32]: raise ValueError('Choose an MP4 of up to 100 MiB.')
    STATE.update(asset=None,upload=None)
    result=request_json(UPLOAD_ENDPOINT,data,{**_upload_headers(org,len(data)),'Content-Type':'application/offset+octet-stream'},timeout=300)
    return _asset(result,org)

def publish(data):
    if not STATE['key'] or not STATE['asset']: raise ValueError('Connect and upload the video first.')
    mode=data.get('mode'); selected=data.get('channels'); asset=STATE['asset']
    if data.get('assetId')!=asset['id']:
        raise ValueError('The upload changed in another window. Recheck your video and upload again.')
    if mode not in ('shareNow','customScheduled') or not isinstance(selected,list) or not 1<=len(selected)<=4: raise ValueError('Choose channels and a posting mode.')
    if len(set(selected))!=len(selected) or any(i not in STATE['channels'] or STATE['channels'][i]['org']!=asset['org'] for i in selected): raise ValueError('Invalid channels or mixed organizations.')
    due=None
    if mode=='customScheduled':
        due=datetime.fromisoformat(data.get('dueAt','').replace('Z','+00:00'))
        if due.tzinfo is None or due<=datetime.now(timezone.utc): raise ValueError('Choose a future scheduled time.')
    text=str(data.get('text',''))[:5000]; title=str(data.get('title','')).strip()[:100]; results=[]
    if any(str(STATE['channels'][i]['service']).lower()=='youtube' for i in selected) and not title: raise ValueError('YouTube requires a title.')
    per_channel=data.get('channelText',{})
    if not isinstance(per_channel,dict): raise ValueError('Invalid channel captions.')
    thumbnail=data.get('thumbnailOffset')
    if thumbnail is not None and (type(thumbnail) is not int or not 0<=thumbnail<=3600000): raise ValueError('Invalid cover frame time.')
    covers=data.get('channelCover',{})
    if not isinstance(covers,dict) or any(k not in selected or type(v) is not int or not 0<=v<=3600000 for k,v in covers.items()): raise ValueError('Invalid platform cover frame.')
    # Consume before the first mutation to prevent duplicate submits.
    STATE['asset']=None
    for i in selected:
        service=str(STATE['channels'][i]['service']).lower()
        item={'channelId':i,'text':text,'mode':mode,'schedulingType':'automatic','assets':[{'video':{'id':asset['id']}}],'saveToDraft':False,'needsApproval':False}
        if i in per_channel: item['text']=str(per_channel[i])[:5000]
        offset=covers.get(i,thumbnail)
        if offset is not None and service in ('instagram','tiktok'): item['assets'][0]['video']['metadata']={'thumbnailOffset':offset}
        if due: item['dueAt']=due.isoformat()
        if service=='instagram':
            item['metadata']={'instagram':{'type':'reel','shouldShareToFeed':bool(data.get('shareToFeed',True))}}
            if data.get('firstComment'): item['metadata']['instagram']['firstComment']=str(data['firstComment'])[:2200]
        if service=='youtube': item['metadata']={'youtube':{'title':title,'categoryId':'20','type':'short','madeForKids':bool(data.get('madeForKids'))}}
        try:
            result=graphql('mutation Create($input:CreatePostInput!){createPost(input:$input){... on PostActionSuccess{post{id dueAt status}} ... on MutationError{message}}}',{'input':item},STATE['key'])['createPost']
            if not result.get('post',{}).get('id'): raise RuntimeError(result.get('message','Buffer did not confirm creation.'))
            results.append({'id':i,'post':result['post']['id'],'dueAt':result['post'].get('dueAt'),'status':result['post'].get('status'),'ok':True})
        except Exception as exc: results.append({'id':i,'ok':False,'message':str(exc)[:300]})
    return results


POST_STATES = {'scheduled','sent','error','sending','needs_approval'}

def list_posts(data):
    if not STATE['key']: raise ValueError('Connect Buffer first.')
    cid=data.get('channel'); channel=STATE['channels'].get(cid)
    if not channel: raise ValueError('Choose a connected channel.')
    status=data.get('status','scheduled')
    if status not in POST_STATES: raise ValueError('Unknown post status.')
    cursor=data.get('cursor')
    if cursor is not None and (not isinstance(cursor,str) or len(cursor)>2048): raise ValueError('Invalid page cursor.')
    after=', after:'+json.dumps(cursor) if cursor else ''
    query='query { posts(first:20'+after+', input:{organizationId:'+json.dumps(channel['org'])+', filter:{channelIds:['+json.dumps(cid)+'],status:['+status+']}}) { edges { node { id text dueAt channelId status sentAt externalLink schedulingType notificationStatus error{message} } } pageInfo { hasNextPage endCursor } } }'
    result=graphql(query,{},STATE['key'])['posts']; rows=[e['node'] for e in result['edges'] if e['node'].get('channelId')==cid]
    return {'rows':rows,'pageInfo':result['pageInfo']}

def post_status(data):
    if not STATE['key']: raise ValueError('Connect Buffer first.')
    channel=STATE['channels'].get(data.get('channel')); pid=data.get('id')
    if not channel or not isinstance(pid,str) or not 1<=len(pid)<=200: raise ValueError('Invalid post or channel.')
    query='query { post(input:{id:'+json.dumps(pid)+'}) { id channelId status dueAt sentAt externalLink schedulingType notificationStatus error{message} } }'
    post=graphql(query,{},STATE['key']).get('post')
    if not post or post.get('channelId')!=data.get('channel'): raise ValueError('Post not found on this channel.')
    return post

def edit_post(data):
    if not STATE['key']: raise ValueError('Connect Buffer first.')
    cid=data.get('channel'); channel=STATE['channels'].get(cid); pid=data.get('id')
    if not channel or not isinstance(pid,str) or not 1<=len(pid)<=200: raise ValueError('Invalid post or channel.')
    # Recheck the target against its live channel and status before any write.
    query='query { post(input:{id:'+json.dumps(pid)+'}) { id channelId status } }'
    post=graphql(query,{},STATE['key']).get('post')
    if not post or post.get('channelId')!=cid or post.get('status')!='scheduled':
        raise ValueError('Only scheduled posts can be changed here. Refresh the list.')
    mode=data.get('mode'); item={'id':pid}
    if mode in ('shareNow','customScheduled'):
        item.update(mode=mode,saveToDraft=False)
        if mode=='customScheduled':
            due=datetime.fromisoformat(str(data.get('dueAt','')).replace('Z','+00:00'))
            if due.tzinfo is None or due<=datetime.now(timezone.utc): raise ValueError('Choose a future scheduled time.')
            item['dueAt']=due.isoformat()
    elif mode!='keep': raise ValueError('Choose an editing action.')
    if 'text' in data: item['text']=str(data['text'])[:5000]
    if len(item)==1: raise ValueError('No changes selected.')
    result=graphql('mutation Edit($input:EditPostInput!){editPost(input:$input){... on PostActionSuccess{post{id dueAt status}} ... on MutationError{message}}}',{'input':item},STATE['key'])['editPost']
    if not result.get('post',{}).get('id'): raise RuntimeError(result.get('message','Buffer did not confirm the change.'))
    return result['post']

def cancel_scheduled_post(data):
    # Recheck status and ownership immediately before the mutation; never delete a sent post.
    post=post_status(data)
    if post.get('status')!='scheduled': raise ValueError('Only scheduled posts can be cancelled. Refresh the list.')
    result=graphql('mutation { deletePost(input:{id:'+json.dumps(post['id'])+'}) { ... on DeletePostSuccess { id } ... on MutationError { message } } }',{},STATE['key'])['deletePost']
    if result.get('id')!=post['id']: raise RuntimeError(result.get('message','Buffer did not confirm cancellation.'))
    return {'id':post['id'],'cancelled':True}

def post_metrics(data):
    post=post_status(data)
    if post.get('status')!='sent': raise ValueError('Metrics are only available for sent posts.')
    query='query { post(input:{id:'+json.dumps(post['id'])+'}) { id channelId metrics { name type unit value } metricsUpdatedAt } }'
    result=graphql(query,{},STATE['key']).get('post')
    if not result or result.get('channelId')!=data.get('channel'): raise ValueError('Post not found on this channel.')
    return {'metrics':result.get('metrics') or [],'metricsUpdatedAt':result.get('metricsUpdatedAt')}


def canonical_kick_clip(url, slug=None, clip_id=None):
    """Accept both Kick page formats; never use arbitrary media URLs."""
    from urllib.parse import parse_qs
    if isinstance(url, str):
        try:
            u=urlsplit(url)
            if u.scheme=='https' and u.netloc.lower() in ('kick.com','www.kick.com'):
                path=u.path.strip('/').split('/')
                candidate=path[2] if len(path)==3 and path[1]=='clips' else parse_qs(u.query).get('clip',[''])[0] if len(path)==1 else ''
                if SLUG.fullmatch(path[0]) and re.fullmatch(r'clip_[A-Za-z0-9_-]{1,95}',candidate):
                    return f'https://kick.com/{path[0].lower()}/clips/{candidate}'
        except ValueError: pass
    if isinstance(slug,str) and SLUG.fullmatch(slug) and isinstance(clip_id,str) and re.fullmatch(r'clip_[A-Za-z0-9_-]{1,95}',clip_id):
        return f'https://kick.com/{slug}/clips/{clip_id}'
    return None

KICK_FEED_CACHE = {}

def yt_command(env):
    # Startup verifies a pre-existing executable before setting this process-local path.
    exe=env.get('NSTUDIO_YTDLP_EXE')
    return [exe] if exe and Path(exe).is_file() else [sys.executable,'-m','yt_dlp']


def kick_feed(slug, sort, env, period='all', limit=30, *, force=False):
    if not isinstance(slug,str) or not SLUG.fullmatch(slug): raise ValueError('Use the streamer channel name only.')
    sort='view' if sort=='view' else 'date'
    period=period if period in ('day','week','month','all') else 'all'
    limit=limit if type(limit) is int and limit in (30,60,100,150) else 30
    key=(slug.lower(),sort,period,limit)
    cached=KICK_FEED_CACHE.get(key)
    if not force and cached and time.monotonic()-cached[0]<25: return cached[1]
    cmd=yt_command(env)+['--ignore-config','--flat-playlist','--playlist-end',str(limit),'--dump-single-json','--socket-timeout','15','--retries','1','--',f'https://kick.com/{slug}/clips?sort={sort}&range={period}']
    result=subprocess.run(cmd,env=env,capture_output=True,timeout=90)
    if result.returncode: raise RuntimeError(kick_error(result, 'Kick clip feed unavailable'))
    data=json.loads(result.stdout)
    entries=data.get('entries') if isinstance(data,dict) else None
    if not isinstance(entries,list): raise RuntimeError('Kick did not return a clip list. Check the optional importer version.')
    clips=[]; seen=set()
    for e in entries:
        if not isinstance(e,dict): continue
        url=canonical_kick_clip(e.get('url')) or canonical_kick_clip(e.get('webpage_url')) or canonical_kick_clip(None,slug,e.get('id'))
        if not url or url.split('/')[3].lower()!=slug.lower() or url.lower() in seen: continue
        seen.add(url.lower())
        item={k:e.get(k) for k in ('id','title','duration','view_count','timestamp','thumbnail')}|{'url':url}
        item['channel_name']=e.get('channel') or e.get('uploader') or slug
        for candidate in (e.get('playback_url'),e.get('clip_url'),e.get('video_url'),e.get('url')):
            try: item['media_url']=public_clip_media(candidate);break
            except (ValueError,TypeError): pass
        categories=e.get('categories')
        item['category']=categories[0] if isinstance(categories,list) and categories and isinstance(categories[0],str) else ''
        if not item['thumbnail']:
            candidates=e.get('thumbnails') or []
            if isinstance(candidates,list):
                item['thumbnail']=next((t.get('url') for t in reversed(candidates) if isinstance(t,dict) and isinstance(t.get('url'),str)),None)
        if isinstance(item.get('timestamp'),(int,float)) and item['timestamp']>10**12: item['timestamp']/=1000
        for field in ('duration','view_count','timestamp'):
            try:
                value=float(item[field]); item[field]=value if math.isfinite(value) and value>=0 else None
            except (TypeError,ValueError,OverflowError): item[field]=None
        if not isinstance(item.get('timestamp'),(int,float)):
            for field in ('release_timestamp','upload_date','timestamp','created_at'):
                value=e.get(field)
                if not value: continue
                try:
                    if field=='upload_date':
                        stamp=datetime.strptime(str(value),'%Y%m%d').replace(tzinfo=timezone.utc).timestamp()
                    elif field=='created_at':
                        stamp=datetime.fromisoformat(str(value).replace('Z','+00:00')).timestamp()
                    else:
                        stamp=int(value)
                        if stamp>10**12: stamp/=1000
                    item['timestamp']=stamp
                    break
                except (ValueError,TypeError,OverflowError): continue
        clips.append(item)
    metric='timestamp' if sort=='date' else 'view_count'
    clips.sort(key=lambda c:c[metric] if isinstance(c[metric],(float,int)) else -1,reverse=True)
    rows=clips[:limit]
    if len(KICK_FEED_CACHE)>=24: KICK_FEED_CACHE.pop(next(iter(KICK_FEED_CACHE)))
    KICK_FEED_CACHE[key]=(time.monotonic(),rows)
    return rows

def kick_error(result, prefix):
    # Give actionable categories, never log private URLs, cookies or provider headers.
    raw=getattr(result,'stderr',b'')
    text=(raw.decode('utf-8','replace') if isinstance(raw,bytes) else str(raw)).lower()
    if '403' in text or 'forbidden' in text: return prefix+'. Kick refused access (403). Try Watch on Kick or update the importer.'
    if 'sign in to confirm' in text or 'not a bot' in text or 'confirm you' in text: return prefix+': YouTube asked us to sign in to prove we are not a bot. Press Update importer (fixes most cases) or use an included loop.'
    if 'cookies' in text and 'sign in' in text: return prefix+': YouTube asked us to sign in to prove we are not a bot. Press Update importer (fixes most cases) or use an included loop.'
    if '404' in text or 'not found' in text: return prefix+'. Clip unavailable or removed (404).'
    if '429' in text or 'too many requests' in text: return prefix+'. Kick is rate limiting requests; retry later.'
    if 'timed out' in text or 'timeout' in text: return prefix+'. Network timed out; retry.'
    if 'requested format' in text or 'no video formats' in text: return prefix+'. No usable video format returned by Kick.'
    if 'impersonat' in text: return prefix+'. Networking dependency unavailable. Use Update importer.'
    if 'unable to extract' in text or 'unsupported url' in text or 'clip source url' in text: return prefix+'. Clip extractor is outdated or the provider changed its response. Use Update importer.'
    if 'no module named' in text or 'no such option' in text or 'unrecognized arguments' in text: return prefix+'. Installed importer is incompatible. Use Update importer.'
    if 'resolve host' in text or 'name resolution' in text or 'getaddrinfo' in text: return prefix+'. DNS could not resolve Kick.'
    if 'certificate' in text or 'ssl' in text: return prefix+'. TLS/certificate failure. Check Windows time and network.'
    if 'ffmpeg' in text: return prefix+'. FFmpeg could not process the video or audio.'
    # Report the actual last provider error, stripping potentially signed URLs or credentials.
    lines=(raw.decode('utf-8','replace') if isinstance(raw,bytes) else str(raw)).splitlines()
    detail=next((line.split('ERROR:',1)[-1].strip() for line in reversed(lines) if 'ERROR:' in line),'')
    if detail and not re.search(r'cookie|authorization|bearer|token|secret|password|header',detail,re.I):
        detail=re.sub(r'https?://[^\s]+','[URL]',detail)
        detail=re.sub(r'[A-Za-z]:\\[^\r\n]+','[local path]',detail)
        detail=re.sub(r'[^\x20-\x7e]+',' ',detail)[:180]
        return prefix+': '+detail
    return prefix+f' failed (exit {getattr(result,"returncode","unknown")}). Use Update importer or Open on Kick.'


def is_mp4(path):
    if not path.is_file() or not 12<=path.stat().st_size<=MAX_CLIP: return False
    with path.open('rb') as f:
        head=f.read(32)
    return head[4:8]==b'ftyp' and int.from_bytes(head[:4],'big')>=8


def remux_clip(source, path, ffmpeg):
    """Convert the container, not the video quality. No re-encoding."""
    if is_mp4(source):
        if source != path: source.replace(path)
        return
    if not ffmpeg: raise RuntimeError('MP4 conversion needs FFmpeg. Update the importer in Streamers.')
    result=subprocess.run([ffmpeg,'-nostdin','-hide_banner','-loglevel','error','-y','-i',str(source),'-map','0:v:0','-map','0:a:0?','-c','copy','-movflags','+faststart',str(path)],capture_output=True,timeout=90)
    if result.returncode or not is_mp4(path):
        path.unlink(missing_ok=True)
        raise RuntimeError('Kick returned media that could not be remuxed to MP4. Try another clip.')


# Use public media URLs from the clip listing when available. No arbitrary host,
# redirects, encrypted manifests or remote playlist execution is permitted.
def public_clip_media(value, base=None):
    if not isinstance(value,str) or len(value)>4096: raise ValueError('Invalid Kick media URL.')
    url=urljoin(base,value) if base else value
    u=urlsplit(url)
    if u.scheme!='https' or u.netloc.lower()!='clips.kick.com' or not u.path.startswith('/clips/') or u.fragment:
        raise ValueError('Unsupported public Kick media URL.')
    return url


def clip_sources(payload, clip_id, slug):
    """Extract only the requested public clip, including modern nested metadata."""
    if not isinstance(payload,dict): return []
    body=payload.get('data',payload)
    if not isinstance(body,dict): body=payload
    clip=payload.get('clip') if isinstance(payload.get('clip'),dict) else body.get('clip',body)
    if not isinstance(clip,dict): return []
    if clip.get('id') and clip['id']!=clip_id: return []
    if clip.get('privacy') and clip['privacy']!='public': return []
    channel=clip.get('channel')
    if isinstance(channel,dict) and channel.get('slug') and str(channel['slug']).lower()!=slug.lower(): return []
    result=[]
    for key in ('playback_url','clip_url','video_url','playbackUrl','videoUrl','media_url'):
        value=clip.get(key)
        if isinstance(value,dict): value=value.get('url') or value.get('hls') or value.get('mp4')
        try:
            value=public_clip_media(value)
            if value not in result: result.append(value)
        except (ValueError,TypeError): pass
    return result


def clip_failure(exc):
    """Bounded diagnostic without signed URLs, request headers, or local paths."""
    if isinstance(exc,HTTPError): return f'HTTP {exc.code}'
    if isinstance(exc,subprocess.TimeoutExpired): return 'process timed out'
    if isinstance(exc,ValueError): return 'invalid or unsupported media URL/response'
    if isinstance(exc,RuntimeError): return re.sub(r'https?://[^\s]+','[URL]',str(exc))[:160]
    from urllib.error import URLError
    if isinstance(exc,URLError): return 'network/DNS/TLS connection failed'
    return type(exc).__name__


# A clip nobody opened yet takes Kick about a second per piece, so pieces are fetched side by side.
CLIP_WORKERS = 8
# One import runs at a time (local_server.LOCK); the editor polls this for its progress bar.
IMPORT_PROGRESS = {'done':0,'total':0}

def direct_clip_media(src,path,ffmpeg,runner=None,env=None,overall_deadline=None):
    src=public_clip_media(src)
    deadline=overall_deadline or time.monotonic()+240
    remaining=MAX_CLIP
    budget=threading.Lock();stop=threading.Event()
    owner=getattr(runner,'__self__',None)
    def check_cancel():
        if stop.is_set(): raise RuntimeError('Kick media transfer stopped.')
        if owner and getattr(owner,'client_disconnected',lambda:False)(): raise ConnectionResetError('Import cancelled')
        if time.monotonic()>deadline: raise RuntimeError('Kick media transfer timed out.')
    def read(url,cap,span=None):
        nonlocal remaining
        check_cancel();url=public_clip_media(url)
        headers={'User-Agent':'NStudio/27','Referer':'https://kick.com/','Accept-Encoding':'identity'}
        if span: headers['Range']=f'bytes={span[0]}-{span[1]}'
        for attempt in range(4):
            try:
                response=PROVIDER_OPENER.open(Request(url,headers=headers),timeout=10);break
            except HTTPError as exc:
                if exc.code not in (301,302,303,307,308) or attempt==3 or not exc.headers.get('Location'): raise
                url=public_clip_media(exc.headers['Location'],url);exc.close();check_cancel()
        with response:
            length=response.headers.get('Content-Length');cap=min(cap,remaining)
            if length and int(length)>cap: raise RuntimeError('Clip exceeds the download limit.')
            chunks=[];total=0
            while True:
                check_cancel()
                data=response.read(min(256*1024,cap-total+1))
                if not data: break
                total+=len(data)
                if total>cap: raise RuntimeError('Clip exceeds the download limit.')
                chunks.append(data)
            if length and total!=int(length): raise RuntimeError('Incomplete Kick media transfer.')
            if not total: raise RuntimeError('Empty Kick media response.')
            with budget:
                if total>remaining: raise RuntimeError('Clip exceeds the download limit.')
                remaining-=total
            data=b''.join(chunks)
            if span:
                start,end=span; status=getattr(response,'status',200)
                if status==206:
                    cr=response.headers.get('Content-Range','')
                    if not cr.startswith(f'bytes {start}-{end}/'): raise RuntimeError('Incorrect Kick segment range.')
                elif status==200: data=data[start:end+1]
                else: raise RuntimeError('Invalid Kick segment response.')
                if len(data)!=end-start+1: raise RuntimeError('Incomplete Kick media range.')
            return data
    def read_part(item,span):
        try: return read(item,remaining,span)
        except HTTPError as exc:
            if exc.code not in (408,500,502,503,504): raise
        except ConnectionResetError:
            check_cancel()
        except (OSError,http.client.HTTPException): pass
        # One hiccup must not throw away a nearly finished clip.
        check_cancel();time.sleep(.5)
        return read(item,remaining,span)
    def save_parts(parts,target):
        # Write in playlist order; at most two rounds of pieces wait in memory.
        queue=iter(parts);waiting=deque()
        pool=ThreadPoolExecutor(CLIP_WORKERS,thread_name_prefix='kick-clip')
        try:
            with target.open('wb') as f:
                while True:
                    while len(waiting)<CLIP_WORKERS*2 and (part:=next(queue,None)): waiting.append(pool.submit(read_part,*part))
                    if not waiting: break
                    f.write(waiting.popleft().result());IMPORT_PROGRESS['done']+=1
        except BaseException:
            stop.set();raise
        finally: pool.shutdown(wait=True,cancel_futures=True)
    def attributes(line):
        return {m[1]:m[2].strip('"') for m in re.finditer(r'(?:^|[:,])([A-Z0-9-]+)=("[^"\r\n]*"|[^,\r\n]+)',line)}
    def parse_range(spec,url,previous):
        m=re.fullmatch(r'(\d+)(?:@(\d+))?',spec)
        if not m: raise RuntimeError('Invalid Kick byte range.')
        size=int(m[1]);start=int(m[2]) if m[2] is not None else (previous[1]+1 if previous and previous[0]==url else -1)
        if not 0<size<=MAX_CLIP or start<0 or start+size>2**53: raise RuntimeError('Unsupported Kick byte range.')
        return (start,start+size-1)
    def segments(url,depth=0,payload=None):
        if depth>3: raise RuntimeError('Unsupported nested Kick playlist.')
        text=(payload if payload is not None else read(url,1024**2)).decode('utf-8-sig')
        if not text.lstrip().startswith('#EXTM3U'): raise RuntimeError('Invalid Kick playlist.')
        variants=[];audio=[];parts=[];pending=None;range_spec=None;previous=None;last_map=None
        for line in map(str.strip,text.splitlines()):
            if line.startswith('#EXT-X-KEY:') and attributes(line).get('METHOD')!='NONE': raise RuntimeError('Encrypted media is not supported.')
            if line.startswith('#EXT-X-STREAM-INF:'): pending=attributes(line)
            elif line.startswith('#EXT-X-MEDIA:'):
                info=attributes(line)
                if info.get('TYPE')=='AUDIO' and info.get('URI'): audio.append(info)
            elif line.startswith('#EXT-X-BYTERANGE:'): range_spec=line.split(':',1)[1]
            elif line.startswith('#EXT-X-MAP:'):
                info=attributes(line)
                if not info.get('URI'): raise RuntimeError('Missing initialization segment.')
                item=public_clip_media(info['URI'],url);span=parse_range(info['BYTERANGE'],item,None) if info.get('BYTERANGE') else None
                if (item,span)!=last_map: parts.append((item,span));last_map=(item,span)
            elif line and not line.startswith('#'):
                item=public_clip_media(line,url)
                if pending is not None:
                    rate=pending.get('BANDWIDTH','0');variants.append((int(rate) if rate.isdigit() else 0,item,pending.get('AUDIO')));pending=None
                else:
                    span=parse_range(range_spec,item,previous) if range_spec else None
                    previous=(item,span[1]) if span else None;range_spec=None;parts.append((item,span))
        if variants:
            _,video,group=max(variants,key=lambda v:v[0]);video_parts,embedded_audio=segments(video,depth+1)
            choices=[x for x in audio if x.get('GROUP-ID')==group]
            if choices:
                selected=next((x for x in choices if x.get('DEFAULT')=='YES'),choices[0])
                audio_parts,nested=segments(public_clip_media(selected['URI'],url),depth+1)
                if nested: raise RuntimeError('Unsupported nested audio rendition.')
                return video_parts,audio_parts
            return video_parts,embedded_audio
        if not parts or len(parts)>600 or '#EXT-X-ENDLIST' not in text: raise RuntimeError('Incomplete or unsupported Kick playlist.')
        return parts,None
    with tempfile.TemporaryDirectory(prefix='kick-direct-',dir=path.parent) as tmp:
        source=Path(tmp)/'media.bin';audio_source=None
        if urlsplit(src).path.lower().endswith('.m3u8'): parts,audio_parts=segments(src)
        else:
            data=read(src,remaining)
            if data.lstrip(b'\xef\xbb\xbf \r\n\t').startswith(b'#EXTM3U'):
                parts,audio_parts=segments(src,payload=data)
            else: source.write_bytes(data);parts=audio_parts=None
        IMPORT_PROGRESS.update(done=0,total=len(parts or ())+len(audio_parts or ()))
        if parts: save_parts(parts,source)
        if audio_parts:
            audio_source=Path(tmp)/'audio.bin';save_parts(audio_parts,audio_source)
        if not ffmpeg: raise RuntimeError('FFmpeg is required to finalize Kick clips.')
        cmd=[ffmpeg,'-nostdin','-hide_banner','-loglevel','error','-y','-protocol_whitelist','file,pipe','-i',str(source)]
        if audio_source:cmd+=['-protocol_whitelist','file,pipe','-i',str(audio_source)]
        cmd+=['-map','0:v:0','-map','1:a:0' if audio_source else '0:a:0?','-c','copy','-movflags','+faststart',str(path)]
        result=runner(cmd,env or os.environ.copy(),45) if runner else subprocess.run(cmd,capture_output=True,timeout=45)
        if result.returncode or not is_mp4(path):
            path.unlink(missing_ok=True);raise RuntimeError('FFmpeg could not finalize the downloaded media as MP4.')


# Twitch clips: same page and same steps as Kick, listed and fetched by yt-dlp without a login.
TWITCH_ID = re.compile(r'[A-Za-z0-9_-]{4,120}\Z')
TWITCH_WINDOWS = {'day':'24hr','week':'7d','month':'30d','all':'all'}
TWITCH_FEED_CACHE = {}

def canonical_twitch_clip(url):
    try:
        u=urlsplit(url) if isinstance(url,str) else None
        if not u or u.scheme!='https' or u.username or u.password or u.port: return None
        host=(u.hostname or '').lower();path=u.path.strip('/').split('/')
        if host=='clips.twitch.tv' and len(path)==1 and TWITCH_ID.fullmatch(path[0]): return 'https://clips.twitch.tv/'+path[0]
        if host in ('twitch.tv','www.twitch.tv','m.twitch.tv') and len(path)==3 and path[1]=='clip' and SLUG.fullmatch(path[0]) and TWITCH_ID.fullmatch(path[2]):
            return f'https://www.twitch.tv/{path[0].lower()}/clip/{path[2]}'
    except ValueError: pass
    return None

def twitch_feed(slug, sort, env, period='all', limit=30, *, force=False):
    if not isinstance(slug,str) or not re.fullmatch(r'[A-Za-z0-9_]{2,30}',slug): raise ValueError('Use the Twitch channel name only.')
    sort='view' if sort=='view' else 'date'
    period=period if period in TWITCH_WINDOWS else 'all'
    limit=limit if type(limit) is int and limit in (30,60,100,150) else 30
    key=(slug.lower(),sort,period,limit)
    cached=TWITCH_FEED_CACHE.get(key)
    if not force and cached and time.monotonic()-cached[0]<25: return cached[1]
    # Twitch only lists clips by views. For newest first, start at the last day and widen until there are enough.
    order=list(TWITCH_WINDOWS);spans=order[:order.index(period)+1] if sort=='date' else [period]
    clips={}
    for span in spans:
        cmd=yt_command(env)+['--ignore-config','--flat-playlist','--playlist-end',str(max(limit,100) if sort=='date' else limit),'--dump-single-json','--socket-timeout','15','--retries','1','--',f'https://www.twitch.tv/{slug.lower()}/clips?filter=clips&range={TWITCH_WINDOWS[span]}']
        result=subprocess.run(cmd,env=env,capture_output=True,timeout=90)
        if result.returncode:
            if clips: break
            raise RuntimeError(kick_error(result,'Twitch clip list unavailable').replace('Kick','Twitch'))
        data=json.loads(result.stdout);entries=data.get('entries') if isinstance(data,dict) else None
        for item in entries if isinstance(entries,list) else []:
            url=canonical_twitch_clip(item.get('url')) if isinstance(item,dict) else None
            if not url or url in clips: continue
            row={'url':url,'title':item.get('title') or 'Twitch clip','thumbnail':item.get('thumbnail'),'channel_name':slug,'category':''}
            for field in ('duration','view_count','timestamp'):
                value=item.get(field)
                row[field]=value if isinstance(value,(int,float)) and math.isfinite(value) and value>=0 else None
            clips[url]=row
        if len(clips)>=limit: break
    metric='timestamp' if sort=='date' else 'view_count'
    rows=sorted(clips.values(),key=lambda c:c[metric] if c[metric] is not None else -1,reverse=True)[:limit]
    if len(TWITCH_FEED_CACHE)>=24: TWITCH_FEED_CACHE.pop(next(iter(TWITCH_FEED_CACHE)))
    TWITCH_FEED_CACHE[key]=(time.monotonic(),rows)
    return rows

def twitch_import(url,env,path,runner=None):
    url=canonical_twitch_clip(url)
    if not url: raise ValueError('Use a valid Twitch clip link.')
    ffmpeg=env.get('NSTUDIO_FFMPEG') or find_tool('ffmpeg')
    with tempfile.TemporaryDirectory(prefix='twitch-source-',dir=path.parent) as tmp:
        # Twitch also offers cropped "portrait" copies; always take the full picture.
        cmd=yt_command(env)+['--ignore-config','--no-playlist','--no-part','--max-filesize','256M','--socket-timeout','15','--retries','2','-f','b[format_id!^=portrait][height<=1080]/b[format_id!^=portrait]/b','-o',str(Path(tmp)/'source.%(ext)s')]
        if ffmpeg: cmd+=['--ffmpeg-location',ffmpeg]
        cmd+=['--',url]
        result=runner(cmd,env,180) if runner else subprocess.run(cmd,env=env,capture_output=True,timeout=180)
        if result.returncode: raise RuntimeError(friendly_kick_failure([kick_error(result,'yt-dlp').replace('Kick','Twitch')]).replace('Kick','Twitch'))
        files=[p for p in Path(tmp).glob('source.*') if p.is_file()]
        if len(files)!=1 or not 0<files[0].stat().st_size<=MAX_CLIP: raise RuntimeError('This Twitch clip is empty or over the 256 MB limit.')
        # Many Twitch clips are HEVC, which not every PC can play in the editor. Those become H.264; the rest stay untouched.
        if ffmpeg:
            info=subprocess.run([ffmpeg,'-nostdin','-hide_banner','-i',str(files[0])],capture_output=True,timeout=30).stderr.decode('utf-8','replace')
            if 'Video: ' in info and 'Video: h264' not in info:
                cmd=[ffmpeg,'-nostdin','-hide_banner','-loglevel','error','-y','-i',str(files[0]),'-map','0:v:0','-map','0:a:0?','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',str(path)]
                result=runner(cmd,env,240) if runner else subprocess.run(cmd,env=env,capture_output=True,timeout=240)
                if result.returncode or not is_mp4(path):
                    path.unlink(missing_ok=True); raise RuntimeError('This Twitch clip could not be converted. Try another clip.')
                return
        remux_clip(files[0],path,ffmpeg)


def friendly_kick_failure(parts):
    # Plain words for the editor; the technical details stay in the engine log.
    text=' | '.join(str(p) for p in parts)
    print('Kick import failed:',text[:600],file=sys.stderr)
    low=text.lower()
    if '429' in low or 'rate limit' in low: return 'Kick is getting too many requests right now. Wait a minute, then try again.'
    if any(c in low for c in ('http error 500','http 403','http error 403','404','unavailable','removed')):
        return 'Kick would not hand over this clip. Very new clips (a few minutes old) and deleted clips often do this. Try another clip, or try this one again later.'
    if any(c in low for c in ('timed out','getaddrinfo','connection','network')): return 'NStudio could not reach Kick. Check your internet connection and try again.'
    return 'Kick clip download failed. Try another clip, or try again in a minute.'


def kick_import(url,env,path,runner=None,media_url=None,media_urls=None):
    url=canonical_kick_clip(url)
    if not url: raise ValueError('Use a valid Kick clip link.')
    _,_,_,slug,_,clip_id=url.split('/')
    ffmpeg=env.get('NSTUDIO_FFMPEG') or find_tool('ffmpeg')
    IMPORT_PROGRESS.update(done=0,total=0)
    attempts=[];seen=set();direct_deadline=time.monotonic()+240 # slow connections need minutes for a big clip; the editor gives up at 390 s
    def run_direct(candidates):
        for candidate in candidates[:4]:
            if time.monotonic()>=direct_deadline: break
            try: candidate=public_clip_media(candidate)
            except (ValueError,TypeError): continue
            if candidate in seen: continue
            seen.add(candidate)
            try:
                direct_clip_media(candidate,path,ffmpeg,runner,env,direct_deadline)
                return True
            except ConnectionResetError: raise
            except Exception as exc:
                attempts.append('Media: '+clip_failure(exc));path.unlink(missing_ok=True)
        return False
    supplied=[media_url]+(media_urls[:4] if isinstance(media_urls,list) else [])
    if run_direct(supplied): return
    # Refresh the clip-specific metadata on the server when feed URLs are absent or stale.
    try:
        detail=request_json('https://kick.com/api/v2/clips/'+clip_id,headers={'Accept':'application/json','Referer':'https://kick.com/'},timeout=12)
        candidates=clip_sources(detail,clip_id,slug)
        if not candidates: attempts.append('Metadata: no public playback URL')
        if run_direct(candidates): return
    except ConnectionResetError: raise
    except Exception as exc: attempts.append('Metadata: '+clip_failure(exc))
    with tempfile.TemporaryDirectory(prefix='kick-source-',dir=path.parent) as tmp:
        pattern=str(Path(tmp)/'source.%(ext)s')
        # Prefer a combined AVC MP4 but also accept separate video/audio renditions.
        # Never fall back to a video-only download just because a combined format is absent.
        cmd=yt_command(env)+['--ignore-config','--no-playlist','--no-part','--max-filesize','256M','--socket-timeout','15','--retries','1','--fragment-retries','2','--abort-on-unavailable-fragments','--concurrent-fragments','4','--no-hls-use-mpegts','-f','b[ext=mp4][vcodec^=avc1][height<=1080]/bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b','--merge-output-format','mp4','-o',pattern]
        if ffmpeg: cmd+=['--ffmpeg-location',ffmpeg]
        cmd+=['--',url]
        result=runner(cmd,env,180) if runner else subprocess.run(cmd,env=env,capture_output=True,timeout=180)
        if result.returncode:
            reason=kick_error(result,'yt-dlp')
            parts=attempts[-3:]+[reason]
            raise RuntimeError(friendly_kick_failure(parts)+' (Details: '+' | '.join(parts)[:400]+')')
        candidates=[p for p in Path(tmp).glob('source.*') if p.is_file() and p.suffix.lower() in ('.mp4','.ts','.m4v','.mov','.webm','.mkv')]
        if len(candidates)!=1: raise RuntimeError('yt-dlp did not return one complete video file.')
        source=candidates[0]
        if not 0<source.stat().st_size<=MAX_CLIP: raise RuntimeError('Clip is empty or exceeds the 256 MB import limit.')
        remux_clip(source,path,ffmpeg)
        if not is_mp4(path): raise RuntimeError('Clip is not a valid MP4.')
