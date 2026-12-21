"""Windows user-scoped DPAPI storage outside the install directory."""
import ctypes
from ctypes import wintypes
import os
import json
from pathlib import Path
import tempfile


def credential_path():
    if os.name != 'nt' or not os.environ.get('LOCALAPPDATA'):
        raise RuntimeError('Encrypted key storage requires a Windows user profile.')
    return Path(os.environ['LOCALAPPDATA']) / 'NStudio' / 'buffer-key.dpapi'


class Blob(ctypes.Structure):
    _fields_ = [('cbData', wintypes.DWORD), ('pbData', ctypes.POINTER(ctypes.c_ubyte))]


def _crypt(data, decrypt=False):
    if os.name != 'nt':
        raise RuntimeError('Windows DPAPI is unavailable on this system.')
    crypt = ctypes.WinDLL('crypt32', use_last_error=True)
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    fn = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    second = ctypes.POINTER(wintypes.LPWSTR) if decrypt else wintypes.LPCWSTR
    fn.argtypes = [ctypes.POINTER(Blob), second, ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    fn.restype = wintypes.BOOL
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    kernel.LocalFree.restype = ctypes.c_void_p
    buf = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    src = Blob(len(data), buf)
    dst = Blob()
    try:
        # UI forbidden; no machine-wide flag: only the current Windows user.
        if not fn(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(dst)):
            raise RuntimeError('Windows could not decrypt the saved key.' if decrypt else 'Windows could not encrypt the key.')
        return ctypes.string_at(dst.pbData, dst.cbData)
    finally:
        if dst.pbData:
            ctypes.memset(dst.pbData, 0, dst.cbData)
            kernel.LocalFree(dst.pbData)
        ctypes.memset(buf, 0, len(data))


def exists():
    try:
        return credential_path().is_file()
    except RuntimeError:
        return False


def save(key, expires_on=None):
    path = credential_path()
    encrypted = _crypt(json.dumps({'key': key, 'expires_on': expires_on}, separators=(',', ':')).encode('utf-8'))
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix='buffer-', delete=False) as f:
            tmp = Path(f.name)
            f.write(encrypted)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


def load_record():
    path = credential_path()
    with path.open('rb') as f:
        encrypted = f.read(65537)
    if not 0 < len(encrypted) <= 65536:
        raise RuntimeError('Saved key file is invalid.')
    raw = _crypt(encrypted, decrypt=True).decode('utf-8')
    if raw.startswith('{'):
        record = json.loads(raw)
        if not isinstance(record.get('key'), str):
            raise RuntimeError('Saved key file is invalid.')
        return record
    # Legacy encrypted key from the previous NStudio release.
    return {'key': raw, 'expires_on': '2027-12-15'}

def load():
    return load_record()['key']


def remove():
    try:
        credential_path().unlink(missing_ok=True)
    except RuntimeError:
        if os.name == 'nt':
            raise
