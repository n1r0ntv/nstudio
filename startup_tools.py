"""One-click startup: check media dependencies, then open the local editor.
No system-wide pip or native tool installs; existing working dependencies are reused.
"""
import json
import hashlib
import re
import zipfile
from urllib.request import urlopen, Request
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parent
IMPORT_DIR = ROOT / '.nstudio-tools'
PACKAGES = ['yt-dlp[default,curl-cffi]']


def run(args, timeout=30, env=None, capture=True):
    return subprocess.run(args, env=env, timeout=timeout, text=True,
                          encoding='utf-8', errors='replace', capture_output=capture)


def tool_env(directory=IMPORT_DIR):
    env = os.environ.copy()
    env['PYTHONPATH'] = str(directory) + (os.pathsep + env['PYTHONPATH'] if env.get('PYTHONPATH') else '')
    return env


BIN = ROOT / '.nstudio-bin'


def refresh_windows_path():
    # Process-local only: do not edit the registry or global PATH.
    paths = [str(BIN), str(ROOT), *os.environ.get('PATH', '').split(os.pathsep)]
    os.environ['PATH'] = os.pathsep.join(dict.fromkeys(p for p in paths if p))


def tool_path(name):
    # ffmpeg/ffprobe: a real .exe, never another app's .cmd launcher shim.
    if name in ('ffmpeg', 'ffprobe'):
        try:
            import integrations
            return integrations.find_tool(name)
        except Exception:
            pass
    return shutil.which(name)


def version(name, args=('--version',)):
    path = tool_path(name)
    if not path:
        return None
    try:
        result = run([path, *args], timeout=15)
        if result.returncode == 0:
            return (result.stdout or result.stderr).splitlines()[0].strip()
    except (OSError, subprocess.TimeoutExpired, IndexError):
        pass
    return None


NATIVE_SOURCES = {
    'Gyan.FFmpeg': ('https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip', '.sha256'),
    'DenoLand.Deno': ('https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip', '.sha256sum'),
}


def fetch_file(url, path, limit):
    total = 0
    digest = hashlib.sha256()
    with urlopen(Request(url, headers={'User-Agent':'NStudio-Setup/1.0'}), timeout=30) as response, path.open('wb') as out:
        while True:
            data = response.read(1024*1024)
            if not data: break
            total += len(data)
            if total > limit: raise RuntimeError('Tool download exceeds size limit')
            out.write(data); digest.update(data)
    return digest.hexdigest()


def is_windows():
    return os.name == 'nt'


def check_native(package, commands):
    """Reuse a working installation; only download missing executables into this folder."""
    refresh_windows_path()
    before = [version(name, args) for name, args in commands]
    if all(before):
        for (name, _), value in zip(commands, before): print(f'  {name}: {value} (already installed; skipped)', flush=True)
        return True
    if not is_windows(): return False
    url, suffix = NATIVE_SOURCES[package]
    BIN.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.nstudio-native-', dir=ROOT) as tmp:
        stage = Path(tmp); archive = stage/'tool.zip'; checksum = stage/'checksum'
        print(f'  Installing missing {package} into {BIN}...', flush=True)
        fetch_file(url+suffix, checksum, 16384)
        raw_checksum=checksum.read_bytes()
        encoding='utf-16' if raw_checksum.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig'
        match = re.search(r'\b[0-9a-fA-F]{64}\b', raw_checksum.decode(encoding))
        if not match: raise RuntimeError('No published SHA-256 checksum')
        if fetch_file(url, archive, 300*1024**2).lower() != match.group(0).lower(): raise RuntimeError('Tool checksum mismatch')
        with zipfile.ZipFile(archive) as z:
            for (name, args), existing in zip(commands, before):
                if existing: continue
                exe=name+'.exe'; matches=[i for i in z.infolist() if Path(i.filename).name.lower()==exe and not i.is_dir()]
                if len(matches)!=1 or matches[0].file_size>200*1024**2: raise RuntimeError('Missing or oversized executable: '+exe)
                target=stage/exe
                with z.open(matches[0]) as src,target.open('wb') as dst: shutil.copyfileobj(src,dst)
                if run([str(target),*args],timeout=20).returncode: raise RuntimeError('Executable verification failed: '+exe)
                os.replace(target,BIN/exe)
    refresh_windows_path()
    after=[version(name,args) for name,args in commands]
    for (name,_),value in zip(commands,after): print(f'  {name}: {value or "NOT AVAILABLE"}',flush=True)
    return all(after)


