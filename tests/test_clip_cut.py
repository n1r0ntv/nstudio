"""cut_clip: a clip from a long video is cut on this PC and starts exactly at the reported offset."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import longform


def ffmpeg():
    try:
        return longform._ffmpeg()
    except Exception:
        return None


@unittest.skipUnless(ffmpeg() and longform._ffprobe(), 'FFmpeg/ffprobe not installed')
class ClipCutTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp())
        cls.src = cls.tmp / 'long.mp4'
        # 90 s moving test picture, a keyframe every 4 s (like a stream recording) and a tone.
        subprocess.run([ffmpeg(), '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30', '-f', 'lavfi', '-i', 'sine=f=440',
                        '-t', '90', '-c:v', 'libx264', '-g', '120', '-keyint_min', '120', '-sc_threshold', '0', '-pix_fmt', 'yuv420p',
                        '-c:a', 'aac', str(cls.src)], check=True)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def setUp(self):
        self.work = Path(tempfile.mkdtemp())
        self.patch = mock.patch.object(longform, 'WORK', self.work)
        self.patch.start()
        longform._new_job('a' * 32, {'kind': 'import', 'state': 'done', 'result': {'path': str(self.src)}})

    def tearDown(self):
        self.patch.stop()
        shutil.rmtree(self.work, ignore_errors=True)

    def frame(self, path, t):
        return subprocess.run([ffmpeg(), '-v', 'error', '-ss', f'{t:.3f}', '-i', str(path), '-frames:v', '1', '-vf', 'scale=32:18',
                               '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True).stdout

    def test_cut_is_short_and_frame_exact(self):
        path, offset = longform.cut_clip('a' * 32, 50.5, 62.0)
        self.assertNotEqual(path, self.src)
        self.assertLessEqual(offset, 50.5 - longform.CLIP_PAD + 0.01)
        self.assertGreater(offset, 40)
        length = longform.media_duration(path)
        self.assertGreaterEqual(offset + length, 62.0)
        self.assertLess(length, 25)
        # Within one frame (B-frame reordering in this synthetic file can shift ffmpeg's own seek by a frame).
        for t in (50.5, 55.2, 61.5):
            a = self.frame(self.src, t)
            best = min(sum(abs(x - y) for x, y in zip(a, self.frame(path, t - offset + d))) / len(a) for d in (-1 / 30, 0, 1 / 30))
            self.assertLess(best, 0.5, t)

    def test_whole_video_and_bad_ranges(self):
        self.assertEqual(longform.cut_clip('a' * 32, 1, 89), (self.src, 0.0))
        for start, end in ((10, 5), (-1, 5)):
            with self.assertRaises(longform.LongformError):
                longform.cut_clip('a' * 32, start, end)


if __name__ == '__main__':
    unittest.main()
