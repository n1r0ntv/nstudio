"""Join several videos one after another into one main video, on this PC.

Each part is uploaded once (raw body, no multipart), then FFmpeg scales every part to the
first part's size and frame rate, adds silence where a part has no sound, and concatenates
them into one H.264/AAC MP4. The work runs as a background job the editor polls.
Files live in .nstudio-longform/join and are removed when a new join starts or the app closes.
"""
import re, shutil, subprocess, threading, time, uuid
from pathlib import Path

import longform

MAX_PARTS = 20
MAX_PART_BYTES = 8 * 1024 ** 3
_EXTS = {'.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'}
JOBS = {}
LOCK = threading.Lock()


class JoinError(Exception):
    pass


def _dir():
    d = longform._ensure_work() / 'join'
    d.mkdir(parents=True, exist_ok=True)
    return d


def _part_path(part_id):
    if not re.fullmatch(r'[0-9a-f]{32}', part_id or ''):
        raise JoinError('Unknown video part.')
    hits = [p for p in _dir().glob(part_id + '.part*') if p.is_file()]
    if not hits:
        raise JoinError('A video part is missing. Add the videos again.')
    return hits[0]


def save_part(stream, length, name):
    """Copy an uploaded part to disk in bounded chunks. Returns its id."""
    if not length or length < 0:
        raise JoinError('Choose a video file.')
    if length > MAX_PART_BYTES:
        raise JoinError('This video is too big to join (8 GB max).')
    d = _dir()
    if length > shutil.disk_usage(d).free:
        raise JoinError('There is not enough free space to join these videos.')
    suffix = Path(name or '').suffix.lower()
    suffix = suffix if suffix in _EXTS else '.mp4'
    part_id = uuid.uuid4().hex
    path = d / (part_id + '.part' + suffix)
    remaining = length
    try:
        with path.open('wb') as f:
            while remaining > 0:
                chunk = stream.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                f.write(chunk)
                remaining -= len(chunk)
        if remaining:
            raise JoinError('Incomplete upload. Please retry.')
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return part_id


def describe(path, ffmpeg=None):
    """Size, frame rate, duration and whether there is sound, read from FFmpeg's own report."""
    ffmpeg = ffmpeg or longform._ffmpeg()
    out = subprocess.run([ffmpeg, '-nostdin', '-hide_banner', '-i', str(path)], capture_output=True,
                         text=True, encoding='utf-8', errors='replace', timeout=60).stderr or ''
    video = re.search(r'Stream #[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})[^\n]*', out)
    if not video:
        raise JoinError('One of the videos could not be read. Try an MP4 file.')
    fps = re.search(r'(\d+(?:\.\d+)?) fps', video.group(0)) or re.search(r'(\d+(?:\.\d+)?) tbr', video.group(0))
    dur = re.search(r'Duration: (\d+):(\d+):(\d+(?:\.\d+)?)', out)
    rotate = re.search(r'rotate\s*:\s*(-?\d+)|rotation of (-?\d+(?:\.\d+)?)', out)
    w, h = int(video.group(1)), int(video.group(2))
    if rotate and abs(round(float(rotate.group(1) or rotate.group(2)))) % 180 == 90:
        w, h = h, w
    return {'width': w, 'height': h, 'fps': float(fps.group(1)) if fps else 30.0,
            'duration': int(dur.group(1)) * 3600 + int(dur.group(2)) * 60 + float(dur.group(3)) if dur else 0.0,
            'audio': bool(re.search(r'Stream #[^\n]*Audio:', out))}