def python_tools_version(directory=IMPORT_DIR):
    try:
        env = tool_env(directory)
        # Verify both runtime dependencies, not merely an installed metadata entry.
        code = 'import yt_dlp.version, curl_cffi; print(yt_dlp.version.__version__)'
        if directory != IMPORT_DIR:
            code = ('import yt_dlp.version, curl_cffi, pathlib; '
                    'root=pathlib.Path(__import__(\"sys\").argv[1]).resolve(); '
                    'assert pathlib.Path(yt_dlp.version.__file__).resolve().is_relative_to(root); '
                    'assert pathlib.Path(curl_cffi.__file__).resolve().is_relative_to(root); '
                    'print(yt_dlp.version.__version__)')
        result = run([sys.executable, '-c', code, str(directory)], timeout=20, env=env)
        if result.returncode == 0:
            return result.stdout.strip() or None
    except (OSError, subprocess.TimeoutExpired):
        pass
    return None


def existing_ytdlp_executable():
    refresh_windows_path()
    path=shutil.which('yt-dlp')
    if path and version('yt-dlp'):
        return str(Path(path).resolve())
    return None


def preserve_extra_packages(previous, stage):
    """Keep optional packages sharing the target without mixing old and new versions."""
    replaced = {p.name.split('-', 1)[0].lower() for p in stage.glob('*.dist-info')}
    for src in previous.iterdir():
        dst = stage / src.name
        if src.name.endswith('.dist-info') and src.name.split('-', 1)[0].lower() in replaced:
            continue
        if src.name in ('bin', 'Scripts') and dst.is_dir():
            for tool in src.iterdir():
                if tool.is_file() and not (dst / tool.name).exists():
                    shutil.copy2(tool, dst)
        elif src.is_dir() and not dst.exists() and src.name != '__pycache__':
            shutil.copytree(src, dst)
        elif src.is_file() and not dst.exists() and src.suffix:
            shutil.copy2(src, dst)


