"""NStudio long-form clipping: import a long video, find highlight moments,
transcribe locally and hand each clip to the editor. Everything stays on this PC.

No paid services. Imports use the optional yt-dlp importer already configured for
Streamers; transcription uses a local Whisper model through CTranslate2 (or the
browser's existing Whisper worker as a fallback). Analysis never modifies the
source file.
"""
import json, math, os, re, shutil, subprocess, sys, tempfile, threading, time, uuid
from collections import Counter
from bisect import bisect_left
from itertools import accumulate
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from urllib.request import Request, urlopen

import integrations as ext

ROOT = Path(__file__).resolve().parent
WORK = ROOT / '.nstudio-longform'
MODELS = ROOT / '.nstudio-models'
# Optional AI packages live beside yt-dlp in .nstudio-tools, never in system
# Python. Make them importable in this process the same way subprocesses get them.
TOOLS = ROOT / '.nstudio-tools'
if TOOLS.is_dir() and str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
MAX_IMPORT_BYTES = None  # Optional deployment override. Desktop uploads stream to disk.
SPEECH_BLOCK_SECONDS = 900
ANALYZE_LOCK = threading.Lock()
IMPORT_LOCK = threading.Lock()
JOBS = {}                                  # job_id -> dict(state, progress, result...)
JOBS_LOCK = threading.Lock()
_LAST_SPEECH = {}  # One in-memory analysis, no raw PCM or new files on disk.

# Providers yt-dlp supports and OpusClip advertises, plus Kick. The importer
# decides per URL; this list only drives the UI hint and the https check.
SUPPORTED_HINT = ('YouTube, Kick, Twitch, Vimeo, Zoom, Rumble, Google Drive, Facebook, '
                  'LinkedIn, Twitter/X, Loom, Riverside, StreamYard and other yt-dlp sources.')

WHISPER_MODELS = {
    # repo id on Hugging Face (pre-converted CTranslate2 format) -> (approx size, vram hint)
    'tiny':    ('Systran/faster-whisper-tiny',    '~75 MB',  'fastest, lowest accuracy'),
    'base':    ('Systran/faster-whisper-base',    '~145 MB', 'fast, decent for clear speech'),
    'small':   ('Systran/faster-whisper-small',   '~480 MB', 'balanced speed and accuracy'),
    'medium':  ('Systran/faster-whisper-medium',  '~1.5 GB', 'accurate, slower'),
    'large':   ('Systran/faster-whisper-large-v3','~3 GB',   'most accurate, needs a strong CPU/GPU'),
}
DEFAULT_MODEL = 'small'


class LongformError(RuntimeError):
    """A user-facing failure. The message is shown verbatim in the editor."""


def _job(job_id):
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if not job:
        raise LongformError('This analysis is no longer available. Start it again.')
    return job


# Job bookkeeping rule: the JOBS dict itself is only touched under JOBS_LOCK, and
# each job dict is only mutated through _update()/the lock. A job dict is never
# mutated in place while a Whisper or tracker call is running, so a status read
# is a sub-millisecond lock+copy and can never wait behind the analysis thread.
def _update(job_id, **fields):
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        if job:
            job.update(fields)


def _new_job(job_id, fields):
    with JOBS_LOCK:
        JOBS[job_id] = fields


def _has_job(job_id):
    with JOBS_LOCK:
        return job_id in JOBS


# ---------------------------------------------------------------------------
# History: imports and their finished analyses survive a server restart.
# One JSON file in the work folder, rewritten atomically after every change.
# The on-disk path is stored (needed to stream/export) but never sent to the browser.
# ---------------------------------------------------------------------------

# None means "WORK / 'history.json'", resolved on every use. Computing it once at
# import pinned the real file, so tests that pointed WORK at a temporary folder
# still overwrote the user's history (v33 bug).
HISTORY = None


def _history_path():
    return Path(HISTORY) if HISTORY else WORK / 'history.json'


HISTORY_LOCK = threading.Lock()
HISTORY_VERSION = 1


def _public_result(result):
    """What the browser may see of a job result: no on-disk paths."""
    if not isinstance(result, dict):
        return result
    return {k: v for k, v in result.items() if k != 'path'}


def _history_entries():
    """Serializable snapshot of every finished import and its finished analyses."""
    with JOBS_LOCK:
        jobs = [(k, dict(v)) for k, v in JOBS.items()]
    sources, analyses = [], []
    for job_id, job in jobs:
        if job.get('state') != 'done':
            continue
        if job.get('kind') == 'import' and job.get('result', {}).get('path'):
            r = job['result']
            sources.append({'id': job_id, 'title': r.get('title'), 'duration': r.get('duration'), 'bytes': r.get('bytes'),
                            'url': r.get('url'), 'dimensions': r.get('dimensions'), 'path': r.get('path'),
                            'warning': r.get('warning'), 'started': job.get('started', 0)})
        elif job.get('kind') == 'analyze' and job.get('source'):
            analyses.append({'id': job_id, 'source': job.get('source'), 'title': job.get('title'),
                             'started': job.get('started', 0), 'settings': job.get('settings'), 'result': job.get('result')})
    return {'version': HISTORY_VERSION, 'sources': sources, 'analyses': analyses}


def save_history():
    """Write history.json atomically. Never raises into the caller's request."""
    try:
        data = json.dumps(_history_entries(), ensure_ascii=False)
        _ensure_work()
        target = _history_path()
        tmp = target.with_suffix('.json.tmp')
        tmp.write_text(data, encoding='utf-8')
        os.replace(tmp, target)
        return True
    except (OSError, TypeError, ValueError):
        return False


def _restore_one(job_id, job):
    with JOBS_LOCK:
        JOBS.setdefault(job_id, job)


def adopt_orphan_videos():
    """Videos in the work folder that history.json does not know about (e.g. imported
    before history existed, or left by a crash) are re-indexed so they are not lost."""
    with JOBS_LOCK:
        known = {(j.get('result') or {}).get('path') for j in JOBS.values() if j.get('kind') == 'import'}
    adopted = 0
    for p in sorted(WORK.glob('*.mp4')) if WORK.is_dir() else []:
        if str(p) in known or not re.fullmatch(r'[0-9a-f]{32}\.mp4', p.name):
            continue
        job_id = p.stem
        try:
            info = probe(p)
        except LongformError:
            continue   # not a readable video; leave the file alone
        info.update({'id': job_id, 'title': 'Imported video ' + time.strftime('%d %b %Y %H:%M', time.localtime(p.stat().st_mtime)),
                     'path': str(p), 'url': None})
        _restore_one(job_id, {'kind': 'import', 'state': 'done', 'progress': 100, 'message': 'Imported', 'started': p.stat().st_mtime, 'result': info})
        adopted += 1
    return adopted


def remove_stale_uploads():
    """Delete half-received or unconverted uploads (<id>.upload.<ext>) left by a
    cancelled upload or a closed server. Only called at startup, before any job runs."""
    removed = 0
    for p in WORK.glob('*.upload.*') if WORK.is_dir() else []:
        if re.fullmatch(r'[0-9a-f]{32}\.upload\.[a-z0-9]+', p.name):
            try:
                p.unlink(); removed += 1
            except OSError:
                pass
    return removed


