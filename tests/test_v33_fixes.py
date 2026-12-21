"""Regression tests for the v33 bug-review fixes (history isolation, background
conversion of uploads, stale upload cleanup, exclusive port bind, install lock)."""
import io, json, socket, sys, tempfile, threading, time, unittest
from pathlib import Path
from unittest.mock import patch, Mock
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / '.nstudio-tools'))
import longform as lf
import local_server as ls

MP4 = b'\x00\x00\x00\x18ftypisom\x00\x00\x00\x00'


class Isolated(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-')
        self.work = Path(self.tmp.name)
        self.p = patch.object(lf, 'WORK', self.work); self.p.start()
        with lf.JOBS_LOCK: lf.JOBS.clear()

    def tearDown(self):
        self.p.stop(); self.tmp.cleanup()
        with lf.JOBS_LOCK: lf.JOBS.clear()


class HistoryFollowsWork(Isolated):
    def test_patching_work_alone_keeps_the_real_history_untouched(self):
        real = ROOT / '.nstudio-longform' / 'history.json'
        before = real.read_bytes() if real.is_file() else None
        src = self.work / ('a' * 32 + '.mp4'); src.write_bytes(MP4)
        lf._new_job('a' * 32, {'kind': 'import', 'state': 'done', 'started': 1, 'result': {'path': str(src), 'title': 'T'}})
        self.assertTrue(lf.save_history())
        self.assertEqual(json.loads((self.work / 'history.json').read_text(encoding='utf-8'))['sources'][0]['title'], 'T')
        self.assertEqual(real.read_bytes() if real.is_file() else None, before)

    def test_stale_uploads_are_removed_at_startup(self):
        stale = self.work / ('b' * 32 + '.upload.mkv'); stale.write_bytes(b'x')
        keep = self.work / 'notes.upload.txt'; keep.write_bytes(b'x')
        lf.load_history()
        self.assertFalse(stale.exists()); self.assertTrue(keep.exists())


class BackgroundConversion(Isolated):
    def test_non_mp4_returns_a_running_job_then_finishes(self):
        gate = threading.Event()
        def fake_run(cmd, **kw):
            gate.wait(5); Path(cmd[-1]).write_bytes(MP4); return Mock(returncode=0)
        with patch.object(lf, '_ffmpeg', return_value='ffmpeg'), patch.object(lf.subprocess, 'run', side_effect=fake_run), \
             patch.object(lf, 'probe', return_value={'duration': 5, 'dimensions': None, 'bytes': 1}), patch.object(lf, 'save_history') as saved:
            job = lf.import_stream(io.BytesIO(b'webm-bytes'), 10, 'clip.webm', background=True)
            self.assertEqual(job['state'], 'running'); self.assertNotIn('path', job)
            self.assertEqual(lf.job_status(job['id'])['state'], 'running')
            gate.set()
            for _ in range(100):
                if lf.job_status(job['id'])['state'] != 'running': break
                time.sleep(.05)
            status = lf.job_status(job['id'])
            self.assertEqual(status['state'], 'done'); self.assertEqual(status['result']['title'], 'clip')
            self.assertNotIn('path', status['result']); saved.assert_called()
        self.assertEqual([p.suffix for p in self.work.iterdir()], ['.mp4'])

    def test_failed_background_conversion_reports_and_cleans(self):
        with patch.object(lf, '_ffmpeg', return_value='ffmpeg'), patch.object(lf.subprocess, 'run', return_value=Mock(returncode=1)):
            job = lf.import_stream(io.BytesIO(b'junk'), 4, 'clip.mkv', background=True)
            for _ in range(100):
                if lf.job_status(job['id'])['state'] != 'running': break
                time.sleep(.05)
        self.assertEqual(lf.job_status(job['id'])['state'], 'error')
        self.assertEqual(list(self.work.iterdir()), [])

    def test_mp4_upload_still_finishes_in_the_request(self):
        with patch.object(lf, 'probe', return_value={'duration': 5, 'dimensions': None, 'bytes': 1}), patch.object(lf, 'save_history'):
            info = lf.import_stream(io.BytesIO(MP4), len(MP4), 'a.mp4', background=True)
        self.assertTrue(info['path'].endswith('.mp4')); self.assertNotIn('state', info)


class Server(unittest.TestCase):
    def test_install_has_its_own_lock(self):
        self.assertIsNot(ls.INSTALL_LOCK, ls.LOCK)

    def test_exclusive_bind_on_windows_only(self):
        self.assertEqual(ls.LoopbackServer.allow_reuse_address, not hasattr(socket, 'SO_EXCLUSIVEADDRUSE'))

    def test_second_server_cannot_share_a_port(self):
        first = ls.LoopbackServer(('127.0.0.1', 0), ls.Handler)
        try:
            with self.assertRaises(OSError):
                ls.LoopbackServer(('127.0.0.1', first.server_port), ls.Handler)
        finally:
            first.server_close()

    def test_nstudio_running_is_false_on_a_free_port(self):
        s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
        self.assertFalse(ls.nstudio_running(port))


if __name__ == '__main__':
    unittest.main()