def build_command(ffmpeg, parts, infos, out):
    """FFmpeg arguments that join the parts at the first part's size and frame rate."""
    first = infos[0]
    w, h = first['width'] // 2 * 2, first['height'] // 2 * 2
    fps = min(60.0, max(10.0, round(first['fps'] * 1000) / 1000))
    cmd = [ffmpeg, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y']
    for p in parts:
        cmd += ['-i', str(p)]
    chains, pairs = [], []
    for i, info in enumerate(infos):
        chains.append(f'[{i}:v:0]scale={w}:{h}:force_original_aspect_ratio=decrease,'
                      f'pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps={fps},format=yuv420p[v{i}]')
        if info['audio']:
            chains.append(f'[{i}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a{i}]')
        else:
            chains.append(f'anullsrc=r=48000:cl=stereo,atrim=duration={max(0.05, info["duration"]):.3f},'
                          f'aformat=sample_fmts=fltp:channel_layouts=stereo[a{i}]')
        pairs.append(f'[v{i}][a{i}]')
    chains.append(''.join(pairs) + f'concat=n={len(parts)}:v=1:a=1[v][a]')
    cmd += ['-filter_complex', ';'.join(chains), '-map', '[v]', '-map', '[a]',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k',
            '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', str(out)]
    return cmd


def _set(job_id, **fields):
    with LOCK:
        JOBS[job_id].update(fields)


def status(job_id):
    with LOCK:
        job = JOBS.get(job_id)
        if not job:
            raise JoinError('This join is no longer available. Start it again.')
        return {k: v for k, v in job.items() if k not in ('path', 'proc')}


def output_path(job_id):
    with LOCK:
        job = JOBS.get(job_id)
    if not job or job.get('state') != 'done' or not Path(job.get('path', '')).is_file():
        raise JoinError('The joined video is not ready.')
    return Path(job['path'])


def cleanup(keep=()):
    """Remove old join files (everything except the given ids)."""
    try:
        d = _dir()
    except OSError:
        return
    for p in d.iterdir():
        if p.is_file() and not any(p.name.startswith(k) for k in keep):
            try:
                p.unlink()
            except OSError:
                pass


def start(part_ids):
    if not isinstance(part_ids, list) or not 2 <= len(part_ids) <= MAX_PARTS:
        raise JoinError(f'Choose between 2 and {MAX_PARTS} videos to join.')
    parts = [_part_path(str(p)) for p in part_ids]
    with LOCK:
        if any(j.get('state') == 'running' for j in JOBS.values()):
            raise JoinError('Another join is still running. Wait for it to finish.')
    job_id = uuid.uuid4().hex
    cleanup(keep=[str(p) for p in part_ids])
    out = _dir() / (job_id + '.joined.mp4')
    with LOCK:
        JOBS.clear()
        JOBS[job_id] = {'id': job_id, 'state': 'running', 'progress': 0, 'message': 'Reading videos…',
                        'started': time.time(), 'path': str(out)}
    threading.Thread(target=_run, args=(job_id, parts, out), name='nstudio-join', daemon=True).start()
    return job_id


def _run(job_id, parts, out):
    try:
        ffmpeg = longform._ffmpeg()
        infos = [describe(p, ffmpeg) for p in parts]
        total = sum(i['duration'] for i in infos) or 1
        _set(job_id, message='Joining videos…', duration=round(total, 3), parts=[round(i['duration'], 3) for i in infos])
        proc = subprocess.Popen(build_command(ffmpeg, parts, infos, out), stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, text=True, encoding='utf-8', errors='replace')
        _set(job_id, proc=proc)
        for line in proc.stdout:
            m = re.match(r'out_time_us=(\d+)', line.strip())
            if m:
                _set(job_id, progress=min(99, round(int(m.group(1)) / 1e6 / total * 100)))
        err = proc.stderr.read()
        proc.stdout.close(); proc.stderr.close()
        if proc.wait() or not out.is_file():
            raise JoinError('These videos could not be joined. ' + err.strip().splitlines()[-1][:200] if err.strip() else
                            'These videos could not be joined. Try MP4 files.')
        for p in parts:
            p.unlink(missing_ok=True)
        _set(job_id, state='done', progress=100, message='Joined', bytes=out.stat().st_size, proc=None)
    except Exception as exc:
        out.unlink(missing_ok=True)
        msg = str(exc) if isinstance(exc, (JoinError, longform.LongformError)) else 'These videos could not be joined. Try MP4 files.'
        _set(job_id, state='error', message=msg[:400], proc=None)


def cancel(job_id):
    with LOCK:
        job = JOBS.get(job_id)
        proc = job and job.get('proc')
    if proc:
        proc.kill()
    if job:
        _set(job_id, state='error', message='Cancelled.')
