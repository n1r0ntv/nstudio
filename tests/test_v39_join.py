import io, shutil, tempfile, time, unittest
from pathlib import Path
from unittest import mock

import joiner, longform

ROOT = Path(__file__).resolve().parent.parent
MEDIA = ROOT / 'development' / 'media'


def ffmpeg_or_skip():
    try:
        return longform._ffmpeg()
    except Exception:
        raise unittest.SkipTest('FFmpeg not available')


class JoinCommandTests(unittest.TestCase):
    def test_command_scales_to_first_part_and_fills_silence(self):
        infos = [{'width': 1081, 'height': 1920, 'fps': 29.97, 'duration': 4.0, 'audio': True},
                 {'width': 1280, 'height': 720, 'fps': 60.0, 'duration': 2.5, 'audio': False}]
        cmd = joiner.build_command('ffmpeg', ['a.mp4', 'b.mp4'], infos, 'out.mp4')
        graph = cmd[cmd.index('-filter_complex') + 1]
        self.assertIn('scale=1080:1920', graph)
        self.assertIn('fps=29.97', graph)
        self.assertIn('anullsrc=r=48000:cl=stereo,atrim=duration=2.500', graph)
        self.assertIn('[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]', graph)

    def test_start_needs_two_known_parts(self):
        with self.assertRaises(joiner.JoinError):
            joiner.start(['0' * 32])
        with self.assertRaises(joiner.JoinError):
            joiner.start(['0' * 32, 'f' * 32])
        with self.assertRaises(joiner.JoinError):
            joiner.start(['../x', 'f' * 32])


class JoinRealMediaTests(unittest.TestCase):
    def setUp(self):
        self.ffmpeg = ffmpeg_or_skip()
        self.a, self.b = MEDIA / 'stream12.mp4', MEDIA / 'screencast9.mp4'
        if not (self.a.is_file() and self.b.is_file()):
            self.skipTest('test media missing')
        self.tmp = Path(tempfile.mkdtemp())
        self.patch = mock.patch.object(longform, 'WORK', self.tmp)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_join_two_different_videos(self):
        ids = []
        for p in (self.a, self.b):
            data = p.read_bytes()
            ids.append(joiner.save_part(io.BytesIO(data), len(data), p.name))
        job = joiner.start(ids)
        for _ in range(600):
            s = joiner.status(job)
            if s['state'] != 'running':
                break
            time.sleep(0.2)
        self.assertEqual(s['state'], 'done', s.get('message'))
        out = joiner.output_path(job)
        info = joiner.describe(out, self.ffmpeg)
        da, db = joiner.describe(self.a, self.ffmpeg), joiner.describe(self.b, self.ffmpeg)
        self.assertEqual((info['width'], info['height']), (da['width'] // 2 * 2, da['height'] // 2 * 2))
        self.assertAlmostEqual(info['duration'], da['duration'] + db['duration'], delta=0.5)
        self.assertTrue(info['audio'])
        # the uploaded parts are removed once joined
        self.assertEqual([p.name for p in (self.tmp / 'join').iterdir()], [out.name])


if __name__ == '__main__':
    unittest.main()
