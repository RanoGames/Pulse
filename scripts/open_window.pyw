"""Double-click launcher for the isolated Windows preview. No console or credentials."""

import ctypes
from http.client import HTTPConnection, HTTPException
import msvcrt
import os
from pathlib import Path
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parents[1]
TMP = ROOT / "tmp"
PYTHON = ROOT / "backend/.venv/Scripts/python.exe"
SCRIPT = ROOT / "scripts/preview_window.py"
HOST, PORT = "127.0.0.1", 8898
PAGE = "clear.html" if "--clear" in sys.argv[1:] else ""
URL = f"http://{HOST}:{PORT}/{PAGE}"


def probe():
    """Use HEAD so the launcher never receives the demo token. Never follow redirects."""
    client = HTTPConnection(HOST, PORT, timeout=1.5)
    try:
        client.request("HEAD", "/api/preview/window")
        response = client.getresponse()
        response.read()
        if (response.status != 200 or response.headers.get_content_type() != "application/json"
                or response.headers.get("cross-origin-resource-policy") != "same-origin"
                or response.headers.get("cache-control") != "no-store"):
            return "occupied"
        client.request("HEAD", "/" + PAGE)
        page = client.getresponse()
        if page.status == 200 and page.headers.get_content_type() == "text/html":
            return "ready"
        return "missing"
    except ConnectionRefusedError:
        return "offline"
    except (OSError, HTTPException):
        return "occupied"
    finally:
        client.close()


def start_server():
    # Keep the viewer independent of any running terminal and of the real Pulse server.
    env = dict(os.environ, TEMP=str(TMP), TMP=str(TMP), PYTHONDONTWRITEBYTECODE="1")
    return subprocess.Popen(
        [str(PYTHON), "-B", "-X", "utf8", str(SCRIPT)], cwd=ROOT, env=env,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )


def ensure_ready():
    # Windows releases the file lock automatically on close, even after a crash.
    # Concurrent shortcuts recheck the first launch instead of creating a second server.
    TMP.mkdir(exist_ok=True)
    deadline = time.monotonic() + 50
    with (TMP / "window-preview-start.lock").open("a+b") as lock:
        lock.seek(0)
        while True:
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                if time.monotonic() >= deadline:
                    raise RuntimeError("Первый запуск ещё не завершился. Попробуй чуть позже.")
                time.sleep(.25)
        state = probe()
        if state == "ready":
            return
        if state == "missing" or not (TMP / "window-preview" / (PAGE or "index.html")).is_file():
            raise RuntimeError("Отсутствует сборка Пульса в папке tmp\\window-preview.")
        if state != "offline":
            raise RuntimeError("Порт 8898 занят или не отвечает. Повторный запуск отменён.")
        child = start_server()
        while time.monotonic() < deadline:
            time.sleep(.4)
            if probe() == "ready":
                return
            if child.poll() is not None:
                raise RuntimeError("Не удалось запустить локальный сервер Пульса.")
        raise RuntimeError("Сервер Пульса ещё не ответил. Попробуй открыть ярлык через минуту.")


def launch():
    try:
        ensure_ready()
        os.startfile(URL)
    except (OSError, RuntimeError) as error:
        ctypes.windll.user32.MessageBoxW(None, str(error), "Пульс · Локальный просмотр", 0x30)


if __name__ == "__main__":
    launch()