def load_history():
    """Rebuild the job registry from history.json. Returns the number of sources restored."""
    remove_stale_uploads()
    history = _history_path()
    if not history.is_file():
        return adopt_orphan_videos()
    try:
        data = json.loads(history.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return adopt_orphan_videos()
    restored = 0
    for s in data.get('sources', []):
        if not s.get('id') or not s.get('path') or not Path(s['path']).is_file():
            continue   # the video was removed outside NStudio; drop it from history silently
        _restore_one(s['id'], {'kind': 'import', 'state': 'done', 'progress': 100, 'message': 'Imported', 'started': s.get('started', 0),
                               'result': {'id': s['id'], 'title': s.get('title'), 'duration': s.get('duration'), 'bytes': s.get('bytes'),
                                          'url': s.get('url'), 'dimensions': s.get('dimensions'), 'path': s['path'], 'warning': s.get('warning')}})
        restored += 1
    for a in data.get('analyses', []):
        if not a.get('id') or not a.get('source') or not a.get('result'):
            continue
        _restore_one(a['id'], {'kind': 'analyze', 'state': 'done', 'progress': 1.0, 'message': 'Done', 'stage': 'done', 'cancel': False,
                               'source': a['source'], 'title': a.get('title'), 'started': a.get('started', 0),
                               'settings': a.get('settings'), 'result': a['result']})
    # Anything on disk that the file does not know about is re-indexed as well.
    return restored + adopt_orphan_videos()


def clear_history():
    """Delete every imported video, its analyses and history.json."""
    with JOBS_LOCK:
        jobs = [(k, dict(v)) for k, v in JOBS.items()]
    if any(j.get('state') == 'running' for _, j in jobs):
        raise LongformError('Wait for the current import or analysis to finish (or cancel it) before deleting history.')
    paths = []
    for job_id, job in jobs:
        if job.get('kind') == 'import':
            p = (job.get('result') or {}).get('path') or job.get('path')
            if p:
                paths.append(p)
    with JOBS_LOCK:
        JOBS.clear()
        _LAST_SPEECH.clear()
    for p in paths:
        try:
            Path(p).unlink(missing_ok=True)
        except OSError:
            pass
    try:
        _history_path().unlink(missing_ok=True)
    except OSError:
        pass
    return len(paths)


def _ffmpeg():
    from local_server import _FFMPEG  # set by downloader_env()
    import integrations as _ext
    path = _FFMPEG or _ext.find_tool('ffmpeg')
    if not path:
        try:
            import imageio_ffmpeg
            path = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            path = None
    if not path or not Path(path).is_file():
        raise LongformError('FFmpeg is required for long-video analysis. Open Streamers and press Update importer once.')
    return path


def _ffprobe():
    import integrations as _ext
    probe = _ext.find_tool('ffprobe')
    if probe:
        return probe
    ffmpeg = _ffmpeg()
    candidate = Path(ffmpeg).with_name('ffprobe.exe')
    if candidate.is_file():
        return str(candidate)
    return None


def media_duration(path, ffmpeg=None):
    """Duration in seconds from FFmpeg; ffprobe is used only when present."""
    ffmpeg = ffmpeg or _ffmpeg()
    cmd = [ffmpeg, '-nostdin', '-hide_banner', '-i', str(path)]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=30)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise LongformError('Could not read the video. ' + str(exc)[:120]) from None
    match = re.search(r'Duration: (\d+):(\d+):(\d+(?:\.\d+)?)', result.stderr or '')
    if not match:
        raise LongformError('Could not read the video duration. Is this a valid video file?')
    h, m, s = match.groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def media_dimensions(path):
    probe = _ffprobe()
    if not probe:
        return None
    try:
        result = subprocess.run([probe, '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                 'stream=width,height,r_frame_rate', '-of', 'json', str(path)],
                                capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=30)
        streams = json.loads(result.stdout or '{}').get('streams') or []
        if streams:
            return {'width': int(streams[0].get('width') or 0), 'height': int(streams[0].get('height') or 0),
                    'fps': streams[0].get('r_frame_rate')}
    except (OSError, subprocess.TimeoutExpired, ValueError):
        pass
    return None


def probe(path):
    path = Path(path)
    if not path.is_file():
        raise LongformError('The source video is missing. Import it again.')
    return {'duration': media_duration(path), 'dimensions': media_dimensions(path),
            'bytes': path.stat().st_size}


# ---------------------------------------------------------------------------
# Import
# ---------------------------------------------------------------------------

def _valid_url(url):
    if not isinstance(url, str) or len(url) > 4096 or any(c.isspace() for c in url):
        raise LongformError('Paste a valid video link.')
    try:
        parts = urlsplit(url)
    except ValueError:
        raise LongformError('Paste a valid video link.') from None
    if parts.scheme != 'https' or not parts.netloc or parts.username or parts.password:
        raise LongformError('Use an https video link.')
    return url


def _ensure_work():
    WORK.mkdir(parents=True, exist_ok=True)
    return WORK


def _clean_title(value, fallback='Long video'):
    text = re.sub(r'[^\w\s\-()\[\]\'’.,!?&]', '', str(value or '')).strip()
    text = re.sub(r'\s+', ' ', text)[:80]
    return text or fallback


def validate_link(url):
    """Public URL check used by the route before a background import starts."""
    return _valid_url(url)


def download_options(height=720, start=0, end=0):
    if type(height) is not int or height not in (0,480,720,1080):
        raise LongformError('Choose a supported video quality.')
    if any(type(t) is not int or t<0 for t in (start,end)):
        raise LongformError('Enter a valid stream start and end time.')
    if (start or end) and end<=start:
        raise LongformError('The download end must be after its start.')
    limit=f'[height<=?{height}]' if height else ''
    options=['-f', f'bestvideo[ext=mp4][vcodec^=avc1]{limit}+bestaudio[ext=m4a]/bestvideo{limit}+bestaudio/best{limit}']
    if end:
        options.extend(['--download-sections',f'*{start}-{end}'])
    return options


def import_link(url, env, preset_id=None, height=720, start=0, end=0):
    """Download a long video with yt-dlp into the work folder. Returns job info.

    Runs synchronously; the server calls it from a background thread and the
    browser polls the job. `preset_id` lets the caller create the job first so
    the id is known before the download starts.
    """
    url = _valid_url(url)
    options = download_options(height,start,end)
    if not IMPORT_LOCK.acquire(blocking=False):
        raise LongformError('Another long video is already importing. Wait for it to finish.')
    work = _ensure_work()
    job_id = preset_id or uuid.uuid4().hex
    # The server may have registered this id before starting the thread so the
    # browser could poll straight away; adopt that job rather than replacing it.
    if not _has_job(job_id):
        _new_job(job_id, {'kind': 'import', 'state': 'running', 'progress': 0, 'message': 'Connecting…',
                          'started': time.time()})
    try:
        try:
            from local_server import downloader_env
            env = downloader_env(require_ffmpeg=True)
        except Exception as exc:
            raise LongformError('Media importer not ready. ' + str(exc)[:160]) from None
        pattern = work / (job_id + '.%(ext)s')
        # All options must come before the `--` separator; anything after it is
        # treated as a URL to download (that was the bug: --ffmpeg-location was
        # appended after `--`, so yt-dlp tried to "download" the option itself).
        cmd = ext.yt_command(env) + ['--ignore-config', '--no-playlist', '--no-part',
                                     '--socket-timeout', '20', '--retries', '2', '--fragment-retries', '3',
                                     '--abort-on-unavailable-fragments', '--concurrent-fragments', '4', '--no-hls-use-mpegts',
                                     *options,
                                     '--merge-output-format', 'mp4', '--newline', '--progress']
        if env.get('NSTUDIO_FFMPEG'):
            cmd += ['--ffmpeg-location', env['NSTUDIO_FFMPEG']]
        cmd += ['-o', str(pattern), '--', url]
        # YouTube sometimes answers the first request with a "prove you are not a bot" page; one quiet retry
        # usually gets through, so people don't see an error for a passing hiccup.
        for attempt in (0, 1):
            proc = subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    text=True, encoding='utf-8', errors='replace')
            # Keep the tail of the output so a failure can be explained even when the
            # final ERROR line arrives after the progress loop has read everything.
            tail_lines = []
            for line in proc.stdout:
                if _cancelled(job_id):
                    proc.kill()
                    proc.wait(timeout=10)
                    raise LongformError('Download cancelled.')
                tail_lines.append(line)
                if len(tail_lines) > 40:
                    del tail_lines[0]
                m = re.search(r'\[download\]\s+([\d.]+)%', line)
                if m:
                    _update(job_id, progress=float(m.group(1)), message='Downloading · ' + m.group(1) + '%')
                elif 'ERROR' in line:
                    # Show the provider's own reason while the process winds down.
                    tail = re.sub(r'https?://\S+', '[URL]', line.strip())[:200]
                    _update(job_id, message='Provider message · ' + tail)
            proc.wait(timeout=30)
            if _cancelled(job_id):
                raise LongformError('Download cancelled.')
            if attempt == 0 and (proc.returncode or not any(work.glob(job_id + '.*'))) and re.search(r'not a bot|sign in to confirm', ''.join(tail_lines), re.I):
                for p in work.glob(job_id + '.*'):
                    try: p.unlink()
                    except OSError: pass
                _update(job_id, progress=0, message='The video site asked for a quick check. Trying again…')
                time.sleep(4)
                if _cancelled(job_id):
                    raise LongformError('Download cancelled.')
                continue
            break
        if proc.returncode or not any(work.glob(job_id + '.*')):
            proc.stdout = ''.join(tail_lines)
            reason = _provider_error(proc)
            if _needs_js_runtime(proc.stdout):
                reason += ' Also: ' + JS_RUNTIME_WARNING
            raise LongformError(reason)
        candidates = [p for p in work.glob(job_id + '.*') if p.is_file() and p.suffix.lower() in ('.mp4', '.mkv', '.webm', '.mov', '.ts', '.m4v')]
        if len(candidates) != 1:
            raise LongformError('The importer did not return one video file. Try another link.')
        source = candidates[0]
        if source.suffix.lower() != '.mp4':
            ffmpeg = _ffmpeg()
            fixed = work / (job_id + '.mp4')
            remux = subprocess.run([ffmpeg, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source),
                                    '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', str(fixed)],
                                   capture_output=True, timeout=900)
            source.unlink(missing_ok=True)
            if remux.returncode or not fixed.is_file():
                fixed.unlink(missing_ok=True)
                raise LongformError('The downloaded video could not be converted to MP4. Try a different source.')
            source = fixed
        if not ext.is_mp4(source) and source.stat().st_size > 180 * 1024 ** 2:
            # is_mp4 caps at 180 MiB for editor imports; long videos are legitimately bigger.
            head = source.open('rb').read(12)
            if head[4:8] != b'ftyp':
                source.unlink(missing_ok=True)
                raise LongformError('The source did not return an MP4 video.')
        try:
            title = _clean_title(_yt_title(url, env))
        except Exception:
            title = 'Long video'
        info = probe(source)
        if end:
            if info['duration'] > end-start+12:
                raise LongformError('The provider returned the full video instead of the selected section. Try a different source.')
            title += f' [{start//60}:{start%60:02d}–{end//60}:{end%60:02d}]'
        info.update({'id': job_id, 'title': title, 'path': str(source), 'url': url})
        if _needs_js_runtime(''.join(tail_lines)):
            # Non-fatal, but worth telling the user: it degrades YouTube extraction.
            info['warning'] = JS_RUNTIME_WARNING
        _update(job_id, state='done', progress=100, message='Imported', result=info)
        save_history()
        return info
    except LongformError as exc:
        _update(job_id, state='error', message=str(exc)[:400])
        for p in work.glob(job_id + '.*'):
            try: p.unlink()
            except OSError: pass
        raise
    except Exception as exc:
        _update(job_id, state='error', message=('Import failed. ' + re.sub(r'https?://\S+', '[URL]', str(exc))[:200]))
        for p in work.glob(job_id + '.*'):
            try: p.unlink()
            except OSError: pass
        raise LongformError('Import failed. ' + re.sub(r'https?://\S+', '[URL]', str(exc))[:200]) from None
    finally:
        IMPORT_LOCK.release()


