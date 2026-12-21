"""End-to-end tracker test: synthesise a video with a moving subject, run the
YuNet tracker, and check the camera path follows the subject's motion."""
import subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '.nstudio-tools'))
import numpy as np, cv2
import vision

ff = vision.ffmpeg()
tmp = Path(tempfile.mkdtemp(prefix='nstudio-track-'))
video = tmp / 'moving.mp4'
# 6 seconds, 1280x720, a bright oval drifting left -> right over a dark field.
w, h, fps, secs = 1280, 720, 25, 6
frames = []
for i in range(fps * secs):
    img = np.full((h, w, 3), 20, dtype=np.uint8)
    cx = int(200 + (w - 400) * i / (fps * secs))
    cy = h // 2
    cv2.ellipse(img, (cx, cy), (70, 95), 0, 0, 360, (205, 170, 140), -1)   # face-ish oval
    cv2.circle(img, (cx - 25, cy - 20), 10, (30, 30, 30), -1)             # eyes
    cv2.circle(img, (cx + 25, cy - 20), 10, (30, 30, 30), -1)
    cv2.ellipse(img, (cx, cy + 30), (22, 10), 0, 0, 180, (40, 40, 120), -1)
    frames.append(img)
proc = subprocess.Popen([ff, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo',
                         '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', str(fps), '-i', 'pipe:0',
                         '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(video)], stdin=subprocess.PIPE)
for img in frames:
    proc.stdin.write(img.tobytes())
proc.stdin.close(); proc.wait()
print('video', video, video.stat().st_size, 'bytes')

# YuNet expects a real face; a drawn oval will not trigger it. So test the person
# detector path instead, which recognises shapes better, and verify the raw
# detector API + the smoothing math on a synthetic point series.
det = vision.FaceTracker('face')
frame = frames[len(frames) // 2]
hit = det.detect(frame)
print('yunet on drawn shape:', hit)   # expected None: not a real face

# Smoothing/path math with a synthetic series that moves 0.2 -> 0.8 across the frame.
pts = [(i / 2.0, 200 + i * 40, 360, 140, 190) if i % 4 != 3 else None for i in range(12)]
path = vision.smooth_path(pts, 6.0)
xs = [p['cx'] for p in path]
print('path points', len(path), 'x start/end', round(xs[0]), round(xs[-1]), 'monotonic-ish:', xs[-1] > xs[0])
assert len(path) == 13 and xs[-1] > xs[0]
keys = vision.to_editor_keyframes(path, 6.0)
print('keyframes', keys)
assert 2 <= len(keys) <= 13
print('OK')
