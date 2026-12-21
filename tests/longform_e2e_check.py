"""End-to-end analysis test on a real media file: speech + loud burst + moving face.

Builds a 100 s test video from the public JFK sample (varied gain, one loud
section), then runs longform.analyse() with reframe on and checks the result.
"""
import os, re, subprocess, sys, tempfile, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / '.nstudio-tools'))
os.environ['PYTHONPATH'] = str(ROOT / '.nstudio-tools')
import numpy as np, cv2, urllib.request
import longform, vision

ff = vision.ffmpeg()
tmp = Path(tempfile.mkdtemp(prefix='nstudio-e2e-'))
# 1. Speech: download the JFK sample once, decode, tile to ~100 s with gain changes.
jfk = tmp / 'jfk.flac'
jfk.write_bytes(urllib.request.urlopen('https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac', timeout=60).read())
raw = subprocess.run([ff, '-nostdin', '-hide_banner', '-loglevel', 'error', '-i', str(jfk), '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], capture_output=True).stdout
clip = np.frombuffer(raw, dtype='<f4')
tiles = int(np.ceil(100 * 16000 / clip.size))
audio = np.tile(clip, tiles)[:100 * 16000].copy()
# Quiet intro (0-20 s), normal (20-60 s), LOUD burst (60-75 s), normal, quiet outro.
audio[:20 * 16000] *= 0.15
audio[60 * 16000:75 * 16000] *= 2.2
audio[92 * 16000:] *= 0.15
# 2. Video: 640x360, a drifting person-like subject (person detector path).
w, h, fps, secs = 640, 360, 25, 100
video = tmp / 'long.mp4'
frames = []
for i in range(fps * secs):
    img = np.full((h, w, 3), 25, dtype=np.uint8)
    cv2.rectangle(img, (0, 0, w, h // 2), (60, 70, 80), -1)
    cx = int(120 + (w - 240) * (0.5 + 0.5 * np.sin(i / 40)))
    cy = h // 2 + 40
    cv2.rectangle(img, (cx - 30, cy - 90), (cx + 30, cy), (40, 40, 200), -1)     # torso
    cv2.circle(img, (cx, cy - 110), 28, (190, 170, 150), -1)                      # head
    frames.append(img)
p2 = subprocess.Popen([ff, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24',
                       '-s', f'{w}x{h}', '-r', str(fps), '-i', 'pipe:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(tmp / 'v.mp4')], stdin=subprocess.PIPE)
for img in frames:
    p2.stdin.write(img.tobytes())
p2.stdin.close(); p2.wait()
wav = tmp / 'a.wav'
import wave
with wave.open(str(wav), 'wb') as f:
    f.setnchannels(1); f.setsampwidth(2); f.setframerate(16000)
    f.writeframes((np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes())
subprocess.run([ff, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(tmp / 'v.mp4'), '-i', str(wav),
                '-c', 'copy', '-c:a', 'aac', '-shortest', str(video)], check=True)
print('test video', video, video.stat().st_size, 'bytes;', round(video.stat().st_size / 1e6, 1), 'MB')

# 3. Run the real analysis (the worker reports progress through the job registry).
settings = longform._settings({'count': 6, 'target_len': 20, 'min_len': 10, 'max_len': 40, 'reframe': True, 'model': 'tiny'})
job_id = 'e2e' + '0' * 29
longform._new_job(job_id, {'kind': 'analyze', 'state': 'running', 'progress': 0.0, 'message': 'Starting…', 'cancel': False, 'source': 'test', 'title': 'test'})
t0 = time.time()
result = longform.analyse(video, settings, job_id)
longform._update(job_id, state='done', progress=1.0, message='Done', result=result)
print('analysed in', round(time.time() - t0, 1), 's')
print('duration', result['duration'], 'lang', result['language'], 'words', result['transcript_words'], 'size', result['width'], 'x', result['height'])
best = max(result['clips'], key=lambda c: c['score'])
print('clips:', len(result['clips']), 'best score', best['score'], 'at', best['start'], '-', best['end'])
for c in result['clips']:
    print(f"  #{c['index']} {c['start']:6.1f}-{c['end']:6.1f} {c['length']:5.1f}s score {c['score']:3d} {c['label']:6s} track={len(c['track'])} words={len(c['words'])} parts={c['parts']}")
    print('       titles:', c['titles'][:1], 'tags:', c['hashtags'][:4])
    assert c['words'], 'every clip carries its word timings'
    assert all(0 <= w['s'] < w['e'] <= c['length'] + 0.05 for w in c['words']), 'word times are relative to the clip'
starts = sorted((c['start'], c['end']) for c in result['clips'])
assert all(starts[i][1] <= starts[i + 1][0] for i in range(len(starts) - 1)), 'clips overlap'
assert 10 <= best['length'] <= 40
assert 55 <= best['start'] <= 80, 'the loud section should produce the best clip'
assert best['titles'] and best['hashtags'] and best['caption']
# The job the browser would poll never exposes the cancel flag or a local path.
status = longform.job_status(job_id)
assert 'cancel' not in status and 'path' not in status['result'], 'job status leaks private keys'
assert not any(re.search(r'[A-Za-z]:\\', v) for v in [status.get('message', '')]), 'status message contains a local path'
print('reframe_error:', result['reframe_error'])
print('OK')