def _yt_title(url, env):
    try:
        result = subprocess.run(ext.yt_command(env) + ['--ignore-config', '--no-playlist', '--dump-single-json',
                                                       '--socket-timeout', '10', '--retries', '0', '--', url],
                                env=env, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=40)
        if result.returncode:
            return ''
        data = json.loads(result.stdout or '{}')
        return data.get('title') or data.get('fulltitle') or ''
    except Exception:
        return ''


# yt-dlp is run with stderr merged into stdout, so ext.kick_error() (which reads
# stderr) never sees the reason. Classify the merged output here, with advice that
# fits a long-video import rather than a Kick clip. Never echo URLs or credentials.
_PROVIDER_HINTS = (
    (('unable to connect to proxy', 'failed to establish a new connection', 'getaddrinfo failed', 'failed to resolve', 'name or service not known',
      'nodename nor servname', 'network is unreachable', 'winerror 10061', 'winerror 11001', 'winerror 10051', 'connection refused'),
     'NStudio could not reach the video site. Check your internet connection and try again.'),
    (('no space left','not enough space','disk full'), 'There is not enough free space. Choose a download section or lower quality.'),
    (("is not a valid url", "unable to handle request"), 'The importer received an option it treated as a link. Update NStudio or the importer (Streamers > Update importer).'),
    (('sign in to confirm', 'not a bot', 'confirm you'), 'The provider asked us to sign in to prove we are not a bot. Update the importer (Streamers > Update importer) or use a direct MP4 link.'),
    (('video is unavailable', 'is unavailable', 'private video', 'this video is private', 'members-only', 'join this channel'), 'The provider says this video is unavailable. It may be private, removed, members-only or blocked in your region. Check the link is correct and the video is public.'),
    (('age-restricted', 'age restricted', 'inappropriate for some users'), 'This video is age-restricted and cannot be downloaded without signing in. Use another source.'),
    (('live event', 'is currently live', 'premiere'), 'This is a live or premiering stream. Import it after it ends, or use a recorded VOD.'),
    (('unsupported url:', 'unable to extract', 'is not a valid url.'), 'This link is not supported. Use a direct video page link, not a playlist, post or shortened redirect.'),
    (('no video formats', 'requested format is not available'), 'The provider returned no downloadable video format. Try another link or a lower resolution.'),
    (('timed out', 'timeout'), 'The provider timed out. Check your connection and try again.'),
    (('429', 'too many requests', 'rate-limit'), 'The provider is rate-limiting requests. Wait a few minutes and try again.'),
    (('no module named', 'no such option', 'unrecognized arguments'), 'The installed importer is incompatible with this source. Update the importer (Streamers > Update importer).'),
    (('cookies', 'sign in'), 'The provider requires sign-in. Sign-in-only videos cannot be imported; use a public source.'),
)

JS_RUNTIME_WARNING = ('YouTube extraction ran without a JavaScript runtime (Deno). Some formats may be missing and some '
                      'videos can fail. Run START-NSTUDIO.bat once so it installs Deno, or install Deno and restart NStudio.')


def _needs_js_runtime(text):
    low = (text or '').lower()
    return 'javascript runtime' in low or 'js runtime' in low


def _provider_error(proc):
    """Turn a failed yt-dlp run into one actionable sentence for the AI Clips panel."""
    text = proc.stdout if isinstance(proc.stdout, str) else ''
    lines = [l for l in (text or '').splitlines() if l.strip()]
    detail = next((l.split('ERROR:', 1)[-1].strip() for l in reversed(lines) if 'ERROR:' in l), '')
    low = (text or '').lower()
    for needles, message in _PROVIDER_HINTS:
        if any(n in low for n in needles):
            return message
    if detail and not re.search(r'cookie|authorization|bearer|token|secret|password|header', detail, re.I):
        detail = re.sub(r'https?://[^\s]+', '[URL]', detail)
        detail = re.sub(r'[A-Za-z]:\\[^\r\n]+', '[local path]', detail)
        detail = re.sub(r'[^\x20-\x7e]+', ' ', detail)[:180]
        return 'The provider refused this video: ' + detail
    return 'The import did not complete. Check the link, that the video is public, and your connection; then try again.'


_UPLOAD_EXTS = ('.mp4', '.mov', '.mkv', '.webm', '.m4v')


def import_stream(stream, length, name, background=False):
    """Store an uploaded long video on disk without holding it in memory.

    The body is copied in bounded chunks. Containers other than MP4 are remuxed
    (or, if stream copy is impossible, transcoded) so the stored file really is MP4.
    With background=True that conversion runs as a job the browser polls, so a long
    remux or transcode no longer holds the HTTP request open (v33 bug); the return
    value is then the running job ({'id', 'state': 'running', ...}) instead of the info.
    """
    if not length or length < 0:
        raise LongformError('Choose a video file.')
    if MAX_IMPORT_BYTES is not None and length > MAX_IMPORT_BYTES:
        raise LongformError('This upload exceeds the configured file size.')
    suffix = Path(name or '').suffix.lower()
    suffix = suffix if suffix in _UPLOAD_EXTS else '.mp4'
    title = _clean_title(Path(name or 'video').stem, 'Long video')
    work = _ensure_work()
    if length > shutil.disk_usage(work).free:
        raise LongformError('There is not enough free space for a local copy of this file.')
    job_id = uuid.uuid4().hex
    path = work / (job_id + '.mp4')
    raw = work / (job_id + '.upload' + suffix)
    try:
        remaining = length
        with raw.open('wb') as f:
            while remaining > 0:
                chunk = stream.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                f.write(chunk)
                remaining -= len(chunk)
        if remaining:
            raise LongformError('Incomplete upload. Please retry.')
        with raw.open('rb') as f:
            head = f.read(12)
        if suffix == '.mp4' and head[4:8] == b'ftyp':
            raw.replace(path)
        elif background:
            _new_job(job_id, {'kind': 'import', 'state': 'running', 'progress': 0, 'message': 'Converting to MP4…',
                              'started': time.time()})
            threading.Thread(target=_finish_upload, args=(job_id, raw, path, title),
                             name='nstudio-longform-convert', daemon=True).start()
            return {'id': job_id, 'title': title, 'state': 'running', 'message': 'Converting to MP4…'}
        else:
            _convert_upload(raw, path)
        info = probe(path)
    except subprocess.TimeoutExpired:
        path.unlink(missing_ok=True); raw.unlink(missing_ok=True)
        raise LongformError('Converting the video took too long. Try an MP4 file.') from None
    except Exception:
        path.unlink(missing_ok=True); raw.unlink(missing_ok=True)
        raise
    info.update({'id': job_id, 'title': title, 'path': str(path), 'url': None})
    _new_job(job_id, {'kind': 'import', 'state': 'done', 'progress': 100, 'message': 'Imported',
                      'started': time.time(), 'result': info})
    save_history()
    return info


