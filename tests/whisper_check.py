"""Smoke test: faster-whisper on this Python, FFmpeg-decoded audio, word timestamps."""
import sys, subprocess, tempfile, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '.nstudio-tools'))
import numpy as np

# 1. Decode a real speech sample to 16 kHz mono with FFmpeg (no `av` needed).
import urllib.request
url = 'https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac'
data = urllib.request.urlopen(url, timeout=60).read()
src = Path(tempfile.mkdtemp(prefix='nstudio-whisper-')) / 'jfk.flac'
src.write_bytes(data)
ff = subprocess.run(['where', 'ffmpeg'], capture_output=True, text=True).stdout.strip().splitlines()[0]
raw = subprocess.run([ff, '-nostdin', '-hide_banner', '-loglevel', 'error', '-i', str(src), '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], capture_output=True).stdout
samples = np.frombuffer(raw, dtype='<f4')
print('decoded', samples.size, 'samples =', round(samples.size / 16000, 2), 's')

# 2. Transcribe with word timestamps.
from faster_whisper import WhisperModel
t0 = time.time()
model = WhisperModel('tiny', device='cpu', compute_type='int8', download_root=str(Path(__file__).resolve().parents[1] / '.nstudio-models'))
print('model loaded in', round(time.time() - t0, 1), 's')
t0 = time.time()
segments, info = model.transcribe(samples, word_timestamps=True, vad_filter=False)
words = []
for seg in segments:
    for w in seg.words:
        words.append({'start': round(w.start, 3), 'end': round(w.end, 3), 'text': w.word, 'p': round(w.probability, 3)})
print('transcribed in', round(time.time() - t0, 1), 's; language', info.language, 'prob', round(info.language_probability, 3))
print('words', len(words))
for w in words:
    print(' ', w)
assert any('country' in w['text'].lower() for w in words), 'expected the word country'
assert all(0 <= w['start'] < w['end'] <= samples.size / 16000 + 0.1 for w in words), 'timestamps out of range'
print('OK')