def ensure_python_tools(update=False, include_ffmpeg=False):
    """Resolve compatible updates first, then stage and verify the entire dependency set."""
    if sys.version_info < (3, 11):
        raise RuntimeError('Python 3.11+ is required for media setup.')
    packages = PACKAGES + (['imageio-ffmpeg'] if include_ffmpeg else [])
    current = python_tools_version()
    if not current and not update and not include_ffmpeg:
        exe=existing_ytdlp_executable()
        if exe:
            os.environ['NSTUDIO_YTDLP_EXE']=exe
            return version('yt-dlp')
    fallback_ready = not include_ffmpeg
    if include_ffmpeg:
        try:
            probe = run([sys.executable, '-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], env=tool_env(), timeout=20)
            fallback_ready = probe.returncode == 0 and Path(probe.stdout.strip()).is_file()
        except (OSError, subprocess.TimeoutExpired):
            pass
    if current and fallback_ready and not update:
        os.environ.pop('NSTUDIO_YTDLP_EXE',None)
        return current
    pip = [sys.executable, '-m', 'pip', '--isolated', 'install', '--index-url', 'https://pypi.org/simple',
           '--disable-pip-version-check', '--no-cache-dir', '--timeout', '10', '--retries', '1', '--no-input', '--only-binary=:all:']
    with tempfile.TemporaryDirectory(prefix='.nstudio-stage-', dir=ROOT) as tmp:
        stage = Path(tmp) / 'tools'
        if current and fallback_ready:
            report = Path(tmp) / 'report.json'
            result = run(pip + ['--upgrade', '--upgrade-strategy', 'eager', '--dry-run', '--report', str(report), *packages], timeout=100, env=tool_env())
            if result.returncode != 0:
                raise RuntimeError('Python dependency update check failed: ' + (result.stderr or result.stdout)[-500:])
            if not json.loads(report.read_text(encoding='utf-8')).get('install'):
                print(f'  yt-dlp {current}: latest compatible updates installed.', flush=True)
                return current
        print('  Installing/updating local Python media tools...', flush=True)
        install_env = tool_env(); install_env.update({'TMP':str(tmp),'TEMP':str(tmp),'TMPDIR':str(tmp)})
        result = run(pip + ['--ignore-installed', '--target', str(stage), *packages], timeout=240, capture=False, env=install_env)
        if result.returncode != 0:
            raise RuntimeError('Python dependency installation failed; existing tools retained.')
        if IMPORT_DIR.is_dir():
            preserve_extra_packages(IMPORT_DIR, stage)
        new = python_tools_version(stage)
        if not new:
            raise RuntimeError('New Python media tools failed verification; existing tools retained.')
        if (IMPORT_DIR/'faster_whisper').is_dir() and ai_tools_report(IMPORT_DIR) and not ai_tools_report(stage):
            raise RuntimeError('Update incompatible with installed AI Clips tools; existing tools retained.')
        if include_ffmpeg:
            result = run([sys.executable, '-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], env=tool_env(stage), timeout=20)
            if result.returncode != 0 or not Path(result.stdout.strip()).is_file():
                raise RuntimeError('FFmpeg fallback failed verification.')
        backup_dir = Path(tempfile.mkdtemp(prefix='.nstudio-backup-', dir=ROOT))
        backup = backup_dir / 'previous'
        try:
            if IMPORT_DIR.exists():
                IMPORT_DIR.rename(backup)
            try:
                stage.rename(IMPORT_DIR)
            except OSError:
                if backup.exists():
                    backup.rename(IMPORT_DIR)
                raise
        except OSError:
            if backup.exists():
                print(f'Previous tools retained at {backup}; restore them before retrying.', flush=True)
            else:
                shutil.rmtree(backup_dir, ignore_errors=True)
            raise
        else:
            shutil.rmtree(backup_dir, ignore_errors=True)
        os.environ.pop('NSTUDIO_YTDLP_EXE',None)
        print(f'  yt-dlp {new}: installed and verified.', flush=True)
        return new


def ai_tools_report(directory=IMPORT_DIR):
    """Report-only check for the optional local AI packages used by AI Clips.

    Never installs: the AI tools are installed only from the editor after the
    user's explicit consent (AI Studio > AI Clips > Install). This just tells the
    launcher whether they are importable, so a missing set is visible at startup.
    """
    code = ('import sys; sys.path.insert(0, sys.argv[1]); '
            'import importlib.util as _u, types as _t; "av" in sys.modules or _u.find_spec("av") or sys.modules.setdefault("av", _t.ModuleType("av")); '
            'import numpy, cv2, ctranslate2, faster_whisper; print("ok")')
    try:
        result = run([sys.executable, '-I', '-c', code, str(directory)], timeout=30)
        if result.returncode == 0 and 'ok' in (result.stdout or ''):
            return True
    except (OSError, subprocess.TimeoutExpired):
        pass
    return False


TOOL_CHECK = BIN / 'last-update-check'


def tools_checked_today():
    """Looking online for tool updates takes several seconds, so it happens once a day."""
    try:
        return 0 <= time.time() - TOOL_CHECK.stat().st_mtime < 86400
    except OSError:
        return False


def mark_tools_checked():
    try:
        BIN.mkdir(exist_ok=True)
        TOOL_CHECK.write_text('', encoding='utf-8')
    except OSError:
        pass


def update_deno():
    """Keep NStudio's own Deno copy (YouTube needs a JS runtime) on the latest release.
    A Deno installed elsewhere by the user is left alone."""
    exe = BIN / 'deno.exe'
    if not exe.is_file():
        return
    try:
        print('  Checking Deno for updates...', flush=True)
        result = run([str(exe), 'upgrade'], timeout=240, env={**os.environ, 'NO_COLOR': '1'})
        out = (result.stdout or '') + (result.stderr or '')
        line = next((l.strip() for l in reversed(out.splitlines()) if l.strip()), '')
        if result.returncode:
            print('  Deno update skipped: ' + line[-200:], flush=True)
        print('  deno: ' + (version('deno') or 'unknown'), flush=True)
    except (OSError, subprocess.TimeoutExpired) as exc:
        print(f'  Deno update skipped: {exc}', flush=True)


def main(check_only=False):
    print('NStudio v1.0 | MADE BY n1r0ntv | Automatic dependency setup', flush=True)
    print('Python:', sys.version.split()[0], flush=True)
    print('Checking installed tools only (offline).' if check_only else
          'Checking tools and updates...', flush=True)
    refresh_windows_path()
    complete = True
    # App update first: a new version restarts the launcher with its new files.
    try:
        import app_update
        if app_update.check_and_update(lambda m: print(m, flush=True)):
            print('  Restarting NStudio with the new version...', flush=True)
            if app_update.LAUNCHER_UPDATED and os.environ.get('CLIP_STUDIO_NO_BROWSER') == '1':
                print('NSTUDIO-RELAUNCH', flush=True)  # NStudio.exe was replaced: it restarts itself
                raise SystemExit(0)
            raise SystemExit(subprocess.call([sys.executable, str(ROOT / 'startup_tools.py')]))
    except SystemExit:
        raise
    except Exception as exc:
        print(f'  App update skipped: {exc}', flush=True)
    for package, commands in [('Gyan.FFmpeg', [('ffmpeg', ('-version',)), ('ffprobe', ('-version',))]),
                              ('DenoLand.Deno', [('deno', ('--version',))])]:
        try:
            if check_only:
                for name, args in commands:
                    found = version(name, args)
                    print(f'  {name}: {found or "not available"}')
                    complete = bool(found) and complete
            else:
                complete = check_native(package, commands) and complete
        except Exception as exc:
            print(f'  {package} check failed: {exc}', flush=True)
            complete = False
    fresh = not check_only and complete and tools_checked_today()
    if not check_only and not fresh:
        update_deno()
    try:
        if check_only:
            current = python_tools_version() or existing_ytdlp_executable()
            print('  yt-dlp:', current or 'not available')
            complete = bool(current) and complete
        else:
            if fresh:
                print('  yt-dlp '+str(ensure_python_tools())+': already checked today.', flush=True)
            else:
                print('  Checking yt-dlp for updates...', flush=True)
                print('  yt-dlp '+str(ensure_python_tools(update=True, include_ffmpeg=False))+': up to date and verified.', flush=True)
                mark_tools_checked()
    except Exception as exc:
        print('  Update failed:', exc, flush=True)
        current = python_tools_version() or existing_ytdlp_executable()
        print('  Existing yt-dlp:', current or 'not available', flush=True)
        complete = bool(current) and complete
    # Optional: reported only. AI Clips installs these itself after consent.
    print('  AI Clips tools (numpy, OpenCV, CTranslate2, faster-whisper): ' + ('installed' if ai_tools_report() else 'not installed (optional, install from AI Studio > AI Clips)'), flush=True)
    print('Required media tools available.' if complete else
          'Some required tools are unavailable. Run the launcher again to retry.', flush=True)
    if check_only:
        return 0 if complete else 1
    from local_server import main as serve
    serve()


if __name__ == '__main__':
    sys.exit(main('--check-only' in sys.argv))