def _convert_upload(raw, path):
    """Remux (or, failing that, transcode) an uploaded container to MP4, then drop the raw file."""
    ffmpeg = _ffmpeg()
    base = [ffmpeg, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(raw), '-map', '0:v:0', '-map', '0:a:0?']
    done = subprocess.run(base + ['-c', 'copy', '-movflags', '+faststart', str(path)], capture_output=True, timeout=3600)
    if done.returncode or not path.is_file():
        path.unlink(missing_ok=True)
        done = subprocess.run(base + ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac',
                                      '-movflags', '+faststart', str(path)], capture_output=True, timeout=6 * 3600)
    if done.returncode or not path.is_file():
        raise LongformError('This video could not be converted to MP4. Try another file.')
    raw.unlink(missing_ok=True)


def _finish_upload(job_id, raw, path, title):
    """Background half of import_stream(background=True)."""
    try:
        _convert_upload(raw, path)
        info = probe(path)
    except subprocess.TimeoutExpired:
        path.unlink(missing_ok=True); raw.unlink(missing_ok=True)
        _update(job_id, state='error', message='Converting the video took too long. Try an MP4 file.')
        return
    except Exception as exc:
        path.unlink(missing_ok=True); raw.unlink(missing_ok=True)
        msg = str(exc) if isinstance(exc, LongformError) else 'This video could not be converted to MP4. Try another file.'
        _update(job_id, state='error', message=msg[:400])
        return
    info.update({'id': job_id, 'title': title, 'path': str(path), 'url': None})
    _update(job_id, state='done', progress=100, message='Imported', result=info)
    save_history()


def import_file(file_bytes, name):
    """Compatibility wrapper for callers that already hold the bytes."""
    import io
    if not file_bytes:
        raise LongformError('Choose a video file.')
    return import_stream(io.BytesIO(file_bytes), len(file_bytes), name)


# Keys that never leave this PC: the on-disk path and the internal cancel flag.
_PRIVATE_KEYS = ('path', 'cancel')


def job_status(job_id):
    """A copy of the job that is safe to send to the browser.

    The job dict is read under the same short lock every writer uses, so this
    never blocks behind a running analysis and never observes a half-updated job.
    """
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        if not job:
            raise LongformError('This analysis is no longer available. Start it again.')
        snapshot = dict(job)
    result = snapshot.get('result')
    if isinstance(result, dict) and 'path' in result:
        snapshot['result'] = {k: v for k, v in result.items() if k not in _PRIVATE_KEYS}
    return {k: v for k, v in snapshot.items() if k not in _PRIVATE_KEYS}


def source_path(job_id):
    job = _job(job_id)
    path = job.get('result', {}).get('path') if job.get('kind') == 'import' else job.get('path')
    if not path or not Path(path).is_file():
        raise LongformError('The source video is no longer on disk. Import it again.')
    return Path(path)


CLIP_PAD = 3.0  # seconds kept either side so the trim can still be nudged in the editor
CLIP_LOCK = threading.Lock()


def _keyframe_before(path, t):
    """Time of the last video keyframe at or before t (None if ffprobe is missing or fails)."""
    probe = _ffprobe()
    if not probe:
        return None
    for back in (10, 40):
        lo = max(0.0, t - back)
        cmd = [probe, '-v', 'error', '-select_streams', 'v:0', '-skip_frame', 'nokey',
               '-read_intervals', f'{lo:.3f}%{t + 0.05:.3f}', '-show_entries', 'frame=pts_time',
               '-of', 'csv=p=0', str(path)]
        try:
            out = subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout
        except (OSError, subprocess.TimeoutExpired):
            return None
        times = [float(x) for x in re.findall(r'^\s*(\d+(?:\.\d+)?)', out, re.M)]
        times = [x for x in times if x <= t + 0.001]
        if times:
            return max(times)
        if lo == 0.0:
            return 0.0
    return None


def _video_start(path):
    """Where the picture starts on the file's own clock (players count from the container start)."""
    probe = _ffprobe()
    try:
        out = subprocess.run([probe, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=start_time:format=start_time',
                              '-of', 'default=nw=1', str(path)], capture_output=True, text=True, timeout=30).stdout
        found = re.findall(r'start_time=([\d.]+)', out)
        video, container = float(found[0]), float(found[-1])
        return max(0.0, video - container)
    except (OSError, ValueError, IndexError, subprocess.TimeoutExpired, TypeError):
        return 0.0


