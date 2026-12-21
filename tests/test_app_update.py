"""Auto-update: newer version installs, user data is kept, bad packages change nothing."""
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import app_update as up


def make_zip(version, extra=None, drop=None):
    files = {
        'dist/index.html': '<html>new</html>',
        'dist/version.json': json.dumps({'version': version, 'notes': 'Better timeline'}),
        'START-NSTUDIO.bat': 'new bat',
        'startup_tools.py': 'new tools',
        'local_server.py': 'new server',
        '.nstudio-models/model.bin': 'must not be written',
        'update.json': '{"repo": "evil/repo"}',
        '../escape.txt': 'must not be written',
    }
    files.update(extra or {})
    for name in drop or ():
        files.pop(name, None)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for name, text in files.items():
            z.writestr('nstudio-main/' + name, text)
    return buf.getvalue()


class AppUpdateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        (root / 'dist').mkdir()
        (root / 'dist/index.html').write_text('<html>old</html>')
        (root / 'dist/version.json').write_text('{"version": "1.0.0"}')
        (root / 'dist/my-local-only.js').write_text('keep me')
        (root / 'local_server.py').write_text('old server')
        (root / '.nstudio-models').mkdir()
        (root / '.nstudio-models/model.bin').write_text('user model')
        (root / 'update.json').write_text('{"repo": "n1r0ntv/nstudio", "branch": "main"}')
        self.root = root
        self.patches = [mock.patch.multiple(up, ROOT=root, CONFIG=root / 'update.json',
                                            LOCAL_VERSION=root / 'dist/version.json',
                                            BACKUPS=root / '.nstudio-update-backup')]
        for p in self.patches:
            p.start()
        self.addCleanup(lambda: [p.stop() for p in self.patches])
        self.addCleanup(self.tmp.cleanup)

    def fake(self, remote_version, package):
        def fetch(url, limit, timeout=10):
            if url.startswith('https://raw.githubusercontent.com/n1r0ntv/nstudio/main/dist/version.json'):
                return json.dumps({'version': remote_version, 'notes': 'Better timeline'}).encode()
            if url == 'https://codeload.github.com/n1r0ntv/nstudio/zip/refs/heads/main':
                return package
            raise AssertionError('unexpected URL ' + url)
        return mock.patch.object(up, 'fetch', side_effect=fetch)

    def test_newer_version_installs_and_keeps_user_data(self):
        with self.fake('1.1.0', make_zip('1.1.0')):
            self.assertTrue(up.check_and_update(log=lambda m: None))
        r = self.root
        self.assertEqual((r / 'dist/index.html').read_text(), '<html>new</html>')
        self.assertEqual(up.local_version(), '1.1.0')
        self.assertEqual((r / 'local_server.py').read_text(), 'new server')
        self.assertEqual((r / 'dist/my-local-only.js').read_text(), 'keep me')
        self.assertEqual((r / '.nstudio-models/model.bin').read_text(), 'user model')
        self.assertIn('n1r0ntv/nstudio', (r / 'update.json').read_text())
        self.assertFalse((r.parent / 'escape.txt').exists())
        self.assertEqual((r / '.nstudio-update-backup/v1.0.0/dist/index.html').read_text(), '<html>old</html>')

    def test_same_or_older_version_does_nothing(self):
        for remote in ('1.0.0', '0.9'):
            with self.fake(remote, b'not used'):
                self.assertFalse(up.check_and_update(log=lambda m: None))
        self.assertEqual((self.root / 'dist/index.html').read_text(), '<html>old</html>')

    def test_incomplete_or_mismatched_package_changes_nothing(self):
        for package in (make_zip('1.1.0', drop=['local_server.py']), make_zip('1.2.0')):
            with self.fake('1.1.0', package), self.assertRaises(RuntimeError):
                up.check_and_update(log=lambda m: None)
        self.assertEqual((self.root / 'dist/index.html').read_text(), '<html>old</html>')
        self.assertEqual(up.local_version(), '1.0.0')

    def test_offline_and_developer_copy_are_skipped(self):
        with mock.patch.object(up, 'fetch', side_effect=OSError('offline')):
            self.assertFalse(up.check_and_update(log=lambda m: None))
        (self.root / '.git').mkdir()
        with mock.patch.object(up, 'fetch', side_effect=AssertionError('must not fetch')):
            self.assertFalse(up.check_and_update(log=lambda m: None))

    def test_launcher_and_window_files_are_replaced(self):
        r = self.root
        (r / 'NStudio.exe').write_bytes(b'old exe')
        (r / 'runtimes/win-x64/native').mkdir(parents=True)
        (r / 'runtimes/win-x64/native/WebView2Loader.dll').write_bytes(b'same dll')
        extra = {'packaging/bin/NStudio.exe': 'new exe',
                 'packaging/webview2/runtimes/win-x64/native/WebView2Loader.dll': 'same dll',
                 'packaging/webview2/Microsoft.Web.WebView2.Core.dll': 'core dll',
                 'packaging/webview2/LICENSE.txt': 'not copied to the root'}
        with self.fake('1.1.0', make_zip('1.1.0', extra)):
            self.assertTrue(up.check_and_update(log=lambda m: None))
        self.assertEqual((r / 'NStudio.exe').read_text(), 'new exe')
        self.assertEqual((r / 'NStudio.exe.old').read_text(), 'old exe')  # the launcher deletes it next start
        self.assertEqual((r / 'Microsoft.Web.WebView2.Core.dll').read_text(), 'core dll')
        self.assertFalse((r / 'runtimes/win-x64/native/WebView2Loader.dll.old').exists())  # unchanged: left alone
        self.assertFalse((r / 'LICENSE.txt').exists())
        self.assertTrue(up.LAUNCHER_UPDATED)

    def test_editor_only_update_does_not_restart_launcher(self):
        (self.root / 'NStudio.exe').write_bytes(b'exe')
        with self.fake('1.1.0', make_zip('1.1.0', {'packaging/bin/NStudio.exe': 'exe'})):
            self.assertTrue(up.check_and_update(log=lambda m: None))
        self.assertFalse(up.LAUNCHER_UPDATED)
        self.assertFalse((self.root / 'NStudio.exe.old').exists())

    def test_version_compare(self):
        self.assertGreater(up.parse_version('v1.10'), up.parse_version('1.9.9'))
        self.assertEqual(up.parse_version('1.0'), up.parse_version('1.0.0'))


if __name__ == '__main__':
    unittest.main()
