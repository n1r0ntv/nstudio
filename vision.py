"""Subject tracking for auto-reframe: find the speaker's face (YuNet) or a
person (YOLO11n) across a clip and produce a smooth follow-cam path.

Runs entirely on this PC through OpenCV's DNN module. The tracker samples a
few frames per second, not every frame, which is enough for a smooth camera
path and keeps a 30-second clip under a couple of seconds of work.
"""
import json, math, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

import numpy as np

MODELS = Path(__file__).resolve().parent / '.nstudio-models'
YUNET_URL = ('https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/'
             'face_detection_yunet/face_detection_yunet_2026may.onnx')
YUNET_SHA256 = 'ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0'
YOLO_URL = 'https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n.onnx'
YOLO_SHA256 = '634279b40c07c6391472c51ad45b81ebc48706a9a1fe72dd3396322acd0c053b'
# Sampling: 2 fps keeps a 60 s clip to ~120 small inferences.
TRACK_FPS = 2.0
TRACK_SIZE = 320          # frames are downscaled so faces land in YuNet's 10-300 px band


class VisionError(RuntimeError):
    pass


def _cv2():
    try:
        import cv2
        return cv2
    except ImportError:
        raise VisionError('OpenCV is required for auto-reframe. Install the AI tools once from AI Studio.') from None


def ensure_model(name):
    """Download a model once into .nstudio-models and verify its checksum."""
    import hashlib
    from urllib.request import Request, urlopen
    path = MODELS / (name + '.onnx')
    url, digest = (YUNET_URL, YUNET_SHA256) if name == 'yunet' else (YOLO_URL, YOLO_SHA256)
    if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
        return path
    MODELS.mkdir(parents=True, exist_ok=True)
    try:
        with urlopen(Request(url, headers={'User-Agent': 'NStudio/1.0'}), timeout=120) as response:
            data = response.read(64 * 1024 * 1024 + 1)
    except Exception as exc:
        raise VisionError('Could not download the tracking model. Check your connection. ' + str(exc)[:100]) from None
    if len(data) > 64 * 1024 * 1024 or hashlib.sha256(data).hexdigest() != digest:
        raise VisionError('The tracking model did not match its published checksum.')
    path.write_bytes(data)
    return path


def ffmpeg():
    import integrations as _ext
    path = _ext.find_tool('ffmpeg')
    if not path:
        try:
            from local_server import _FFMPEG
            path = _FFMPEG
        except Exception:
            path = None
    if not path or not Path(path).is_file():
        raise VisionError('FFmpeg is required for auto-reframe.')
    return path


