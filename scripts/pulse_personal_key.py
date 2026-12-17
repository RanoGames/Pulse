"""User-scoped, non-interactive Windows DPAPI storage for a personal GigaChat key."""
import ctypes
from ctypes import wintypes
from pathlib import Path
import sys

DEFAULT_PATH = Path(__file__).resolve().parents[1] / "tmp" / "freemium" / "gigachat.dpapi"
_UI_FORBIDDEN = 0x01


class KeyStorageError(RuntimeError):
    """A storage or DPAPI error with no sensitive details."""


class _Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_ubyte))]


def _windows_only() -> None:
    if sys.platform != "win32":
        raise KeyStorageError("Хранилище ключа доступно только в Windows.")


def _crypt(data: bytes, *, decrypt: bool) -> bytes:
    crypt32 = ctypes.WinDLL("crypt32.dll")
    free = ctypes.WinDLL("kernel32.dll").LocalFree
    free.argtypes = [ctypes.c_void_p]
    free.restype = ctypes.c_void_p
    action = crypt32.CryptUnprotectData if decrypt else crypt32.CryptProtectData
    description = ctypes.POINTER(wintypes.LPWSTR) if decrypt else wintypes.LPCWSTR
    action.argtypes = [
        ctypes.POINTER(_Blob), description, ctypes.POINTER(_Blob), ctypes.c_void_p,
        ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_Blob),
    ]
    action.restype = wintypes.BOOL
    source = _Blob(len(data), (ctypes.c_ubyte * len(data)).from_buffer_copy(data))
    result = _Blob()
    try:
        # Without CRYPTPROTECT_LOCAL_MACHINE protection is bound to the current user.
        if not action(ctypes.byref(source), None, None, None, None, _UI_FORBIDDEN, ctypes.byref(result)):
            raise KeyStorageError("Windows не удалось обработать ключ.")
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.memset(source.data, 0, source.size)
        if result.data:
            ctypes.memset(result.data, 0, result.size)
            free(result.data)


def save_key(value: str, path: Path = DEFAULT_PATH) -> None:
    """Create one encrypted file. An existing file raises FileExistsError."""
    _windows_only()
    if not isinstance(value, str) or not value.strip():
        raise KeyStorageError("Ключ не указан.")
    try:
        encrypted = _crypt(value.encode("utf-8"), decrypt=False)
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as file:
            file.write(encrypted)
    except FileExistsError:
        raise FileExistsError("Файл ключа уже существует.") from None
    except Exception:
        raise KeyStorageError("Не удалось защитить и сохранить ключ.") from None


def load_key(path: Path = DEFAULT_PATH) -> str | None:
    """Return None only if no key file exists. Never fall back to plaintext."""
    _windows_only()
    try:
        encrypted = path.read_bytes()
    except FileNotFoundError:
        return None
    except Exception:
        raise KeyStorageError("Не удалось прочитать файл ключа.") from None
    try:
        return _crypt(encrypted, decrypt=True).decode("utf-8")
    except Exception:
        raise KeyStorageError("Не удалось расшифровать ключ для текущего пользователя Windows.") from None
