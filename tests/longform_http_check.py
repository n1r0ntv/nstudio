"""Live HTTP test for the AI Clips routes against the real local server."""
import json, os, subprocess, sys, time, urllib.request, urllib.error, wave, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / '.nstudio-tools'))

def post(path, data, headers=None, raw=False):
    h = {'Content-Type': 'application/json', 'Origin': 'http://127.0.0.1:' + PORT}
    h.update(headers or {})
    body = data if raw else json.dumps(data).encode()
    req = urllib.request.Request('http://127.0.0.1:' + PORT + path, data=body, headers=h, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read())
        except Exception: return e.code, {}

def get(path, headers=None):
    req = urllib.request.Request('http://127.0.0.1:' + PORT + path, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()

env = os.environ.copy(); env['CLIP_STUDIO_NO_BROWSER'] = '1'
# Find a free port by letting the server pick; read it from stdout.
server = subprocess.Popen([sys.executable, str(ROOT / 'local_server.py')], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=str(ROOT))
line = server.stdout.readline()
import re
PORT = re.search(r'localhost:(\d+)', line).group(1)
print('server on port', PORT, '|', line.strip())
import numpy as np
try:
    # 1. status
    s, d = post('/api/longform/status', {})
    print('status', s, d); assert s == 200 and d['ok'] and 'tools' in d
    # 2. security: cross-origin and missing permission are refused
    s, d = post('/api/longform/import', {'url': 'https://youtu.be/x'})
    print('import without permission ->', s); assert s == 400
    s, d = post('/api/longform/import', {'url': 'http://evil', 'permission': True})
    print('import non-https ->', s); assert s == 400
    # 3. file import: a real 20 s MP4 with a tone (no speech -> analyze must fail cleanly)
    ff = subprocess.run(['where', 'ffmpeg'], capture_output=True, text=True).stdout.strip().splitlines()[0]
    tmp = Path(tempfile.mkdtemp(prefix='nstudio-http-'))
    w, h, fps, secs = 320, 180, 10, 20
    subprocess.run([ff, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', f'color=c=blue:s={w}x{h}:r={fps}:d={secs}',
                    '-f', 'lavfi', '-i', f'sine=frequency=440:duration={secs}', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', str(tmp / 'tone.mp4')], check=True)
    data = (tmp / 'tone.mp4').read_bytes()
    s, d = post('/api/longform/import/file', data, {'Content-Type': 'video/mp4', 'X-NStudio-Name': 'Tone test.mp4'}, raw=True)
    print('file import', s, {k: v for k, v in d.get('job', {}).items() if k != 'path'})
    assert s == 200 and d['job']['duration'] > 19 and d['job']['title'] == 'Tone test'
    assert 'path' not in d['job'], 'file import must not expose a local path'
    src = d['job']['id']
    # 4. analyze: tone has no speech -> must fail cleanly, not crash
    s, d = post('/api/longform/analyze', {'source': src, 'count': 3, 'min_len': 5, 'max_len': 20, 'target_len': 10})
    print('analyze started', s, d); assert s == 200 and d['job']
    for _ in range(120):
        s, _, body = get(f'/api/longform/job/{d["job"]}')
        job = json.loads(body)['job']
        if job['state'] in ('done', 'error'): break
        time.sleep(1)
    print('analyze result state:', job['state'], '|', job['message'][:100])
    assert job['state'] == 'error' and 'speech' in job['message'].lower()
    # 5. media streaming with Range
    s, h, body = get(f'/api/longform/media/{src}', {'Range': 'bytes=0-99'})
    print('media range', s, len(body), h.get('Content-Range'))
    assert s == 206 and len(body) == 100 and h.get('Content-Range', '').startswith('bytes 0-99/')
    s, h, body = get(f'/api/longform/media/{src}')
    print('media full', s, len(body)); assert s == 200 and len(body) == len(data)
    s, h, body = get('/api/longform/media/00000000000000000000000000000000')
    print('media unknown ->', s); assert s in (400, 404)
    # 6. analyze with bad options is rejected
    s, d = post('/api/longform/analyze', {'source': src, 'count': 999})
    print('bad options ->', s); assert s == 400
    s, d = post('/api/longform/analyze', {'source': src, 'evil': 1})
    print('unknown option ->', s); assert s == 400
    # 7. delete
    s, d = post('/api/longform/delete', {'source': src}); print('delete', s, d); assert s == 200
    s, h, body = get(f'/api/longform/media/{src}'); print('media after delete ->', s); assert s in (400, 404)
    # 8. unknown route
    s, d = post('/api/longform/nope', {}); print('unknown route ->', s); assert s == 404
    print('ALL HTTP CHECKS PASSED')
finally:
    server.kill()