def read_frames(path, start, duration, fps=TRACK_FPS, size=TRACK_SIZE):
    """Yield (time_offset, frame_bgr, src_w, src_h) decoded by FFmpeg at `fps`."""
    cv2 = _cv2()
    ff = ffmpeg()
    # Probe the source size so the scale filter keeps the aspect ratio exact.
    probe = subprocess.run([ff, '-nostdin', '-hide_banner', '-i', str(path)], capture_output=True,
                           text=True, encoding='utf-8', errors='replace', timeout=30)
    m = re.search(r'Video:.*?(\d{2,5})x(\d{2,5})', probe.stderr or '')
    if not m:
        raise VisionError('Could not read the video dimensions.')
    src_w, src_h = int(m.group(1)), int(m.group(2))
    scale = size / max(src_w, src_h)
    out_w, out_h = max(2, int(round(src_w * scale)) // 2 * 2), max(2, int(round(src_h * scale)) // 2 * 2)
    cmd = [ff, '-nostdin', '-hide_banner', '-loglevel', 'error', '-ss', f'{start:.3f}', '-t', f'{duration:.3f}',
           '-i', str(path), '-an', '-vf', f'fps={fps},scale={out_w}:{out_h}', '-f', 'rawvideo', '-pix_fmt', 'bgr24', 'pipe:1']
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    frame_bytes = out_w * out_h * 3
    idx = 0
    try:
        while True:
            buf = proc.stdout.read(frame_bytes)
            if len(buf) < frame_bytes:
                break
            frame = np.frombuffer(buf, dtype=np.uint8).reshape(out_h, out_w, 3)
            yield idx / fps, frame, src_w, src_h
            idx += 1
    finally:
        proc.stdout.close()
        proc.kill()
        proc.wait(timeout=10)


class FaceTracker:
    """YuNet face detection. Falls back to person detection when no face is found."""
    def __init__(self, prefer='face'):
        cv2 = _cv2()
        self.cv2 = cv2
        self.prefer = prefer
        self.detector = None
        self.person = None
        if prefer in ('face', 'auto'):
            self.detector = cv2.FaceDetectorYN.create(str(ensure_model('yunet')), '', (TRACK_SIZE, TRACK_SIZE), 0.6, 0.3, 5000)

    def _load_person(self):
        if self.person is None:
            self.person = self.cv2.dnn.readNetFromONNX(str(ensure_model('yolo11n')))
        return self.person

    def detect(self, frame):
        """Return the best (cx, cy, w, h, score) in frame pixels, or None."""
        cv2 = self.cv2
        h, w = frame.shape[:2]
        best = None
        if self.detector is not None and self.prefer != 'person':
            self.detector.setInputSize((w, h))
            _, faces = self.detector.detect(frame)
            if faces is not None and len(faces):
                for f in faces:
                    x, y, bw, bh = f[0], f[1], f[2], f[3]
                    score = float(f[14])
                    # Largest, most confident face wins; faces are compared on box area.
                    rank = score * math.sqrt(max(bw, 1) * max(bh, 1))
                    if best is None or rank > best[4]:
                        best = (x + bw / 2, y + bh / 2, bw, bh, rank)
        if best is None and self.prefer in ('person', 'auto'):
            best = self._person(frame)
        return best

    def _person(self, frame):
        cv2 = self.cv2
        net = self._load_person()
        h, w = frame.shape[:2]
        size = 640
        scale = min(size / w, size / h)
        nw, nh = int(round(w * scale)), int(round(h * scale))
        canvas = np.full((size, size, 3), 114, dtype=np.uint8)
        resized = cv2.resize(frame, (nw, nh))
        pad_x, pad_y = (size - nw) // 2, (size - nh) // 2
        canvas[pad_y:pad_y + nh, pad_x:pad_x + nw] = resized
        blob = cv2.dnn.blobFromImage(canvas, 1.0 / 255.0, (size, size), swapRB=True)
        net.setInput(blob)
        out = net.forward()
        out = out.reshape(-1, out.shape[-1]) if out.ndim == 3 else out
        if out.shape[0] < out.shape[1]:   # (1,84,8400) -> (8400,84)
            out = out.T
        best = None
        for row in out:
            scores = row[4:]
            cls = int(scores.argmax())
            conf = float(scores[cls])
            if cls != 0 or conf < 0.35:
                continue
            cx, cy, bw, bh = row[:4]
            rank = conf * math.sqrt(max(bw, 1) * max(bh, 1))
            if best is None or rank > best[4]:
                best = (cx, cy, bw, bh, rank)
        if best is None:
            return None
        # Map back from the letterboxed canvas to frame coordinates.
        return ((best[0] - pad_x) / scale, (best[1] - pad_y) / scale, best[2] / scale, best[3] / scale, best[4])


def smooth_path(points, duration, fps=TRACK_FPS, smoothing=0.6):
    """Turn sparse detections into a per-frame camera path in source pixels.

    points: list of (t, cx, cy, w, h) or None for frames with no detection.
    Returns a list of {t, x, y, zoom} where x,y are normalised centres (0..1)
    and zoom is the crop scale relative to the full frame (>=1 means zoomed in).
    """
    n = int(math.ceil(duration * fps)) + 1
    xs = np.full(n, np.nan)
    ys = np.full(n, np.nan)
    zs = np.full(n, np.nan)
    for item in points:
        if item is None:
            continue
        t, cx, cy, w, h = item
        i = int(round(t * fps))
        if 0 <= i < n:
            xs[i], ys[i] = cx, cy
            zs[i] = max(w * 1.8, h * 1.6)   # crop size that frames a head with margin
    if np.isnan(xs).all():
        return []
    # Fill gaps by linear interpolation so the camera glides through missed frames.
    idx = np.arange(n)
    good = ~np.isnan(xs)
    xs = np.interp(idx, idx[good], xs[good])
    ys = np.interp(idx, idx[good], ys[good])
    zs = np.interp(idx, idx[good], zs[good])
    # Exponential smoothing: enough to kill jitter, little enough to follow a walk.
    def smooth(arr, alpha):
        out = np.empty_like(arr)
        out[0] = arr[0]
        for i in range(1, len(arr)):
            out[i] = alpha * arr[i] + (1 - alpha) * out[i - 1]
        return out
    a = 1.0 - smoothing
    xs, ys, zs = smooth(xs, a), smooth(ys, a), smooth(zs, a)
    return [{'t': i / fps, 'cx': float(xs[i]), 'cy': float(ys[i]), 'crop': float(zs[i])} for i in range(n)]


def track_clip(path, start, duration, src_w, src_h, prefer='auto', progress=None):
    """Run the tracker over one clip. Returns a path in normalised source units."""
    tracker = FaceTracker(prefer)
    points = []
    total = max(1, int(duration * TRACK_FPS))
    for i, (t, frame, fw, fh) in enumerate(read_frames(path, start, duration)):
        hit = tracker.detect(frame)
        if hit is not None:
            sx, sy = src_w / frame.shape[1], src_h / frame.shape[0]
            points.append((t, hit[0] * sx, hit[1] * sy, hit[2] * sx, hit[3] * sy))
        else:
            points.append(None)
        if progress:
            progress(i / total)
    path_pts = smooth_path(points, duration)
    # Normalise to 0..1 of the source frame and compute the 9:16 crop.
    for p in path_pts:
        p['x'] = p.pop('cx') / src_w
        p['y'] = p.pop('cy') / src_h
        crop = p.pop('crop')
        # Zoom: how much larger the 9:16 crop is than the detected head box.
        # A landscape source needs a big zoom to fill a portrait frame.
        p['zoom'] = float(np.clip(src_h / max(crop, 1.0) * 0.9, 1.0, 3.5))
    return path_pts


def to_editor_keyframes(path_pts, clip_duration, max_keys=12):
    """Compress the per-frame path into a handful of keyframes for the editor.

    Accepts the normalised output of track_clip (x/y/zoom) or the raw pixel
    output of smooth_path (cx/cy/crop), so either stage can be inspected.
    """
    if not path_pts:
        return []
    step = max(1, len(path_pts) // max_keys)
    def key(p):
        if 'x' in p:
            return {'t': round(p['t'], 2), 'x': round(p['x'], 4), 'y': round(p['y'], 4), 'zoom': round(p['zoom'], 3)}
        return {'t': round(p['t'], 2), 'cx': round(p['cx'], 1), 'cy': round(p['cy'], 1), 'crop': round(p['crop'], 1)}
    keys = [key(p) for p in path_pts[::step]]
    if path_pts[-1]['t'] - keys[-1]['t'] > 0.2:
        keys.append(key(path_pts[-1]))
    return keys