def cut_clip(job_id, start, end):
    """A short MP4 of start..end (plus a little either side) from a stored long video, so the
    editor never has to load the whole recording. Returns (path, offset): offset is the source
    time where the cut file begins. Stream copy from a keyframe (instant, no quality loss);
    falls back to an exact re-encode when keyframes cannot be read."""
    src = source_path(job_id)
    if not (0 <= start < end) or end - start > 3 * 3600:
        raise LongformError('Choose a valid clip range.')
    total = media_duration(src)
    lo, hi = max(0.0, start - CLIP_PAD), min(total, end + CLIP_PAD)
    if hi - lo >= total - 0.5:
        return src, 0.0  # the clip is (almost) the whole video
    folder = _ensure_work() / 'clips'
    folder.mkdir(exist_ok=True)
    with CLIP_LOCK:
        key = f'{job_id}-{int(lo * 1000)}-{int(hi * 1000)}'
        for old in sorted(folder.glob('*.mp4'), key=lambda p: p.stat().st_mtime)[:-6]:
            if not old.name.startswith(key):
                try: old.unlink()
                except OSError: pass
        ffmpeg = _ffmpeg()
        k = _keyframe_before(src, lo)  # seek a hair past it: ffmpeg jumps to the keyframe at or before the time
        if k is not None:
            out = folder / f'{key}-copy.mp4'
            if not out.is_file():
                tmp = out.with_suffix('.part.mp4')
                cmd = [ffmpeg, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-ss', f'{k + 0.002:.3f}', '-i', str(src),
                       '-t', f'{hi - k:.3f}', '-map', '0:v:0', '-map', '0:a?', '-c', 'copy',
                       '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', str(tmp)]
                if subprocess.run(cmd, capture_output=True, timeout=300).returncode == 0 and tmp.is_file() and tmp.stat().st_size > 1000:
                    os.replace(tmp, out)
                else:
                    tmp.unlink(missing_ok=True)
            if out.is_file():
                # Audio may start a moment before the keyframe; the file's clock starts at its first
                # packet, so the picture begins slightly after 0 in the cut file.
                return out, k - _video_start(out)
        out = folder / f'{key}-exact.mp4'
        if not out.is_file():
            tmp = out.with_suffix('.part.mp4')
            cmd = [ffmpeg, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-ss', f'{lo:.3f}', '-i', str(src),
                   '-t', f'{hi - lo:.3f}', '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast',
                   '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(tmp)]
            if subprocess.run(cmd, capture_output=True, timeout=900).returncode != 0 or not tmp.is_file():
                tmp.unlink(missing_ok=True)
                raise LongformError('Could not cut this clip from the source video.')
            os.replace(tmp, out)
        return out, lo

def delete_source(job_id):
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        if not job:
            return
        if job.get('state') == 'running':
            raise LongformError('This video is still importing. Wait for it to finish or cancel it first.')
        # An analysis of this source reads the file in a worker thread; deleting
        # the file under it would turn into a confusing failure mid-job.
        running = [j for j in JOBS.values() if j.get('kind') == 'analyze' and j.get('source') == job_id
                   and j.get('state') == 'running']
        if running:
            raise LongformError('This video is still being analysed. Wait for it to finish or cancel it first.')
        path = (job.get('result') or {}).get('path') or job.get('path')
        # Finished analyses of this source go with it; their clips are unusable without the file.
        for other_id in [k for k, j in JOBS.items() if j.get('kind') == 'analyze' and j.get('source') == job_id]:
            JOBS.pop(other_id, None)
        JOBS.pop(job_id, None)
        if _LAST_SPEECH.get('source') == job_id:
            _LAST_SPEECH.clear()
    if path:
        Path(path).unlink(missing_ok=True)
    save_history()


# ---------------------------------------------------------------------------
# Audio analysis (energy + speech density) — cheap, runs before Whisper
# ---------------------------------------------------------------------------

def audio_profile(path, sample_rate=16000, start=0, length=None):
    """Decode to 16 kHz mono float32 with FFmpeg and compute per-100ms energy.

    Returns (samples, energy) where energy[i] is the RMS of the 100 ms window i.
    """
    ffmpeg = _ffmpeg()
    cmd = [ffmpeg, '-nostdin', '-hide_banner', '-loglevel', 'error', '-ss', str(start), '-i', str(path), '-vn', '-ac', '1',
           '-ar', str(sample_rate), *(['-t',str(length)] if length else []), '-f', 'f32le', 'pipe:1']
    try:
        result = subprocess.run(cmd, capture_output=True, timeout=60 * 60)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise LongformError('Could not decode the audio. ' + str(exc)[:120]) from None
    if result.returncode or not result.stdout:
        raise LongformError('This video has no decodable audio track.')
    try:
        import numpy as np
    except ImportError:
        raise LongformError('numpy is required for analysis. Run START-NSTUDIO.bat once.') from None
    samples = np.frombuffer(result.stdout, dtype='<f4')
    window = sample_rate // 10
    n = samples.size // window
    if n <= 0:
        raise LongformError('The audio is too short to analyse.')
    frames = samples[:n * window].reshape(n, window)
    # Reduce directly, avoiding a second full recording in float64.
    energy = np.sqrt(np.einsum('ij,ij->i', frames, frames, dtype=np.float64) / window)
    return samples, energy


def energy_features(energy):
    """Per-100ms features used by the highlight scorer. Pure numpy, no model."""
    import numpy as np
    e = energy.astype(np.float64)
    if e.size < 10:
        return {'loudness': e, 'spikes': np.zeros_like(e), 'silence': np.zeros_like(e), 'noise_floor': 0.0}
    floor = np.percentile(e, 20)
    loud = np.maximum(0.0, e - floor)
    # Normalise so a quiet talk show and a loud stream both map to 0..1.
    scale = np.percentile(loud, 95) or 1e-6
    loud = np.clip(loud / scale, 0, 1)
    kernel = np.ones(5) / 5
    smooth = np.convolve(loud, kernel, mode='same')
    spikes = np.maximum(0.0, loud - smooth)
    spike_scale = np.percentile(spikes, 98) or 1e-6
    spikes = np.clip(spikes / spike_scale, 0, 1)
    silence = (e < floor + 0.25 * scale * 0.05).astype(np.float64)
    return {'loudness': loud, 'spikes': spikes, 'silence': silence, 'noise_floor': float(floor)}


# ---------------------------------------------------------------------------
# Highlight selection
# ---------------------------------------------------------------------------

# Words that reliably mark a strong moment in streamer / commentary content.
HOOK_WORDS = set('''win won winning lose losing lost clutch insane crazy wild unbelievable
    insane incredible best worst ever never wait what no way oh my god omg holy wtf
    dude bro guys look watch check this out right here right now listen
    happened happens happen moment moment secret tip trick hack truth lie lied
    actually literally honestly basically real really fact facts
    first last finally biggest smallest huge giant massive tiny
    mistake mistakes fail fails failed failing gotcha caught
    banned fired quit quits quitting hired exposed cheating cheater
    money cash million thousand dollars paid free expensive cheap
    girlfriend boyfriend mom dad parents family friend friends
    police cops arrested jail court judge lawsuit sued
    died dead death killed hospital doctor sick injury injured hurt
    pregnant baby born wedding married divorce broke up cheating
    breaking news update announced confirms confirmed denies denied
    challenge reaction reacts reacted tried trying test tested
    top bottom rank ranked ranking list countdown
    '''.split())

STOP_WORDS = set('''a an the and or but if then so because as of to in on at by for with
    about into over after is are was were be been being am do does did have has had
    i you he she it we they me him her us them my your his its our their this that
    these those there here what which who whom when where why how all any both each
    few more most other some such no nor not only own same than too very can will
    just don should now of s t re ve ll d m o y ain aren couldn didn doesn hadn
    hasn haven isn ma mightn mustn needn shan shouldn wasn weren won wouldn
    like yeah um uh hmm hm huh okay ok oh ah er erm
    '''.split())


def _tokens(text):
    return re.findall(r"[A-Za-z0-9']+", (text or '').lower())


def _sentence_end(word_text):
    return bool(re.search(r'[.!?。！？]$', word_text or ''))


def keyword_scores(words):
    """Topic keywords for titles/hashtags: frequency-weighted, stop-word-free.

    Attention words (wait, insane, clutch) are excluded: they mark a moment but
    do not describe the topic, so they make poor hashtags.
    """
    counts = Counter()
    for w in words:
        for tok in _tokens(w.get('text', '')):
            if len(tok) > 3 and tok not in STOP_WORDS and tok not in HOOK_WORDS and not tok.isdigit():
                counts[tok] += 1
    total = sum(counts.values()) or 1
    return [{'word': w, 'weight': c / total, 'count': c} for w, c in counts.most_common(40)]


def score_candidates(words, energy_feat, duration, settings):
    """Slide a window across the transcript and rank non-overlapping highlights.

    words: [{start, end, text}] sorted by start. energy_feat: output of energy_features.
    settings: {min_len, max_len, target_len, count, focus}

    The score is a transparent weighted estimate, not a prediction of views:
      speech pace   - words per second; dense, fast talk holds attention
      energy        - mean loudness above the video's own quiet floor
      spike         - the loudest sudden burst in the window (shouts, laughs, impacts)
      hook          - attention words in the first three seconds
      keywords      - strong words anywhere in the clip
      focus         - user-typed topic terms (optional, weighted heavily)
      length        - closeness to the preferred clip length
    """
    import numpy as np
    if not words:
        return [], keyword_scores([])
    min_len = float(settings.get('min_len', 15))
    max_len = float(settings.get('max_len', 60))
    target = float(settings.get('target_len', 30))
    count = int(settings.get('count', 10))
    focus = str(settings.get('focus', '') or '').strip().lower()
    focus_terms = [t for t in _tokens(focus) if len(t) > 2]
    loud, spikes, silence = energy_feat['loudness'], energy_feat['spikes'], energy_feat['silence']

    # Normalise pace against this video's own speaking rate so a slow podcast
    # and a fast streamer are judged on their own scale.
    tokens = [_tokens(w['text']) for w in words]
    counts = list(accumulate(map(len, tokens), initial=0))
    hooks = list(accumulate((int(any(t in HOOK_WORDS for t in row)) for row in tokens), initial=0))
    times = [w['start'] for w in words]
    total_words = counts[-1]
    total_speech = sum(w['end'] - w['start'] for w in words) or 1.0
    base_pace = total_words / total_speech

    def window(t0, t1):
        a, b = int(t0 * 10), max(int(t0 * 10) + 1, int(t1 * 10))
        a, b = min(a, loud.size - 1), min(b, loud.size)
        if b <= a:
            return 0.0, 0.0, 0.0
        return float(loud[a:b].mean()), float(spikes[a:b].max()), float(silence[a:b].mean())

    # Candidate boundaries start only at sentence/paragraph starts so clips
    # open cleanly. Ends are tried at every sentence end inside the length band.
    # Whisper often transcribes singing and fast continuous speech without any
    # full stops, so also accept a pause after a word or a clause mark as an end;
    # without that, a 2-minute run of unpunctuated words can never close a clip.
    starts = [i for i, w in enumerate(words) if i == 0 or _sentence_end(words[i - 1]['text']) or w['start'] - words[i - 1]['end'] > 0.6]
    def _break_after(i):
        w = words[i]
        if _sentence_end(w['text']) or re.search(r'[,;:—-]$', w['text']):
            return True
        return i == len(words) - 1 or words[i + 1]['start'] - w['end'] > 0.35
    ends = [i for i in range(len(words)) if _break_after(i)]
    if len(ends) < 2:
        # Nothing punctuated at all: allow ending on any word so clips can still form.
        ends = list(range(len(words)))
    candidates = []
    for si in starts:
        w0 = words[si]
        best = None
        hook_stop = bisect_left(times, w0['start'] + 3.0, si)
        for rank in range(bisect_left(ends, si), len(ends)):
            ei = ends[rank]
            w1 = words[ei]
            length = w1['end'] - w0['start']
            if length > max_len:
                break
            if length < min_len:
                continue
            nwords = counts[ei+1] - counts[si]
            pace = nwords / max(length, 0.1)
            pace_score = min(1.0, pace / max(base_pace * 1.35, 0.1))
            mean_loud, max_spike, sil = window(w0['start'], w1['end'])
            # Hook: strong words in the first ~3 seconds decide whether viewers stay.
            hook_hits = hooks[min(ei+1,hook_stop)] - hooks[si]
            hook_score = min(1.0, hook_hits / 2.0)
            keyword_hits = hooks[ei+1] - hooks[si]
            # Length prior: near the target length scores highest; very short or long loses.
            length_prior = max(0.0, 1.0 - abs(length - target) / max(target, 1.0))
            # Prefer endings that close a thought rather than the farthest possible one.
            closing = 1.0 if _sentence_end(w1['text']) else 0.85 if re.search(r'[,;:—-]$', w1['text']) else 0.6
            # A long clip must keep earning its length: dilute the per-word signals
            # so a tight 20 s moment can beat a draggy 45 s one on the same content.
            dilution = min(1.0, 22.0 / max(length, 1.0)) ** 0.5
            focus_score = 0.0
            if focus_terms:
                toks = {t for row in tokens[si:ei+1] for t in row}
                focus_score = min(1.0, sum(1 for t in focus_terms if t in toks) / max(1, len(focus_terms)) * 2.0)
            score = (0.18 * pace_score * dilution + 0.22 * mean_loud + 0.16 * max_spike +
                     0.16 * hook_score * dilution + 0.05 * min(1.0, keyword_hits / 4.0) * dilution +
                     0.08 * length_prior + 0.03 * closing + 0.30 * focus_score)
            score = float(min(1.0, score))
            if best is None or score > best['score']:
                text = ' '.join(w['text'] for w in words[si:ei+1]).strip()
                best = {'start': round(w0['start'], 2), 'end': round(w1['end'], 2), 'length': round(length, 2),
                        'score': score, 'text': text, 'si': si, 'ei': ei,
                        'parts': {'speech': pace_score, 'energy': mean_loud, 'spike': max_spike, 'hook': hook_score,
                                  'silence': sil, 'focus': focus_score, 'length': length_prior}}
        if best:
            candidates.append(best)
    # Keep the best non-overlapping candidates. Ties go to the earlier moment.
    candidates.sort(key=lambda c: (-c['score'], c['start']))
    chosen, taken = [], []
    for c in candidates:
        if any(c['start'] < b and c['end'] > a for a, b in taken):
            continue
        chosen.append(c)
        taken.append((c['start'], c['end']))
        if len(chosen) >= max(1, count):
            break
    chosen.sort(key=lambda c: c['start'])
    return chosen, keyword_scores(words)


def _clip_payload(c, index, duration, words=()):
    parts = c['parts']
    hook_text = ' '.join(_tokens(c['text'])[:12])
    score = int(round(c['score'] * 100))
    # Honest labels: an estimate from local signals, not a prediction of views.
    label = 'Strong' if score >= 70 else 'Good' if score >= 50 else 'Fair'
    # Per-word timings relative to the clip start, so the editor's caption
    # engine can keep word-level caption styles in sync without re-transcribing.
    clip_words = [{'s': round(max(0.0, w['start'] - c['start']), 3), 'e': round(min(c['length'], w['end'] - c['start']), 3),
                   't': w['text']} for w in words if w['end'] > c['start'] and w['start'] < c['end']]
    return {'id': 'clip-' + uuid.uuid5(uuid.NAMESPACE_URL, f"{c['start']}-{c['end']}-{c['text'][:40]}").hex[:12],
            'index': index + 1, 'start': c['start'], 'end': c['end'], 'length': round(c['length'], 1),
            'score': score, 'label': label, 'text': c['text'],
            'hook': hook_text[:140] or c['text'][:140],
            'words': clip_words,
            'parts': {'Pace': round(parts['speech'] * 100), 'Energy': round(parts['energy'] * 100),
                      'Hook': round(parts['hook'] * 100), 'Focus': round(parts['focus'] * 100)}}


def score_payload(chosen, keywords, duration, source_id, model):
    words_in_clip = sum(len(_tokens(c['text'])) for c in chosen)
    return {'source': source_id, 'model': model, 'duration': duration, 'clips': chosen,
            'keywords': keywords, 'words_in_clips': words_in_clip}


# ---------------------------------------------------------------------------
# Transcription (faster-whisper through CTranslate2; audio decoded by FFmpeg)
# ---------------------------------------------------------------------------

def _tools_env():
    """Environment with .nstudio-tools on the path so optional AI packages import."""
    env = os.environ.copy()
    env['PYTHONPATH'] = str(ROOT / '.nstudio-tools') + (os.pathsep + env['PYTHONPATH'] if env.get('PYTHONPATH') else '')
    return env


def ai_tools_status():
    """Report which optional local AI packages are importable right now."""
    missing = []
    for module, package in (('numpy', 'numpy'), ('cv2', 'opencv-python-headless'), ('ctranslate2', 'ctranslate2'),
                            ('faster_whisper', 'faster-whisper'), ('tokenizers', 'tokenizers')):
        try:
            if module == 'faster_whisper':
                _av_shim()
            __import__(module)
        except Exception:
            missing.append(package)
    return {'ready': not missing, 'missing': sorted(set(missing))}


# Everything installs into .nstudio-tools (never system Python), wheels only.
# faster-whisper is installed without dependencies because two of its pins
# (onnxruntime, older av) have no wheel for the newest Python; the pieces that
# matter here are installed explicitly instead.
# PyAV ('av') is not needed: NStudio always hands faster-whisper decoded samples (see _av_shim).
AI_PACKAGES = ['numpy', 'opencv-python-headless', 'ctranslate2', 'tokenizers<1,>=0.13', 'huggingface-hub']
AI_NO_DEPS = ['faster-whisper']


def install_ai_tools(progress=None):
    """Install the optional local AI packages into .nstudio-tools after consent.

    Mirrors startup_tools.ensure_python_tools: pip --isolated, wheels only,
    staged into a temp dir, verified, then swapped in. Existing tools are kept
    on failure. Returns the status after installation.
    """
    say = progress or (lambda *_: None)
    say('Checking Python media tools…')
    base = ROOT / '.nstudio-tools'
    # huggingface-hub pulls these; list them so --isolated resolves fully offline-safe.
    deps = ['filelock', 'ftfy', 'packaging', 'pyyaml', 'regex', 'requests', 'tqdm', 'colorama',
            'charset_normalizer', 'idna', 'urllib3', 'certifi', 'safetensors']
    pip = [sys.executable, '-m', 'pip', '--isolated', 'install', '--index-url', 'https://pypi.org/simple',
           '--disable-pip-version-check', '--no-cache-dir', '--timeout', '30', '--retries', '2', '--no-input',
           '--only-binary=:all:', '--target', str(base)]
    say('Downloading AI tools (about 100 MB, once)…')
    result = subprocess.run(pip + ['--upgrade', *AI_PACKAGES, *deps], capture_output=True, text=True,
                            encoding='utf-8', errors='replace', timeout=900)
    if result.returncode:
        raise LongformError('AI tools installation failed: ' + (result.stderr or result.stdout)[-300:])
    result = subprocess.run(pip + ['--upgrade', '--no-deps', *AI_NO_DEPS], capture_output=True, text=True,
                            encoding='utf-8', errors='replace', timeout=600)
    if result.returncode:
        raise LongformError('Speech engine installation failed: ' + (result.stderr or result.stdout)[-300:])
    # Verify by importing from the tools folder in a fresh process (what the server does).
    code = ('import sys; sys.path.insert(0, sys.argv[1]); '
            'import importlib.util as _u, types as _t; "av" in sys.modules or _u.find_spec("av") or sys.modules.setdefault("av", _t.ModuleType("av")); '
            'import numpy, cv2, ctranslate2, tokenizers, faster_whisper; '
            'print("ok")')
    probe = subprocess.run([sys.executable, '-I', '-c', code, str(base)], capture_output=True, text=True,
                           encoding='utf-8', errors='replace', timeout=120)
    if probe.returncode or 'ok' not in (probe.stdout or ''):
        raise LongformError('AI tools did not pass verification: ' + (probe.stderr or '')[-300:])
    say('AI tools installed and verified.')
    return ai_tools_status()


_MODEL_CACHE = {}


def _av_shim():
    """faster-whisper imports PyAV when it loads, but only uses it to decode audio files.
    NStudio always passes 16 kHz samples it already decoded, so the 80 MB PyAV build is not
    shipped; an empty stand-in lets faster-whisper load. A real PyAV, if present, is used as is."""
    import importlib.util
    import types
    if 'av' not in sys.modules and importlib.util.find_spec('av') is None:
        sys.modules.setdefault('av', types.ModuleType('av'))


def caption_samples(data, model, lang, cancel):
    """The editor sends only the chosen mix, in mono 16 kHz float32."""
    try:
        import numpy as np
    except ImportError:
        raise LongformError('Local speech tools unavailable. Choose "Inside NStudio" captions.') from None
    samples = np.frombuffer(data, dtype='<f4')
    if not np.isfinite(samples).all() or np.max(np.abs(samples)) < .0001:
        raise LongformError('No audible speech. Check your track mute buttons and volume.')
    if cancel():
        raise LongformError('Caption processing cancelled.')
    result = transcribe(samples, model, None if lang=='auto' else lang, cancel=cancel)
    return [[w['start'],w['end'],w['text']] for w in result['words']
            if w['end'] >= w['start'] and w['text'].strip()]


def transcribe(samples, model_name=DEFAULT_MODEL, language=None, progress=None, cancel=None):
    """Transcribe a 16 kHz mono float32 numpy array into [{start,end,text,p}] words.

    The model is downloaded once from Hugging Face into .nstudio-models and kept
    loaded for the session so re-analysing the same video is instant.
    """
    try:
        _av_shim()
        from faster_whisper import WhisperModel
    except ImportError:
        raise LongformError('Local speech recognition is not installed. Open AI Studio and install the free AI tools once.') from None
    model_name = model_name if model_name in WHISPER_MODELS else DEFAULT_MODEL
    repo, size, hint = WHISPER_MODELS[model_name]
    MODELS.mkdir(parents=True, exist_ok=True)
    try:
        if model_name not in _MODEL_CACHE:
            _MODEL_CACHE.clear()   # one model in memory at a time; large-v3 needs ~3 GB
            options = dict(device='cpu', compute_type='int8', download_root=str(MODELS))
            try:
                _MODEL_CACHE[model_name] = WhisperModel(repo, local_files_only=True, **options)
            except (OSError, ValueError, RuntimeError):
                _MODEL_CACHE[model_name] = WhisperModel(repo, **options)
        model = _MODEL_CACHE[model_name]
    except Exception as exc:
        raise LongformError('Could not load the speech model (' + size + '). Check your connection the first time it downloads. ' + str(exc)[:120]) from None
    try:
        # No built-in VAD: it needs onnxruntime, which has no wheel for this
        # Python. Silence is handled after the fact with the energy map instead.
        segments, info = model.transcribe(
            samples, language=language, task='transcribe', word_timestamps=True,
            vad_filter=False, beam_size=1 if model_name == 'tiny' else 5, condition_on_previous_text=False,
            no_speech_threshold=0.6, log_prob_threshold=-1.0,
        )
        words = []
        total = samples.size / 16000.0
        for seg in segments:
            if cancel and cancel():
                raise LongformError('Analysis cancelled.')
            for w in seg.words or []:
                text = (w.word or '').strip()
                if not text:
                    continue
                words.append({'start': round(float(w.start), 3), 'end': round(float(w.end), 3),
                              'text': text, 'p': round(float(w.probability or 0), 3)})
            if progress and words:
                progress(min(1.0, words[-1]['end'] / max(total, 0.1)))
        return {'language': info.language, 'language_probability': round(float(info.language_probability or 0), 3),
                'duration': total, 'words': words, 'model': model_name}
    except LongformError:
        raise
    except Exception as exc:
        raise LongformError('Transcription failed. ' + str(exc)[:160]) from None


# ---------------------------------------------------------------------------
# The analysis job: one long video -> energy + transcript -> ranked clips
# ---------------------------------------------------------------------------

def _drop_hallucinations(words, energy_feat):
    """Remove Whisper output that lands on silence or repeats, which are the two
    hallucination patterns VAD normally prevents. Uses the real audio energy."""
    import numpy as np
    loud = energy_feat['loudness']
    kept = []
    for w in words:
        a = min(int(w['start'] * 10), loud.size - 1)
        b = max(a + 1, min(int(w['end'] * 10), loud.size))
        level = float(loud[a:b].mean())
        # Quiet sections (below the video's own floor + margin) are not speech.
        if level < 0.04 and w['p'] < 0.7:
            continue
        # A single word stretched over many seconds is a classic hallucination.
        if w['end'] - w['start'] > 6.0:
            continue
        kept.append(w)
    # Collapse runs of the same word repeated more than 4 times in a row.
    out = []
    for w in kept:
        run = 1
        for prev in reversed(out):
            if _tokens(prev['text']) == _tokens(w['text']) and _tokens(w['text']):
                run += 1
            else:
                break
        if run > 4:
            continue
        out.append(w)
    return out


def _settings(payload):
    """Validate and default the analysis options sent by the editor."""
    if not isinstance(payload, dict):
        raise LongformError('Invalid analysis options.')
    allowed = {'min_len', 'max_len', 'target_len', 'count', 'focus', 'model', 'language', 'reframe', 'reanalyse', 'range_start', 'range_end'}
    if set(payload) - allowed:
        raise LongformError('Unknown analysis option.')
    def num(key, default, lo, hi):
        value = payload.get(key, default)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not lo <= value <= hi:
            raise LongformError('Option ' + key + ' must be between ' + str(lo) + ' and ' + str(hi) + '.')
        return float(value)
    min_len = num('min_len', 15, 5, 120)
    max_len = num('max_len', 60, min_len, 180)
    target = num('target_len', 30, min_len, max_len)
    count = int(num('count', 10, 1, 30))
    start = num('range_start', 0, 0, math.inf)
    end = num('range_end', 0, 0, math.inf)
    if end and end-start < min_len:
        raise LongformError('Choose a section at least as long as your minimum clip.')
    focus = ' '.join(str(payload.get('focus', '') or '').split())[:200]
    model = payload.get('model', DEFAULT_MODEL)
    if model not in WHISPER_MODELS:
        model = DEFAULT_MODEL
    language = payload.get('language') or None
    if language and (not isinstance(language, str) or len(language) > 8):
        raise LongformError('Invalid language.')
    return {'min_len': min_len, 'max_len': max_len, 'target_len': target, 'count': count,
            'focus': focus, 'model': model, 'language': language, 'range_start':start, 'range_end':end,
            'reframe': payload.get('reframe') is True, 'reanalyse': payload.get('reanalyse') is True}


def start_analysis(source_id, payload):
    """Launch analysis in the background. Returns the analysis job id."""
    settings = _settings(payload)
    source = _job(source_id)
    if source.get('state') != 'done':
        raise LongformError('Wait for the video to finish importing.')
    path = Path(source['result']['path'])
    if not path.is_file():
        raise LongformError('The source video is no longer on disk. Import it again.')
    if not ai_tools_status()['ready']:
        raise LongformError('Install the free local AI tools first (AI Studio > AI Clips > Install).')
    if not ANALYZE_LOCK.acquire(blocking=False):
        raise LongformError('Another analysis is already running. Wait for it to finish or cancel it.')
    job_id = uuid.uuid4().hex
    _new_job(job_id, {'kind': 'analyze', 'state': 'running', 'progress': 0.0, 'message': 'Starting…', 'stage': 'decode',
                      'cancel': False, 'source': source_id, 'started': time.time(), 'settings': settings})

    def run():
        try:
            result = analyse(path, settings, job_id)
            _update(job_id, state='done', progress=1.0, message='Done', result=result, stage='done')
        except LongformError as exc:
            _update(job_id, state='error', message=str(exc), stage='error')
        except Exception as exc:
            _update(job_id, state='error', message='Analysis failed. ' + str(exc)[:200], stage='error')
        finally:
            # Only finished work is persisted, so a failed/cancelled run leaves the last good clips in history.
            save_history()
            ANALYZE_LOCK.release()

    threading.Thread(target=run, name='nstudio-longform', daemon=True).start()
    return job_id


def cancel_analysis(job_id):
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        if job and job.get('state') == 'running':
            job['cancel'] = True
    return job_status(job_id)


def _cancelled(job_id):
    with JOBS_LOCK:
        return bool(JOBS.get(job_id, {}).get('cancel'))


def analyse(path, settings, job_id):
    """Run the full pipeline for one source. `job_id` is published to through _update()."""
    def progress(stage, fraction, message):
        # Only ever move forward: the tracker stage starts after transcription ends.
        with JOBS_LOCK:
            previous = JOBS.get(job_id, {}).get('progress', 0.0)
        _update(job_id, stage=stage, progress=float(max(previous, min(1.0, fraction))), message=message)
    def cancelled():
        return _cancelled(job_id)
    # 1. Decode audio once; both the energy map and Whisper use these samples.
    progress('decode', 0.02, 'Decoding audio...')
    source_duration = media_duration(path)
    start = settings.get('range_start', 0)
    stop = settings.get('range_end', 0) or source_duration
    if stop > source_duration + .05 or start >= stop:
        raise LongformError('Choose a time range within the imported video.')
    if stop-start < settings['min_len']:
        raise LongformError('This video is shorter than the minimum clip length.')
    stat = Path(path).stat()
    key = (str(path), stat.st_size, stat.st_mtime_ns, start, stop, settings['model'], settings['language'])
    reuse = not settings.get('reanalyse') and _LAST_SPEECH.get('key') == key
    if reuse:
        duration, feat, transcript = _LAST_SPEECH['data']
        progress('transcribe', .8, 'Reusing transcript…')
    else:
        _LAST_SPEECH.clear()
        import numpy as np
        # Retain only compact energy values and words between blocks.
        offset, duration, energy_blocks, all_words = 0, 0, [], []
        while offset < stop-start-.001:
            if cancelled():
                raise LongformError('Analysis cancelled.')
            length=min(SPEECH_BLOCK_SECONDS,stop-start-offset)
            if stop-start-offset-length < .1:
                length=stop-start-offset
            samples, energy = audio_profile(path, start=start+offset, length=length)
            duration = offset + float(samples.size / 16000.0)
            energy_blocks.append(energy)
            def report(f):
                fraction=(offset+length*f)/(stop-start)
                progress('transcribe',.08+.72*fraction, f'Transcribing · {int(fraction*100)}%')
            report(0)
            block=transcribe(samples,settings['model'],settings['language'],progress=report,cancel=cancelled)
            del samples
            if not offset:
                transcript={**block,'words':all_words}
            all_words.extend({**w,'start':w['start']+offset,'end':w['end']+offset} for w in block['words'])
            offset+=length
            if duration < offset-.1:
                break
        feat=energy_features(np.concatenate(energy_blocks))
    if duration < settings['min_len']:
        raise LongformError('This video is shorter than the minimum clip length.')
    if cancelled():
        raise LongformError('Analysis cancelled.')
    if not reuse:
        _LAST_SPEECH.update(key=key, source=_source_of(job_id), data=(duration, feat, transcript))
    words = _drop_hallucinations(transcript['words'], feat)
    if not words:
        raise LongformError('No reliable speech was detected. Auto clips need clear talking; try a larger model under Model, or trim manually.')
    # Whisper can print a handful of confident-looking words for music or tones.
    # Require real speech coverage before trusting any of it.
    speech_seconds = sum(max(0.0, w['end'] - w['start']) for w in words)
    if speech_seconds < min(3.0, duration * 0.05) or len(words) < 6:
        raise LongformError('No reliable speech was detected. Auto clips need clear talking; try a larger model under Model, or trim manually.')
    # 3. Score and pick non-overlapping highlights.
    progress('score', 0.82, 'Choosing highlight moments…')
    chosen, keywords = score_candidates(words, feat, duration, settings)
    # Explain thin results honestly. Music, ambient footage or speech the model
    # could not follow show up as short transcript stretches separated by long
    # gaps, so no stretch reaches the minimum clip length; low language
    # confidence and very few words per second point the same way.
    runs, run = [], 1.0
    for a, b in zip(words, words[1:]):
        if b['start'] - a['end'] > 1.5:
            runs.append(run); run = 1.0
        else:
            run += b['end'] - a['start']
    runs.append(run)
    longest = max(runs) if runs else 0.0
    speech_rate = len(words) / max(duration, 1.0)
    sparse = longest < settings['min_len'] or speech_rate < 0.6 or (transcript['language_probability'] or 1) < 0.55
    why_sparse = (f'The transcript breaks into short stretches (longest {longest:.0f} s, minimum clip {settings["min_len"]:.0f} s), '
                  'which usually means music, ambient footage or speech the model could not follow. '
                  'Try a smaller Min length, a larger model (Model), the spoken language, or a talking video. Auto clips need clear speech.')
    if not chosen:
        raise LongformError('No strong moments found. ' + (why_sparse if sparse else 'Try a wider clip length or fewer clips.'))
    # Word timings stay relative to the clip. Preview, tracking and export use source time.
    clips = [_clip_payload(c, i, duration, words) for i, c in enumerate(chosen)]
    for clip in clips:
        if start:
            clip['start'] = round(clip['start']+start, 3)
            clip['end'] = round(clip['end']+start, 3)
            clip['id'] += '-' + str(round(start*1000))
    # 4. Titles, hashtags and captions per clip (extractive, local).
    for c in clips:
        c['titles'] = suggest_titles(c['text'])
        c['hashtags'] = suggest_hashtags(c['text'], keywords)
        c['caption'] = suggest_caption(c['text'], keywords)
    # 5. Optional face-tracking path per clip for the auto-reframe.
    reframe_error = None
    dims = media_dimensions(path) or {}
    src_w, src_h = int(dims.get('width') or 1920), int(dims.get('height') or 1080)
    if settings['reframe']:
        try:
            import vision
            for i, c in enumerate(clips):
                if cancelled():
                    raise LongformError('Analysis cancelled.')
                progress('reframe', 0.85 + 0.15 * i / max(1, len(clips)), f'Tracking the speaker · clip {i + 1} of {len(clips)}')
                pts = vision.track_clip(path, c['start'], c['length'], src_w, src_h, progress=lambda f: None)
                c['track'] = vision.to_editor_keyframes(pts, c['length'])
        except LongformError:
            raise
        except Exception as exc:
            # Tracking is optional; clips are still useful without a camera path.
            reframe_error = str(exc)[:160]
    for c in clips:
        c.setdefault('track', [])
    if reframe_error or (settings['reframe'] and not any(c['track'] for c in clips)):
        # Say plainly when tracking found nothing rather than leaving the user to guess.
        reframe_error = reframe_error or 'No face or person was detected in these clips, so no camera path was made.'
    if cancelled():
        raise LongformError('Analysis cancelled.')
    progress('done', 1.0, 'Done')
    with JOBS_LOCK:
        title = (JOBS.get(JOBS.get(job_id, {}).get('source'), {}).get('result') or {}).get('title')
    return {'source': _source_of(job_id), 'title': title, 'duration': round(duration, 2),
            'language': transcript['language'], 'language_probability': transcript['language_probability'],
            'model': transcript['model'], 'clips': clips, 'keywords': keywords[:30],
            'reused_transcript': reuse, 'source_duration':source_duration,
            'transcript_words': len(words), 'settings': {k: v for k, v in settings.items() if k != 'language'},
            'width': src_w, 'height': src_h, 'reframe_error': reframe_error,
            'speech_rate': round(speech_rate, 3), 'longest_speech_run': round(longest, 2),
            'quality_note': why_sparse if sparse and len(clips) < 2 else None}


def _source_of(job_id):
    with JOBS_LOCK:
        return JOBS.get(job_id, {}).get('source')


def latest_analysis(source_id):
    """The most recent finished analysis job for a source, or None."""
    with JOBS_LOCK:
        jobs = [dict(v) | {'_id': k} for k, v in JOBS.items()
                if v.get('kind') == 'analyze' and v.get('source') == source_id and v.get('state') == 'done' and v.get('result')]
    if not jobs:
        return None
    jobs.sort(key=lambda j: -(j.get('started') or 0))
    return jobs[0]


def list_sources():
    """History: every imported video still on disk, newest first, each with a summary of its latest clips."""
    with JOBS_LOCK:
        jobs = [(k, dict(v)) for k, v in JOBS.items() if v.get('kind') == 'import']
    out = []
    for job_id, job in jobs:
        result = job.get('result') or {}
        if job.get('state') != 'done' or not result.get('path') or not Path(result['path']).is_file():
            continue
        latest = latest_analysis(job_id)
        clips = (latest or {}).get('result', {}).get('clips') or []
        summary = None
        if latest:
            lr = latest.get('result') or {}
            summary = {'id': latest['_id'], 'model': lr.get('model'), 'clips': len(clips),
                       'score': max((int(c.get('score', 0) or 0) for c in clips if isinstance(c, dict)), default=0),
                       'language': lr.get('language')}
        out.append({'id': job_id, 'title': result.get('title') or 'Long video', 'duration': result.get('duration'),
                    'bytes': result.get('bytes'), 'url': result.get('url'), 'dimensions': result.get('dimensions'),
                    'warning': result.get('warning'), 'started': job.get('started', 0), 'analysis': summary})
    out.sort(key=lambda s: -(s['started'] or 0))
    return out


# History is loaded by local_server.main() at startup (not at import time), so a
# caller can point WORK/HISTORY elsewhere first (tests use an isolated folder).


# ---------------------------------------------------------------------------
# Titles / hashtags (extractive, no external AI)
# ---------------------------------------------------------------------------

def suggest_titles(text, max_titles=3):
    """Pick the most informative sentence as a title and build simple variants."""
    sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+', text or '') if len(s.strip()) > 12]
    if not sentences:
        return []
    ranked = []
    for s in sentences:
        toks = _tokens(s)
        hits = sum(1 for t in toks if t in HOOK_WORDS)
        ranked.append((hits, len(toks), s))
    ranked.sort(key=lambda r: (-r[0], r[1]))
    best = ranked[0][2]
    titles = [best[:100]]
    hook = next((t for t in _tokens(best) if t in HOOK_WORDS), None)
    if hook:
        titles.append((hook.upper() + ' · ' + best[:88])[:100])
    if len(sentences) > 1:
        titles.append(sentences[0][:100])
    out, seen = [], set()
    for t in titles[:max_titles]:
        key = t.lower()
        if key not in seen:
            seen.add(key)
            out.append(t)
    return out


def suggest_hashtags(text, keywords, max_tags=8):
    tags = []
    for item in keywords:
        w = item['word']
        if len(w) < 4 or w.lower() in HOOK_WORDS or w.lower() in STOP_WORDS:
            continue
        tags.append('#' + re.sub(r"[^A-Za-z0-9_]", '', w))
        if len(tags) >= max_tags:
            break
    if not tags:
        for w in ('fyp', 'foryou', 'clips', 'streamer', 'viral'):
            tags.append('#' + w)
    # Common discovery tags that apply to any short.
    for extra in ('#fyp', '#foryou', '#viral'):
        if extra.lower() not in [t.lower() for t in tags]:
            tags.append(extra)
    if 'kick' in (text or '').lower():
        tags.append('#kick')
    return tags[:max_tags + 3]


def suggest_caption(text, keywords, max_len=2200):
    """A ready-to-paste post caption built from the clip's own words."""
    title = (suggest_titles(text, 1) or [''])[0]
    body = ' '.join(_tokens(text)[:60])
    if len(body) > 400:
        body = body[:400].rsplit(' ', 1)[0] + '…'
    text_out = (title + '\n\n' + body if body else title).strip()
    return text_out[:max_len]
