"""NStudio loopback-only editor and optional allowlisted gameplay downloader."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen, Request
import json, math, os, re, sys, tempfile, subprocess, shutil, threading, webbrowser, select, socket, time, uuid
import integrations as ext
import longform
import joiner
from urllib.parse import urlsplit, parse_qs, quote

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
CATALOG = {x['id']: x for x in json.loads((DIST/'gameplay-catalog.json').read_text(encoding='utf-8'))}
# Fixed, licensed source titles; never accept an arbitrary download URL.
MUSIC_TITLES = {'monkeys':'Monkeys Spinning Monkeys','sneaky':'Sneaky Snitch','duck':'Fluffing a Duck','carefree':'Carefree','heartbreaking':'Heartbreaking','heavyheart':'Heavy Heart','hiddenagenda':'Hidden Agenda','forecast':'Local Forecast - Elevator','upbeat':'Upbeat Forever','wholesome':'Wholesome'}
MAX_BYTES = 180 * 1024 * 1024
LOCK = threading.Lock()
# A cancelled download needs a moment to stop; a new one waits for it instead of failing with 409.
CANCEL_GRACE = 12
FEED_LOCK = threading.Lock()
IMPORTER_LOCK = threading.Lock()
# The optional AI tools install takes minutes; it has its own lock so it no longer
# blocks gameplay/music downloads with a misleading 409 (v33 bug).
INSTALL_LOCK = threading.Lock()
_IMPORTER_READY = False
_FFMPEG = None
# Install the optional importer only after explicit consent from the local UI.
IMPORT_DIR = ROOT / '.nstudio-tools'
class ImporterSetupRequired(RuntimeError):
    pass

def downloader_env(install=False, require_ffmpeg=False, update=False, verbose=False):
    global _IMPORTER_READY, _FFMPEG
    with IMPORTER_LOCK:
        env = os.environ.copy()
        env['PYTHONPATH'] = str(IMPORT_DIR) + (os.pathsep + env['PYTHONPATH'] if env.get('PYTHONPATH') else '')
        if not _IMPORTER_READY or update:
            probe = subprocess.run(ext.yt_command(env)+['--version'], env=env, capture_output=True, timeout=15)
            _IMPORTER_READY = probe.returncode == 0
        if not _FFMPEG:
            _FFMPEG = ext.find_tool('ffmpeg')
            if not _FFMPEG and (_IMPORTER_READY or install):
                try:
                    probe = subprocess.run([sys.executable,'-c','import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'],env=env,capture_output=True,timeout=15)
                    if probe.returncode==0:
                        candidate=probe.stdout.decode().strip()
                        if Path(candidate).is_file(): _FFMPEG=candidate
                except (OSError,subprocess.TimeoutExpired,UnicodeError): pass
        if not _IMPORTER_READY or (require_ffmpeg and not _FFMPEG) or update:
            if not install: raise ImporterSetupRequired('Optional media importer setup required.')
            if sys.version_info < (3,11):
                raise RuntimeError('The current yt-dlp requires Python 3.11 or newer. Install a supported Python version, then run START-NSTUDIO.bat.')
            from startup_tools import ensure_python_tools, check_native
            if require_ffmpeg and not _FFMPEG:
                check_native('Gyan.FFmpeg', [('ffmpeg', ('-version',)), ('ffprobe', ('-version',))])
                _FFMPEG = ext.find_tool('ffmpeg')
                env['PATH'] = os.environ.get('PATH', '')
            _IMPORTER_READY=False
            ensure_python_tools(update=update, include_ffmpeg=False)
            if os.environ.get('NSTUDIO_YTDLP_EXE'): env['NSTUDIO_YTDLP_EXE']=os.environ['NSTUDIO_YTDLP_EXE']
            else: env.pop('NSTUDIO_YTDLP_EXE',None)
            probe=subprocess.run(ext.yt_command(env)+['--version'],env=env,capture_output=True,timeout=15)
            if probe.returncode: raise RuntimeError('Importer installation could not be verified.')
            _IMPORTER_READY=True
            if not _FFMPEG:
                probe=subprocess.run([sys.executable,'-c','import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'],env=env,capture_output=True,timeout=15)
                if probe.returncode==0:
                    candidate=probe.stdout.decode().strip()
                    if Path(candidate).is_file(): _FFMPEG=candidate
            if require_ffmpeg and not _FFMPEG: raise RuntimeError('FFmpeg installation could not be verified.')
        if _FFMPEG: env['NSTUDIO_FFMPEG']=_FFMPEG
        return env

GAMEPLAY_SKIP = 60

def youtube_video_id(url):
    """The 11-character video id of a YouTube link, or None. Only youtube.com / youtu.be over HTTPS."""
    from urllib.parse import urlsplit, parse_qs
    if not isinstance(url,str) or len(url) > 300: return None
    try: u=urlsplit(url.strip())
    except ValueError: return None
    if u.scheme not in ('https','http') or u.username or u.password or u.port: return None
    host=(u.hostname or '').lower()
    if host=='youtu.be': vid=u.path.strip('/').split('/')[0]
    elif host in ('youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'):
        parts=u.path.strip('/').split('/')
        if parts[0]=='watch': vid=(parse_qs(u.query).get('v') or [''])[0]
        elif parts[0] in ('shorts','live','embed') and len(parts)>1: vid=parts[1]
        else: return None
    else: return None
    return vid if re.fullmatch(r'[A-Za-z0-9_-]{11}',vid or '') else None

def gameplay_command(entry, path, env, quick=False):
    base=ext.yt_command(env)+['--ignore-config','--no-playlist','--no-part','--socket-timeout','15','--retries','1','--fragment-retries','1','--abort-on-unavailable-fragments','--concurrent-fragments','4','--no-hls-use-mpegts']
    if env.get('NSTUDIO_FFMPEG'): base+=['--ffmpeg-location',env['NSTUDIO_FFMPEG']]
    # Creators put a channel intro (logo, "subscribe" screen) at the start of their videos,
    # so every clip starts SKIP seconds in, where the actual gameplay is. v1.0
    skip=max(0,int(entry.get('skip',GAMEPLAY_SKIP)))
    if quick:
        # A whole football match frequently exceeds the limit. Ask for a short
        # section directly rather than downloading the whole match then cutting it.
        base+=['--download-sections',f'*{skip}-{skip+12}','-f','b[ext=mp4][vcodec^=avc1][height<=720]/bv[ext=mp4][vcodec^=avc1][height<=720]/b[ext=mp4][height<=720]/bv[ext=mp4][height<=720]']
    else:
        # Five minutes of gameplay after the intro (also keeps out end screens). 720p: gameplay fills half of a
        # 1080x1920 Short, so 1080p only doubled the size (often past the 180 MB limit) and the wait.
        base+=['--download-sections',f'*{skip}-{skip+300}','-f','bv[ext=mp4][vcodec^=avc1][height<=720]/b[ext=mp4][height<=720]/bv[ext=mp4][height<=720]']
    return base+['-o',str(path),'--',entry['source']]

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.wasm':'application/wasm', '.mjs':'text/javascript', '.js':'text/javascript'}
    def log_request(self, code='-', size='-'):
        if getattr(self, 'path', '')=='/api/kick/progress': return  # asked twice a second during an import
        # Avoid printing query parameters containing organization metadata.
        if getattr(self, 'path', '').startswith('/api/'):
            self.log_message('%s %s %s', self.command, self.path.partition('?')[0], code)
        else:
            super().log_request(code, size)

    def setup(self):
        super().setup()
        self.connection.settimeout(90)

    def end_headers(self):
        # Revalidate local assets after an update. Never cache integration responses.
        if not getattr(self,'path','').startswith('/api/'):
            self.send_header('Cache-Control','no-cache')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer')
        super().end_headers()
    def valid_host(self):
        port = self.server.server_port
        return self.headers.get('Host') in (f'localhost:{port}', f'127.0.0.1:{port}')
    def client_disconnected(self):
        try:
            ready, _, _ = select.select([self.connection], [], [], 0)
            return bool(ready) and not self.connection.recv(1, socket.MSG_PEEK)
        except (ConnectionError, OSError):
            return True

    def gameplay_process(self, cmd, env, timeout=95, output_path=None):
        # Poll the connection so a cancelled browser import releases the job lock.
        proc = subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        deadline = time.monotonic() + timeout
        try:
            while True:
                if self.client_disconnected():
                    raise ConnectionResetError('Import cancelled')
                if output_path is not None and output_path.is_file() and output_path.stat().st_size>MAX_BYTES:
                    raise RuntimeError('Gameplay transfer exceeded the 180 MiB limit.')
                if time.monotonic() >= deadline:
                    raise RuntimeError('Media provider timed out. Retry or choose a shorter clip.')
                try:
                    out, err = proc.communicate(timeout=0.5)
                    return subprocess.CompletedProcess(cmd, proc.returncode, out, err)
                except subprocess.TimeoutExpired:
                    continue
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.communicate()

    def do_GET(self):
        if not self.valid_host(): return self.send_error(403, 'Local editor only')
        if self.path=='/api/kick/progress':
            return self._json(ext.IMPORT_PROGRESS)
        if self.path.startswith('/api/join/'):
            return self.join_get()
        if self.path.startswith('/api/longform/clip/'):
            return self.longform_clip()
        if self.path.startswith('/api/longform/media/'):
            return self.longform_media()
        if self.path.startswith('/api/longform/job/'):
            return self.longform_job_get()
        if self.path.split('?')[0]=='/api/longform/sources':
            return self._json({'ok':True,'sources':longform.list_sources()})
        return super().do_GET()
    def do_HEAD(self):
        if not self.valid_host(): return self.send_error(403, 'Local editor only')
        return super().do_HEAD()
    def list_directory(self, path):
        return self.send_error(403, 'Directory listing disabled')
    def do_POST(self):
        if not self.valid_host() or self.headers.get('Origin') != 'http://' + self.headers.get('Host','') or self.headers.get('Sec-Fetch-Site') not in (None,'same-origin'):
            return self.send_error(403, 'Local editor only')
        if self.path.startswith('/api/music/'):
            return self.music_download()
        if self.path == '/api/importer/setup':
            return self.setup_importer()
        if self.path.startswith(('/api/kick/','/api/twitch/','/api/buffer/','/api/tiktok/')):
            return self.integration_post()
        if self.path.startswith('/api/join/'):
            return self.join_post()
        if self.path.startswith('/api/longform/'):
            return self.longform_post()
        if self.path == '/api/gameplay-link':
            # A YouTube link the user pasted in the Gameplay tab (they are responsible for the footage).
            try: length = int(self.headers.get('Content-Length','0'))
            except ValueError: return self.send_error(400, 'Invalid request body')
            if not 0 < length <= 512: return self.send_error(400, 'Unexpected request body')
            try:
                params=json.loads(self.rfile.read(length))
                if not isinstance(params,dict) or set(params)-{'url','quick','start'}: raise ValueError
                quick=params.get('quick',False); start=params.get('start',0)
                if type(quick) is not bool or type(start) is not int or not 0 <= start <= 86400: raise ValueError
                video=youtube_video_id(params.get('url'))
                if not video: raise ValueError
            except (ValueError,TypeError): return self.send_error(400,'Paste a YouTube video link (youtube.com/watch?v=... or youtu.be/...)')
            entry={'id':'link-'+video,'youtube':True,'skip':start,'source':'https://www.youtube.com/watch?v='+video}
        else:
            key = self.path[len('/api/gameplay/'):]  if self.path.startswith('/api/gameplay/') else ''
            entry = CATALOG.get(key)
            if not entry:
                return self.send_error(404, 'Unknown gameplay selection')
            try: length = int(self.headers.get('Content-Length','0'))
            except ValueError: return self.send_error(400, 'Invalid request body')
            if not 0 <= length <= 64:
                return self.send_error(400, 'Unexpected request body')
            try:
                params=json.loads(self.rfile.read(length) or b'{}')
                if not isinstance(params,dict) or set(params)-{'quick'} or ('quick' in params and type(params['quick']) is not bool): raise ValueError('Invalid gameplay options')
                quick=params.get('quick',False)
            except (ValueError,TypeError): return self.send_error(400,'Invalid gameplay options')
        if not LOCK.acquire(timeout=CANCEL_GRACE):
            return self.send_error(409, 'Another gameplay download is running')
        try:
            with tempfile.TemporaryDirectory(prefix='nstudio-') as tmp:
                path = Path(tmp)/'clip.mp4'
                if entry.get('youtube'):
                    env = downloader_env(require_ffmpeg=True)
                    cmd=gameplay_command(entry,path,env,quick)
                    # Full length (5 minutes) can take over 2 minutes on a normal connection.
                    result=self.gameplay_process(cmd,env,90 if quick else 420,path)
                    if result.returncode and re.search(r'not a bot|sign in to confirm',(result.stderr or b'').decode('utf-8','replace'),re.I):
                        # YouTube's bot check is usually a one-off: try once more.
                        time.sleep(3); path.unlink(missing_ok=True); result=self.gameplay_process(cmd,env,90 if quick else 420,path)
                    if result.returncode or not path.is_file():
                        raise RuntimeError(ext.kick_error(result,'Gameplay download')+' Use Source / file for a permitted MP4.')
                else:
                    req = Request(entry['url'],headers={'User-Agent':'NStudio/1.0'})
                    with urlopen(req,timeout=30) as response, path.open('wb') as f:
                        declared=response.headers.get('Content-Length')
                        total = 0
                        deadline = time.monotonic() + 95
                        while True:
                            if self.client_disconnected(): raise ConnectionResetError('Import cancelled')
                            if time.monotonic() > deadline: raise RuntimeError('Gameplay download timed out.')
                            chunk = response.read(1024*1024)
                            if not chunk: break
                            total += len(chunk)
                            if total > MAX_BYTES: raise RuntimeError('Source exceeds the 180 MB download limit.')
                            f.write(chunk)
                        if declared and declared.isdigit() and int(declared)!=total: raise RuntimeError("Incomplete gameplay transfer.")
                if not ext.is_mp4(path) and entry.get('youtube'):
                    original=path.with_name('source-media'); path.replace(original)
                    ext.remux_clip(original,path,env.get('NSTUDIO_FFMPEG'))
                size = path.stat().st_size
                if not 0 < size <= MAX_BYTES: raise RuntimeError('Empty or oversized video.')
                with path.open('rb') as f:
                    if b'ftyp' not in f.read(32): raise RuntimeError('Source did not return an MP4 file.')
                    f.seek(0)
                    self.send_response(200); self.send_header('Content-Type','video/mp4'); self.send_header('Content-Length',str(size)); self.end_headers(); shutil.copyfileobj(f,self.wfile)
        except ImporterSetupRequired:
            self.send_error(428, 'Optional importer setup required')
        except (ConnectionError, TimeoutError):
            pass
        except Exception as exc:
            try:
                msg = str(exc).encode('utf-8')[:500]
                self.send_response(502); self.send_header('Content-Type','text/plain; charset=utf-8'); self.send_header('Content-Length',str(len(msg))); self.end_headers(); self.wfile.write(msg)
            except (ConnectionError, TimeoutError): pass
        finally:
            LOCK.release()

    def music_download(self):
        title = MUSIC_TITLES.get(self.path.removeprefix('/api/music/'))
        if not title: return self.send_error(404, 'Unknown music selection')
        if self.headers.get('Content-Length','0') != '0': return self.send_error(400, 'Unexpected request body')
        try:
            url = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/' + quote(title) + '.mp3'
            with urlopen(Request(url, headers={'User-Agent':'NStudio/1.0'}), timeout=25) as r:
                if urlsplit(r.geturl()).scheme != 'https' or not (urlsplit(r.geturl()).hostname or '').endswith('.incompetech.com') and urlsplit(r.geturl()).hostname != 'incompetech.com':
                    raise ValueError('Unexpected music source')
                data = r.read(20*1024*1024+1)
            if len(data)>20*1024*1024 or len(data)<100 or not (data.startswith(b'ID3') or data[0]==255 and data[1]&224==224):
                raise ValueError('The source did not return an MP3')
            self.send_response(200); self.send_header('Content-Type','audio/mpeg'); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
        except (ConnectionError, TimeoutError): pass
        except Exception: self.send_error(502,'Music source unavailable; try its official download page')

    def setup_importer(self):
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0 < length <= 128: raise ValueError('Invalid setup request')
            data=json.loads(self.rfile.read(length))
            if data.get('consent') is not True: raise ValueError('Explicit installation consent required')
        except (ValueError, AttributeError):
            return self.send_error(400, 'Explicit installation consent required')
        if not LOCK.acquire(blocking=False): return self.send_error(409, 'Another download is running')
        if not FEED_LOCK.acquire(blocking=False):
            LOCK.release()
            return self.send_error(409, 'Clip feed is loading; try setup again shortly')
        try:
            downloader_env(install=True, require_ffmpeg=True, update=data.get('update') is True)
            ext.KICK_FEED_CACHE.clear();ext.TWITCH_FEED_CACHE.clear()
            body=b'{"ready":true}'
            self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
        except Exception as exc:
            message = str(exc)[:250] if isinstance(exc, RuntimeError) else 'Importer setup failed. Close NStudio and run START-NSTUDIO.bat.'
            body=json.dumps({'error':message}).encode(); self.send_response(502); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
        finally:
            FEED_LOCK.release()
            LOCK.release()

    def integration_post(self):
        route=urlsplit(self.path)
        lock=ext.BUFFER_LOCK if route.path.startswith('/api/buffer/') else FEED_LOCK if route.path in ('/api/kick/feed','/api/twitch/feed') else LOCK
        if not lock.acquire(timeout=CANCEL_GRACE if lock is LOCK else 0): return self.send_error(409,'Another request is running')
        try:
            length=int(self.headers.get('Content-Length','0'))
            part=route.path=='/api/buffer/part'
            upload=part or route.path=='/api/buffer/upload'
            if not 0<=length<=(ext.PART_BYTES if part else ext.MAX_UPLOAD if upload else 131072): raise ValueError('Request too large')
            raw=self.rfile.read(length)
            if len(raw)!=length: raise ValueError('Incomplete upload. Please retry.')
            data={} if upload else json.loads(raw or b'{}')
            if not isinstance(data,dict): raise ValueError('Expected a JSON object.')
            if route.path=='/api/buffer/connect': result=ext.connect_and_remember(data.get('key'),data.get('remember') is True,data.get('expires_on'))
            elif route.path=='/api/buffer/remember': result=ext.remember_session(data.get('remember') is True)
            elif route.path=='/api/buffer/disconnect': result=ext.forget_session()
            elif part:
                params=parse_qs(route.query)
                result=ext.upload_part(raw,params.get('org',[''])[0],
                    int(params.get('offset',['-1'])[0]), int(params.get('size',['-1'])[0]),
                    self.headers.get('X-NStudio-Transfer'))
            elif upload: result=ext.upload_video(raw,parse_qs(route.query).get('org',[''])[0])
            elif route.path=='/api/buffer/publish': result=ext.publish(data)
            elif route.path=='/api/buffer/session': result=ext.restore_session(data.get('retry') is True)
            elif route.path=='/api/buffer/posts': result=ext.list_posts(data)
            elif route.path=='/api/buffer/status': result=ext.post_status(data)
            elif route.path=='/api/buffer/edit': result=ext.edit_post(data)
            elif route.path=='/api/buffer/cancel': result=ext.cancel_scheduled_post(data)
            elif route.path=='/api/buffer/metrics': result=ext.post_metrics(data)
            elif route.path=='/api/kick/feed': result=ext.kick_feed(data.get('slug',''),data.get('sort'),downloader_env(),data.get('period','all'),data.get('limit',30),force=data.get('force') is True)
            elif route.path=='/api/twitch/feed': result=ext.twitch_feed(data.get('slug',''),data.get('sort'),downloader_env(),data.get('period','all'),data.get('limit',30),force=data.get('force') is True)
            elif route.path=='/api/tiktok/audio':
                url=data.get('url','');u=urlsplit(url)
                if not data.get('permission') or u.scheme!='https' or u.hostname not in ('www.tiktok.com','tiktok.com','m.tiktok.com','vm.tiktok.com','vt.tiktok.com') or u.username or u.password or u.port is not None: raise ValueError('Use an authorised HTTPS TikTok link.')
                with tempfile.TemporaryDirectory(prefix='nstudio-audio-') as tmp:
                    pattern=str(Path(tmp)/'sound.%(ext)s')
                    env=downloader_env()
                    cmd=ext.yt_command(env)+['--ignore-config','--no-playlist','--no-part','--max-filesize','50M','--socket-timeout','20','--retries','1','-f','bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio/best[ext=mp4]','-o',pattern,'--',url]
                    result=subprocess.run(cmd,env=env,capture_output=True,timeout=180)
                    paths=[p for p in Path(tmp).glob('sound.*') if p.suffix in ('.m4a','.mp3','.mp4','.webm','.ogg','.opus','.aac')]
                    if result.returncode or len(paths)!=1 or not 0<paths[0].stat().st_size<=50*1024*1024: raise RuntimeError('TikTok audio unavailable. Try a video link or import an audio file.')
                    path=paths[0];mime={'.m4a':'audio/mp4','.mp3':'audio/mpeg','.mp4':'video/mp4','.webm':'audio/webm','.ogg':'audio/ogg','.opus':'audio/ogg','.aac':'audio/aac'}[path.suffix]
                    with path.open('rb') as f:
                        self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(path.stat().st_size));self.send_header('Cache-Control','no-store');self.end_headers();shutil.copyfileobj(f,self.wfile)
                    return
            elif route.path in ('/api/kick/import','/api/twitch/import'):
                if not data.get('permission'): raise ValueError('Confirm that you may download this clip.')
                with tempfile.TemporaryDirectory(prefix='nstudio-kick-') as tmp:
                    path=Path(tmp)/'clip.mp4'
                    if route.path=='/api/twitch/import': ext.twitch_import(data.get('url'),downloader_env(require_ffmpeg=True),path,runner=self.gameplay_process)
                    else: ext.kick_import(data.get('url'),downloader_env(require_ffmpeg=True),path,runner=self.gameplay_process,media_url=data.get('media_url'),media_urls=data.get('media_urls'))
                    size=path.stat().st_size
                    with path.open('rb') as f:
                        if not ext.is_mp4(path): raise RuntimeError('Clip is not an accessible MP4.')
                        f.seek(0);self.send_response(200);self.send_header('Content-Type','video/mp4');self.send_header('Content-Length',str(size));self.end_headers();shutil.copyfileobj(f,self.wfile)
                    return
            else: return self.send_error(404,'Unknown integration route')
            body=json.dumps(result).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        except ImporterSetupRequired:
            self.send_error(428, 'Optional importer setup required')
        except (ConnectionError, TimeoutError): pass
        except Exception as exc:
            try:
                message=str(exc)[:650]
                if route.path.startswith('/api/buffer/'):
                    if isinstance(exc,ext.HTTPError):
                        message=f'Buffer returned HTTP {exc.code}. Check upload permissions and limits.'
                    elif not isinstance(exc,(ValueError,RuntimeError)):
                        message='Buffer request failed. Check the connection and dashboard before retrying.'
                    if ext.STATE['key']: message=message.replace(ext.STATE['key'],'[redacted]')
                body=json.dumps({'error':message}).encode();self.send_response(400 if isinstance(exc,ValueError) else 502);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
            except (ConnectionError, TimeoutError): pass
        finally: lock.release()

    # ---- AI Clips (long-form) -------------------------------------------------
    def _json(self, data, status=200):
        body=json.dumps(data).encode()
        self.send_response(status); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)

    def _longform_error(self, exc):
        try:
            message=str(exc)[:650]
            self._json({'error':message}, 400)
        except (ConnectionError, TimeoutError): pass

    def longform_post(self):
        route=urlsplit(self.path)
        path=route.path
        try:
            if path=='/api/longform/captions':
                length=int(self.headers.get('Content-Length', '0'))
                if not 6400 <= length <= 300*16000*4 or length%4:
                    raise ValueError('Choose between 0.1 and 300 seconds of audio.')
                model=self.headers.get('X-Caption-Model','tiny')
                lang=self.headers.get('X-Caption-Language','auto')
                if model not in ('tiny','base','small') or not re.fullmatch('[a-z]{2,4}',lang):
                    raise ValueError('Choose a supported speech model and language.')
                data=self.rfile.read(length)
                if len(data)!=length:
                    raise ValueError('Incomplete audio. Please try again.')
                if not longform.ANALYZE_LOCK.acquire(blocking=False):
                    raise ValueError('Wait for the current AI Studio task to finish.')
                try:
                    words=longform.caption_samples(data,model,lang,self.client_disconnected)
                    return self._json({'words':words})
                finally:
                    longform.ANALYZE_LOCK.release()
            if path=='/api/longform/tools/install':
                return self.longform_install()
            if path.startswith('/api/longform/import'):
                length=int(self.headers.get('Content-Length','0'))
                if path=='/api/longform/import/file':
                    # Raw MP4 body; the file name travels in a header so no multipart parser is needed.
                    name=self.headers.get('X-NStudio-Name','video.mp4')[:120]
                    info=longform.import_stream(self.rfile,length,name,background=True)
                    # Same public shape as job_status(): never send the on-disk path.
                    # MP4 uploads come back finished; other containers return a running
                    # job (state 'running') that the browser polls while it converts.
                    return self._json({'ok':True,'job':{k:v for k,v in info.items() if k!='path'}})
                if not 0<=length<=8192: raise ValueError('Request too large')
                data=json.loads(self.rfile.read(length) or b'{}')
                if not isinstance(data,dict): raise ValueError('Expected a JSON object.')
                if data.get('permission') is not True: raise ValueError('Confirm that you may download and edit this video.')
                # Validate before the background thread so bad links fail here, not after a 200.
                longform.validate_link(str(data.get('url','')))
                # The download runs in the background; the browser polls the job.
                options=dict(height=data.get('height',720),start=data.get('start',0),end=data.get('end',0))
                longform.download_options(**options)
                return self._json({'ok':True,'job':self.longform_import_async(str(data.get('url','')),**options)})
            if path=='/api/longform/analyze':
                length=int(self.headers.get('Content-Length','0'))
                if not 0<=length<=16384: raise ValueError('Request too large')
                data=json.loads(self.rfile.read(length) or b'{}')
                if not isinstance(data,dict): raise ValueError('Expected a JSON object.')
                job_id=longform.start_analysis(str(data.get('source','')), {k:v for k,v in data.items() if k!='source'})
                return self._json({'ok':True,'job':job_id})
            if path=='/api/longform/cancel':
                length=int(self.headers.get('Content-Length','0'))
                if not 0<=length<=2048: raise ValueError('Request too large')
                data=json.loads(self.rfile.read(length) or b'{}')
                return self._json({'ok':True,'job':longform.cancel_analysis(str(data.get('job','')))})
            if path=='/api/longform/delete':
                length=int(self.headers.get('Content-Length','0'))
                if not 0<=length<=2048: raise ValueError('Request too large')
                data=json.loads(self.rfile.read(length) or b'{}')
                if data.get('all') is True:
                    # "Delete history": every imported video, every analysis, and the history file.
                    removed=longform.clear_history()
                    return self._json({'ok':True,'removed':removed})
                longform.delete_source(str(data.get('source','')))
                return self._json({'ok':True})
            if path=='/api/longform/status':
                return self._json({'ok':True,'tools':longform.ai_tools_status(),'models':sorted(longform._MODEL_CACHE)})
            return self.send_error(404,'Unknown AI Clips route')
        except longform.LongformError as exc:
            self._longform_error(exc)
        except (ValueError,TypeError) as exc:
            self._longform_error(exc)
        except (ConnectionError, TimeoutError):
            pass
        except Exception as exc:
            self._longform_error(RuntimeError('AI Clips request failed. '+re.sub(r'[A-Za-z]:\\[^\r\n]+','[local path]',str(exc))[:300]))

    def longform_import_async(self, url, **options):
        """Start a link import in the background and return its job id immediately.

        The job is registered before the thread starts so the browser can poll
        straight away; import_link() adopts this id instead of re-creating it.
        """
        job_id=uuid.uuid4().hex
        longform._new_job(job_id, {'kind':'import','state':'running','progress':0.0,'message':'Connecting…','started':time.time()})
        def run():
            try:
                longform.import_link(url, os.environ.copy(), preset_id=job_id, **options)
            except Exception as exc:
                # import_link() already reports LongformError; keep the job state and
                # the browser message free of local paths and URLs.
                longform._update(job_id, state='error', message=re.sub(r'[A-Za-z]:\\[^\r\n]+','[local path]',str(exc))[:400])
        threading.Thread(target=run, name='nstudio-longform-import', daemon=True).start()
        return job_id

    def longform_job_get(self):
        job_id=self.path.removeprefix('/api/longform/job/').split('?')[0]
        if not re.fullmatch(r'[0-9a-f]{32}', job_id): return self.send_error(404,'Unknown job')
        try:
            return self._json({'ok':True,'job':longform.job_status(job_id)})
        except longform.LongformError as exc:
            self._longform_error(exc)

    def longform_clip(self):
        """/api/longform/clip/<id>?start=&end=: only the part of a long video a clip needs."""
        route=urlsplit(self.path)
        job_id=route.path.removeprefix('/api/longform/clip/')
        if not re.fullmatch(r'[0-9a-f]{32}', job_id): return self.send_error(404,'Unknown video')
        q=parse_qs(route.query)
        try:
            start=float(q.get('start',['x'])[0]); end=float(q.get('end',['x'])[0])
            if not (math.isfinite(start) and math.isfinite(end)): raise ValueError
        except (ValueError, TypeError):
            return self._json({'ok':False,'error':'Choose a valid clip range.'},400)
        try:
            path,offset=longform.cut_clip(job_id,start,end)
        except longform.LongformError as exc:
            return self._longform_error(exc)
        size=path.stat().st_size
        try:
            self.send_response(200)
            self.send_header('Content-Type','video/mp4')
            self.send_header('Content-Length',str(size))
            self.send_header('X-Clip-Offset',f'{offset:.6f}')
            self.end_headers()
            with path.open('rb') as f:
                shutil.copyfileobj(f,self.wfile,1024*512)
        except (ConnectionError, TimeoutError):
            pass
    def join_post(self):
        """Join several videos into one main video: upload parts, start, cancel."""
        path=self.path.split('?')[0]
        try:
            length=int(self.headers.get('Content-Length','0'))
            if path=='/api/join/part':
                name=self.headers.get('X-NStudio-Name','video.mp4')[:120]
                return self._json({'ok':True,'part':joiner.save_part(self.rfile,length,name)})
            if not 0<=length<=8192: raise ValueError('Request too large')
            data=json.loads(self.rfile.read(length) or b'{}')
            if not isinstance(data,dict): raise ValueError('Expected a JSON object.')
            if path=='/api/join/start':
                return self._json({'ok':True,'job':joiner.start(data.get('parts'))})
            if path=='/api/join/cancel':
                joiner.cancel(str(data.get('job','')))
                return self._json({'ok':True})
            return self.send_error(404,'Unknown join route')
        except (joiner.JoinError, longform.LongformError, ValueError, TypeError) as exc:
            return self._json({'ok':False,'error':str(exc)[:400]},400)
        except (ConnectionError, TimeoutError):
            pass
    def join_get(self):
        path=self.path.split('?')[0]
        job_id=path.rsplit('/',1)[-1]
        if not re.fullmatch(r'[0-9a-f]{32}', job_id): return self.send_error(404,'Unknown join')
        try:
            if path.startswith('/api/join/job/'):
                return self._json({'ok':True,'job':joiner.status(job_id)})
            if path.startswith('/api/join/media/'):
                out=joiner.output_path(job_id)
                size=out.stat().st_size
                self.send_response(200); self.send_header('Content-Type','video/mp4'); self.send_header('Content-Length',str(size)); self.send_header('Cache-Control','no-store'); self.end_headers()
                with out.open('rb') as f: shutil.copyfileobj(f,self.wfile,1024*512)
                return
            return self.send_error(404,'Unknown join route')
        except joiner.JoinError as exc:
            return self._json({'ok':False,'error':str(exc)},404)
        except (ConnectionError, TimeoutError):
            pass
    def longform_media(self):
        """Stream a stored long video with HTTP Range support so the editor can seek."""
        job_id=self.path.removeprefix('/api/longform/media/').split('?')[0]
        if not re.fullmatch(r'[0-9a-f]{32}', job_id): return self.send_error(404,'Unknown video')
        try:
            path=longform.source_path(job_id)
        except longform.LongformError as exc:
            return self._longform_error(exc)
        size=path.stat().st_size
        range_header=self.headers.get('Range')
        start,end=0,size-1
        status=200
        if range_header and (m:=re.match(r'bytes=(\d*)-(\d*)$', range_header)):
            g1,g2=m.group(1),m.group(2)
            if g1: start=int(g1)
            if g2: end=min(int(g2),size-1)
            if not g1 and g2: start=max(0,size-int(g2)); end=size-1   # suffix range: last N bytes
            if start>end or start>=size:
                self.send_response(416); self.send_header('Content-Range',f'bytes */{size}'); self.end_headers(); return
            status=206
        length=end-start+1
        try:
            self.send_response(status)
            self.send_header('Content-Type','video/mp4')
            self.send_header('Accept-Ranges','bytes')
            self.send_header('Content-Length',str(length))
            if status==206: self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
            self.end_headers()
            with path.open('rb') as f:
                f.seek(start)
                remaining=length
                while remaining>0:
                    chunk=f.read(min(1024*512,remaining))
                    if not chunk: break
                    self.wfile.write(chunk); remaining-=len(chunk)
        except (ConnectionError, TimeoutError):
            pass

    def longform_install(self):
        """Install the optional local AI packages into .nstudio-tools after consent."""
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=128: raise ValueError('Invalid setup request')
            data=json.loads(self.rfile.read(length))
            if data.get('consent') is not True: raise ValueError('Explicit installation consent required')
        except (ValueError,AttributeError):
            return self.send_error(400,'Explicit installation consent required')
        if not INSTALL_LOCK.acquire(blocking=False): return self.send_error(409,'The AI tools are already being installed')
        try:
            result=longform.install_ai_tools()
            self._json(result)
        except Exception as exc:
            self._json({'error':str(exc)[:400]}, 502)
        finally:
            INSTALL_LOCK.release()

class LoopbackServer(ThreadingHTTPServer):
    """Binds the port exclusively on Windows.

    ThreadingHTTPServer sets SO_REUSEADDR, which on Windows lets a second NStudio
    bind a port the first one still holds, so requests were split between two
    servers (v33 bug). Elsewhere SO_REUSEADDR only skips TIME_WAIT and is kept.
    """
    allow_reuse_address = not hasattr(socket, 'SO_EXCLUSIVEADDRUSE')
    def handle_error(self, request, client_address):
        # The browser drops video range requests whenever it seeks or switches
        # clips (WinError 10053/10054, timeouts). That is normal, not a crash:
        # stay quiet for it and keep tracebacks for real errors.
        if isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)): return
        super().handle_error(request, client_address)
    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

PREFERRED_PORT = 8765

def nstudio_running(port):
    """True when an NStudio editor already answers on this port."""
    try:
        with urlopen(Request(f'http://localhost:{port}/', headers={'User-Agent':'NStudio/1.0'}), timeout=2) as response:
            return b'NStudio' in response.read(8192)
    except Exception:
        return False

def main():
    if not (DIST/'index.html').is_file(): raise SystemExit('Extract the entire ZIP first.')
    # Bring back the AI Clips history (imports + finished analyses) from the last session.
    try:
        joiner.cleanup()  # leftover parts from a join that was interrupted
        restored = longform.load_history()
        if restored: print(f'AI Clips history: {restored} video(s) restored.', flush=True)
    except Exception as exc:
        print('AI Clips history could not be read: ' + str(exc)[:120], flush=True)
    handler = partial(Handler,directory=str(DIST))
    for port in range(PREFERRED_PORT,PREFERRED_PORT+11):
        try: server = LoopbackServer(('127.0.0.1',port),handler); break
        except OSError:
            if port==PREFERRED_PORT and nstudio_running(port):
                # Projects live in the browser per port: reuse the running editor
                # instead of opening an empty one on the next port.
                url=f'http://localhost:{port}/'
                print(f'NStudio is already running at {url} - opening it. Close the other NStudio window first if you want to restart it.',flush=True)
                if os.environ.get('CLIP_STUDIO_NO_BROWSER')!='1':
                    try: webbrowser.open(url)
                    except Exception: pass
                return
            continue
    else: raise SystemExit('No available local port (8765–8775).')
    with server:
        url = f'http://localhost:{server.server_port}/'
        print(f'NStudio: {url}\nKeep this window open. Press Ctrl+C to stop.',flush=True)
        if server.server_port!=PREFERRED_PORT:
            print(f'WARNING: port {PREFERRED_PORT} is used by another program, so NStudio opened on port {server.server_port}.\n'
                  f'Projects saved at localhost:{PREFERRED_PORT} are not shown here. Close that program and restart NStudio to see them.',flush=True)
        if os.environ.get('CLIP_STUDIO_NO_BROWSER')!='1':
            try: webbrowser.open(url)
            except Exception: pass
        try: server.serve_forever()
        except KeyboardInterrupt: print('\nNStudio stopped.')
if __name__=='__main__': main()
