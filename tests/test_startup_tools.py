import json, hashlib, zipfile, io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock
import startup_tools as s


class StartupTests(unittest.TestCase):
    def test_shared_install_preserves_optional_packages_and_replaces_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            old, stage = Path(tmp)/'old', Path(tmp)/'stage'
            for directory, names in [(old, ['cv2','yt_dlp','yt_dlp-1.dist-info','bin']),
                                     (stage, ['yt_dlp','yt_dlp-2.dist-info','bin'])]:
                for name in names:
                    (directory/name).mkdir(parents=True)
            (old/'bin'/'optional.exe').touch()
            (old/'yt_dlp'/'obsolete.py').touch()
            s.preserve_extra_packages(old, stage)
            self.assertTrue((stage/'cv2').is_dir())
            self.assertTrue((stage/'bin'/'optional.exe').exists())
            self.assertFalse((stage/'yt_dlp'/'obsolete.py').exists())
            self.assertFalse((stage/'yt_dlp-1.dist-info').exists())
            self.assertTrue((stage/'yt_dlp-2.dist-info').exists())

    def test_check_only_does_not_start_updates(self):
        with patch.object(s,'version',return_value='1'), patch.object(s,'python_tools_version',return_value='2'), \
             patch.object(s,'ai_tools_report',return_value=False), patch.object(s,'update_deno') as deno, \
             patch.object(s,'ensure_python_tools') as pip, patch.object(s,'check_native') as native:
            self.assertEqual(s.main(check_only=True), 0)
            deno.assert_not_called()
            pip.assert_not_called()
            native.assert_not_called()

    def test_tool_updates_once_a_day(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'BIN',Path(tmp)), patch.object(s,'TOOL_CHECK',Path(tmp)/'last'):
            self.assertFalse(s.tools_checked_today())
            s.mark_tools_checked()
            self.assertTrue(s.tools_checked_today())
            old=s.time.time()-90000; s.os.utime(s.TOOL_CHECK,(old,old))
            self.assertFalse(s.tools_checked_today())

    def test_up_to_date_does_not_reinstall(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'ROOT',Path(tmp)), patch.object(s,'python_tools_version',return_value='2026.12.1'):
            def resolve(args, **kw):
                self.assertIn('--dry-run',args)
                Path(args[args.index('--report')+1]).write_text(json.dumps({'install':[]}))
                return Mock(returncode=0)
            with patch.object(s,'run',side_effect=resolve) as run:
                self.assertEqual(s.ensure_python_tools(update=True),'2026.12.1')
                self.assertEqual(run.call_count,1)

    def test_failed_install_preserves_old_tools(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); old=root/'.nstudio-tools';old.mkdir();(old/'keep').write_text('previous')
            with patch.object(s,'ROOT',root),patch.object(s,'IMPORT_DIR',old),patch.object(s,'python_tools_version',return_value=None),patch.object(s,'existing_ytdlp_executable',return_value=None),patch.object(s,'run',return_value=Mock(returncode=1)):
                with self.assertRaises(RuntimeError): s.ensure_python_tools()
            self.assertEqual((old/'keep').read_text(),'previous')

    def test_install_success_replaces_only_verified_stage(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); old=root/'.nstudio-tools';old.mkdir();(old/'keep').write_text('previous')
            def installer(args, **kw):
                target=Path(args[args.index('--target')+1]);target.mkdir();(target/'new').write_text('installed');return Mock(returncode=0)
            with patch.object(s,'ROOT',root),patch.object(s,'IMPORT_DIR',old),patch.object(s,'python_tools_version',side_effect=[None,'2026.12.2']),patch.object(s,'existing_ytdlp_executable',return_value=None),patch.object(s,'run',side_effect=installer):
                self.assertEqual(s.ensure_python_tools(),'2026.12.2')
            self.assertEqual((old/'new').read_text(),'installed');self.assertFalse((old/'keep').exists())

    def test_failed_update_check_not_reported_current(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(s,'ROOT',Path(tmp)),patch.object(s,'python_tools_version',return_value='2026.12.1'),patch.object(s,'run',return_value=Mock(returncode=1,stderr='offline',stdout='')):
            with self.assertRaisesRegex(RuntimeError,'update check failed'):s.ensure_python_tools(update=True)

    def test_existing_native_tools_without_winget_not_claimed_current(self):
        with patch.object(s,'refresh_windows_path'),patch.object(s,'version',return_value='tool 1.0'),patch.object(s.shutil,'which',return_value=None):
            self.assertTrue(s.check_native('Gyan.FFmpeg',[('ffmpeg',('-version',)),('ffprobe',('-version',))]))

    def test_startup_existing_python_tools_skip_network(self):
        with patch.object(s,'python_tools_version',return_value='2026.12.1'),patch.object(s,'run') as run:
            self.assertEqual(s.ensure_python_tools(),'2026.12.1')
            run.assert_not_called()

    def test_startup_existing_native_tools_skip_network(self):
        with patch.object(s,'refresh_windows_path'),patch.object(s,'version',return_value='tool 1.0'),patch.object(s,'fetch_file') as fetch:
            self.assertTrue(s.check_native('DenoLand.Deno',[('deno',('--version',))]))
            fetch.assert_not_called()

    def test_missing_native_installs_only_missing_into_project(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); bin=root/'.nstudio-bin'
            zbuf=io.BytesIO()
            with zipfile.ZipFile(zbuf,'w') as z:
                z.writestr('ffmpeg/bin/ffmpeg.exe',b'not executed')
                z.writestr('ffmpeg/bin/ffprobe.exe',b'probe fixture')
            data=zbuf.getvalue()
            def fetch(url,path,limit):
                value=hashlib.sha256(data).hexdigest().encode() if url.endswith('.sha256') else data
                path.write_bytes(value)
                return hashlib.sha256(value).hexdigest()
            def installed(name,args):
                return 'installed' if name=='ffmpeg' or (bin/(name+'.exe')).exists() else None
            with patch.object(s,'ROOT',root),patch.object(s,'BIN',bin),patch.object(s,'is_windows',return_value=True),patch.object(s,'refresh_windows_path'),patch.object(s,'version',side_effect=installed),patch.object(s,'fetch_file',side_effect=fetch),patch.object(s,'run',return_value=Mock(returncode=0)):
                self.assertTrue(s.check_native('Gyan.FFmpeg',[('ffmpeg',('-version',)),('ffprobe',('-version',))]))
                self.assertEqual((bin/'ffprobe.exe').read_bytes(),b'probe fixture')
                self.assertFalse((bin/'ffmpeg.exe').exists())

    def test_reuse_standalone_ytdlp(self):
        with patch.dict(s.os.environ,{},clear=True),patch.object(s,'python_tools_version',return_value=None),patch.object(s,'existing_ytdlp_executable',return_value='local-yt-dlp.exe'),patch.object(s,'version',return_value='2026.12.1'),patch.object(s,'run') as run:
            self.assertEqual(s.ensure_python_tools(),'2026.12.1')
            self.assertEqual(s.os.environ['NSTUDIO_YTDLP_EXE'],'local-yt-dlp.exe')
            run.assert_not_called()

    def test_one_launcher(self):
        root=Path(s.__file__).parent
        self.assertEqual([p.name for p in root.iterdir() if p.suffix.lower() in ('.bat','.cmd')],['START-NSTUDIO.bat'])
        launcher=(root/'START-NSTUDIO.bat').read_text()
        self.assertIn('startup_tools.py',launcher);self.assertNotIn('winget install',launcher);self.assertIn('.nstudio-python',launcher)

    def test_ai_tools_check_is_report_only(self):
        # The AI Clips packages are only reported at startup, never installed there.
        with patch.object(s,'run',return_value=Mock(returncode=0,stdout='ok')) as run:
            self.assertTrue(s.ai_tools_report())
        self.assertEqual(run.call_count,1);self.assertNotIn('install',run.call_args[0][0])
        with patch.object(s,'run',return_value=Mock(returncode=1,stdout='',stderr='ModuleNotFoundError')):
            self.assertFalse(s.ai_tools_report())
