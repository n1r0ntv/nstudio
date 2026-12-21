"""NStudio auto-update (v1.0).

On every launch START-NSTUDIO.bat -> startup_tools.py calls check_and_update().
It reads dist/version.json from the GitHub repo named in update.json. When that
version is newer than the local one, it downloads the repo ZIP over HTTPS,
checks it, backs up every file it will replace, copies the new app files in and
asks the launcher to restart.

User data is never touched: projects live in the browser (IndexedDB), and the
local folders below are skipped even if a ZIP ever contained them. Files that
exist only locally are never deleted.

Skipped automatically when the folder is a git checkout (the developer's copy),
when update.json has no repo, when NSTUDIO_NO_UPDATE=1, or when offline.
"""
import json
import os
import shutil
import tempfile
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / 'update.json'
LOCAL_VERSION = ROOT / 'dist' / 'version.json'
BACKUPS = ROOT / '.nstudio-update-backup'
MAX_ZIP = 400 * 1024 * 1024
# Never written by an update, whatever the ZIP holds.
PROTECTED = ('.nstudio-', '.git', 'development/', 'rea/', '_backup', 'update.json',
             'nstudio_test_server.log', '__pycache__')
UA = {'User-Agent': 'NStudio-Updater/1.0'}


def parse_version(text):
    parts = []
    for piece in str(text).strip().lstrip('vV').split('.')[:4]:
        digits = ''.join(ch for ch in piece if ch.isdigit())
        parts.append(int(digits) if digits else 0)
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts)


def local_version():
    try:
        return json.loads(LOCAL_VERSION.read_text(encoding='utf-8')).get('version', '0')
    except (OSError, ValueError):
        return '0'


def load_config():
    try:
        data = json.loads(CONFIG.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    repo = str(data.get('repo', '')).strip()
    branch = str(data.get('branch', 'main')).strip() or 'main'
    if repo.count('/') != 1 or any(c in repo + branch for c in ' ?#\\'):
        return None
    return repo, branch


def fetch(url, limit, timeout=10):
    with urlopen(Request(url, headers=UA), timeout=timeout) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise RuntimeError('Update download is larger than allowed.')
    return data


def protected(rel):
    rel = rel.replace('\\', '/')
    return any(rel == p or rel.startswith(p) for p in PROTECTED) or '/__pycache__/' in rel


def check_and_update(log=print):
    """Return True when new files were installed (the caller should restart)."""
    if os.environ.get('NSTUDIO_NO_UPDATE') == '1':
        return False
    if (ROOT / '.git').exists():
        log('  App updates: developer copy (git folder), automatic update skipped.')
        return False
    config = load_config()
    if not config:
        return False
    repo, branch = config
    current = local_version()
    raw = f'https://raw.githubusercontent.com/{repo}/{branch}/dist/version.json'
    try:
        remote = json.loads(fetch(raw, 64 * 1024).decode('utf-8'))
    except Exception as exc:
        log(f'  App updates: could not check ({type(exc).__name__}); keeping v{current}.')
        return False
    latest = str(remote.get('version', '0'))
    if parse_version(latest) <= parse_version(current):
        log(f'  App updates: v{current} is the latest version.')
        return False
    log(f'  App update found: v{current} -> v{latest}. Downloading...')
    with tempfile.TemporaryDirectory(prefix='.nstudio-update-', dir=ROOT) as tmp:
        archive = Path(tmp) / 'update.zip'
        archive.write_bytes(fetch(f'https://codeload.github.com/{repo}/zip/refs/heads/{branch}', MAX_ZIP, timeout=120))
        files = {}
        with zipfile.ZipFile(archive) as z:
            for info in z.infolist():
                if info.is_dir():
                    continue
                name = info.filename.replace('\\', '/')
                rel = name.split('/', 1)[1] if '/' in name else ''
                parts = Path(rel).parts
                if not rel or rel.startswith('/') or '..' in parts or ':' in rel:
                    continue
                if protected(rel):
                    continue
                files[rel] = info
            for required in ('dist/index.html', 'dist/version.json', 'START-NSTUDIO.bat', 'startup_tools.py', 'local_server.py'):
                if required not in files:
                    raise RuntimeError('Update package is incomplete; nothing was changed.')
            downloaded = json.loads(z.read(files['dist/version.json']).decode('utf-8')).get('version')
            if parse_version(downloaded) != parse_version(latest):
                raise RuntimeError('Update package version did not match; nothing was changed.')
            stage = Path(tmp) / 'stage'
            for rel, info in files.items():
                target = stage / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                with z.open(info) as src, target.open('wb') as dst:
                    shutil.copyfileobj(src, dst)
        backup = BACKUPS / f'v{current}'
        replaced = 0
        for rel in files:
            dest = ROOT / rel
            if dest.is_file():
                saved = backup / rel
                saved.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(dest, saved)
        for rel in files:
            dest = ROOT / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            os.replace(stage / rel, dest)
            replaced += 1
    log(f'  Installed v{latest} ({replaced} files). Previous files saved in {backup.relative_to(ROOT)}.')
    notes = remote.get('notes')
    if notes:
        log('  What\'s new: ' + str(notes)[:400])
    return True
