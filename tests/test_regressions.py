"""Regression tests for the upload, long-audio, tracking-offset and non-MP4 import fixes."""
import io, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch, Mock
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / '.nstudio-tools'))
import longform as lf
try:
    import numpy as np
except ImportError:
    np = None

MP4 = b'\x00\x00\x00\x18ftypisom\x00\x00\x00\x00'


class ImportStream(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-')
        self.patches = [patch.object(lf, 'WORK', Path(self.tmp.name)), patch.object(lf, 'save_history'),
                        patch.object(lf, 'probe', return_value={'duration': 5, 'dimensions': None, 'bytes': 1})]
        for p in self.patches: p.start()
        with lf.JOBS_LOCK: lf.JOBS.clear()

    def tearDown(self):
        for p in self.patches: p.stop()
        self.tmp.cleanup()

    def test_reads_in_bounded_chunks(self):
        class Src(io.BytesIO):
            sizes = []
            def read(self, n=-1):
                self.sizes.append(n); return super().read(n)
        data = MP4 + b'x' * (3 * 1024 * 1024)
        src = Src(data)
        info = lf.import_stream(src, len(data), 'a.mp4')
        self.assertTrue(max(src.sizes) <= 1024 * 1024)
        self.assertEqual(Path(info['path']).read_bytes(), data)

    def test_incomplete_upload_is_rejected_and_cleaned(self):
        with self.assertRaises(lf.LongformError): lf.import_stream(io.BytesIO(MP4), len(MP4) + 50, 'a.mp4')
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_non_mp4_is_converted(self):
        def fake_run(cmd, **kw):
            Path(cmd[-1]).write_bytes(MP4); return Mock(returncode=0)
        with patch.object(lf, '_ffmpeg', return_value='ffmpeg'), patch.object(lf.subprocess, 'run', side_effect=fake_run) as run:
            info = lf.import_stream(io.BytesIO(b'webm-bytes'), 10, 'clip.webm')
        self.assertIn('-c', run.call_args.args[0]); self.assertTrue(info['path'].endswith('.mp4'))
        self.assertEqual(Path(info['path']).read_bytes(), MP4)
        self.assertEqual([p.suffix for p in Path(self.tmp.name).iterdir()], ['.mp4'])

    def test_failed_conversion_leaves_nothing(self):
        with patch.object(lf, '_ffmpeg', return_value='ffmpeg'), patch.object(lf.subprocess, 'run', return_value=Mock(returncode=1)):
            with self.assertRaises(lf.LongformError): lf.import_stream(io.BytesIO(b'junk'), 4, 'clip.mkv')
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])


class LongAudio(unittest.TestCase):
    @unittest.skipIf(np is None, 'numpy not installed')
    def test_long_recording_processed_in_bounded_blocks(self):
        total = 4*3600+10
        with patch.object(lf, 'media_duration', return_value=total), \
             patch.object(lf, '_LAST_SPEECH',{}), \
             patch.object(lf, 'transcribe', return_value={'words':[]}), \
             patch.object(lf, 'audio_profile',side_effect=lambda path,start,length:
                          (Mock(size=length*16000),np.zeros(int(length*10)))) as decode:
            with self.assertRaisesRegex(lf.LongformError,'No reliable speech'):
                lf.analyse(Path(__file__),lf._settings({}),'job')
            self.assertEqual(sum(call.kwargs['length'] for call in decode.call_args_list),total)
            self.assertTrue(all(call.kwargs['length']<=lf.SPEECH_BLOCK_SECONDS for call in decode.call_args_list))

    @unittest.skipIf(np is None, 'numpy not installed')
    def test_decode_is_capped(self):
        with patch.object(lf, '_ffmpeg', return_value='ffmpeg'), \
             patch.object(lf.subprocess, 'run', return_value=Mock(returncode=0, stdout=np.zeros(16000, '<f4').tobytes())) as run:
            lf.audio_profile('x.mp4',length=lf.SPEECH_BLOCK_SECONDS)
        cmd = run.call_args.args[0]
        self.assertEqual(cmd[cmd.index('-t') + 1], str(lf.SPEECH_BLOCK_SECONDS))


@unittest.skipIf(np is None, 'numpy not installed')
class TrackingOffset(unittest.TestCase):
    def test_person_box_maps_back_to_frame_centre(self):
        try:
            import vision
        except ImportError:
            self.skipTest('OpenCV not installed')
        out = np.zeros((1, 84, 8400), dtype=np.float32)
        out[0, :4, 0] = (320, 320, 100, 100)   # centre of the 640x640 letterbox canvas
        out[0, 4, 0] = 0.9                     # class 0 (person)
        net = Mock(); net.forward.return_value = out
        tracker = vision.FaceTracker.__new__(vision.FaceTracker)
        tracker.cv2 = vision._cv2(); tracker.person = net
        cx, cy, *_ = tracker._person(np.zeros((180, 320, 3), np.uint8))   # 16:9 frame
        self.assertAlmostEqual(cx, 160, delta=1); self.assertAlmostEqual(cy, 90, delta=1)


if __name__ == '__main__':
    unittest.main()
