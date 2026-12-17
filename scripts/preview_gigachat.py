"""Local Freemium trial for opt-in repository reviews and HR assistance."""

import argparse
import asyncio
import base64
import binascii
import ipaddress
import os
import re
import secrets
import socket
import time
from urllib.parse import parse_qs

import httpx
import uvicorn
from starlette.applications import Starlette
from starlette.responses import HTMLResponse, Response
from starlette.routing import Mount, Route

import preview_window as preview
from pulse_personal_key import KeyStorageError, load_key, save_key


PORT = 8899
HOST = preview.HOST
AUTHORITY = f"{HOST}:{PORT}"
ORIGIN = "http://" + AUTHORITY
MODELS = "https://api.giga.chat/v1/models"
STUDIO = "https://developers.sber.ru/studio/workspaces/my-space/get/gigachat-api"
HEADERS = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
}


def normalize(value):
    key = re.sub(r"^Basic\s+", "", value.strip(), flags=re.I)
    try:
        pair = base64.b64decode(key, validate=True)
    except (ValueError, binascii.Error):
        return ""
    return key if re.fullmatch(rb"[!-9;-~]{8,160}:[!-~]{8,512}", pair) else ""


async def network():
    # Probe only the two official TLS endpoints, with no secrets and no change to system routes.
    import gigachat
    try:
        addresses = await asyncio.to_thread(socket.gethostbyname_ex, socket.gethostname())
        options = sorted({ip for ip in addresses[2] if ipaddress.ip_address(ip).is_private
                          and not ipaddress.ip_address(ip).is_loopback})
    except OSError:
        options = []
    for ip in ["", *options]:
        os.environ["GIGACHAT_LOCAL_ADDRESS"] = ip
        try:
            async with gigachat._client() as client:
                results = await asyncio.gather(client.get(gigachat.OAUTH, timeout=4),
                                               client.get(MODELS, timeout=4), return_exceptions=True)
            if [getattr(r, "status_code", None) for r in results] == [405, 401]:
                return True
        except (ValueError, OSError, httpx.HTTPError):
            continue
    os.environ.pop("GIGACHAT_LOCAL_ADDRESS", None)
    return False


async def authenticate(key):
    import gigachat
    from coach import Coach
    if not await network():
        raise ConnectionError
    provider = gigachat.GigaChat()
    provider.credentials = key
    async with gigachat._client() as client:
        token = await provider.authorize(client)
        response = await client.get(MODELS, headers={"Authorization": "Bearer " + token})
        response.raise_for_status()
        if not any(model.get("id") == "GigaChat-2" for model in response.json()["data"]):
            raise ValueError
    provider.status = "ok"
    return Coach(provider)


class Personal:
    def __init__(self, app):
        self.app = app
        self.nonce = secrets.token_urlsafe(32)
        self.lock = asyncio.Lock()
        self.next_try = 0
        self.stored = False

    @property
    def ready(self):
        return hasattr(self.app.state, "repository_coach")

    async def activate(self, key):
        try:
            coach = await asyncio.wait_for(authenticate(key), 39)
            if not self.stored:
                await asyncio.to_thread(save_key, key)
                self.stored = True
            self.app.state.repository_coach = coach
            self.app.state.hr_coach = coach
            return ""
        except (KeyStorageError, FileExistsError):
            return "Windows не смогла безопасно сохранить ключ. Существующий файл не изменён."
        except (TimeoutError, OSError, httpx.TransportError):
            return "Нет связи со Сбером. Попробуй подключиться ещё раз."
        except Exception:
            # Never render an external error, request body, key or token.
            return "Сбер не подтвердил доступ к GigaChat-2. Проверь проект и ключ авторизации."

    def page(self, message="", status=200):
        if self.ready:
            body = """<h1>GigaChat подключён</h1>
            <p>Доступ к GigaChat-2 проверен. В портфолио можно разрешить разбор кода. В кабинете HR доступны черновики вакансий и вопросы для интервью.</p>
            <a class="action" href="/clear.html#profile">Открыть профиль →</a>"""
        else:
            intro = """<p>Повтори проверку сохранённого ключа в Windows.</p>""" if self.stored else f"""
            <p>Открой <a href="{STUDIO}" rel="noreferrer" target="_blank">кабинет Сбера ↗</a> через Сбер ID.
            В личном проекте GigaChat API с бесплатным тарифом создай ключ авторизации.</p>
            <label for="key">Ключ авторизации</label>
            <input id="key" name="key" type="password" autocomplete="new-password" spellcheck="false"
            maxlength="1024" placeholder="Вставь ключ из кабинета" required>
            <label class="check"><input type="checkbox" name="free" value="yes" required>
            <span>Я проверил, что в этом личном проекте только Freemium, без платных пакетов.</span></label>"""
            body = f"""<h1>Разбор кода с GigaChat</h1>
            <form method="post" action="/connect" autocomplete="off">
            <input type="hidden" name="nonce" value="{self.nonce}">{intro}
            <button class="action">Проверить и подключить</button></form>
            <p class="note">Ключ хранится на этом ПК под защитой Windows. Проверка только запросит доступ
            и список моделей. Отправку фрагментов кода ты разрешаешь отдельно в портфолио.</p>
            <a href="/clear.html#profile">Открыть профиль без ИИ</a>"""
        return HTMLResponse(f"""<!doctype html><html lang="ru"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1"><title>Пульс · GigaChat</title>
        <style>
        *{{box-sizing:border-box}}body{{margin:0;min-height:100vh;display:grid;place-items:center;
        padding:20px;background:radial-gradient(ellipse at 18% 0%,#d1f6e5,#f4f8f6 60%);
        color:#132e27;font:16px/1.5 "Segoe UI",sans-serif}}main{{max-width:510px;background:white;
        border:1px solid #dfece6;border-radius:26px;padding:clamp(20px,5vw,36px);box-shadow:0 15px 70px #003d2410}}
        a,strong{{color:#006d50}}strong{{font-size:14px}}h1{{font-size:29px;letter-spacing:-.8px;line-height:1.15}}
        p{{color:#415e54}}.note{{font-size:14px}}.check{{display:flex;align-items:flex-start;gap:8px;
        margin:15px 0 22px;font-size:15px}}input[type=checkbox]{{accent-color:#007550;width:18px;height:18px;
        flex-shrink:0}}#key,.action{{display:block;font:inherit;width:100%;padding:13px;border-radius:12px;
        margin-top:7px;border:1px solid #b5cfc4}}.action{{border:0;background:#007854;color:white;
        font-weight:600;cursor:pointer;text-align:center;text-decoration:none}}.action:hover{{background:#006144}}
        [role=alert]{{color:#963e1b}}</style><main><strong>Пульс &nbsp; / &nbsp; Личный тест</strong>
        <div role="alert">{message}</div>{body}</main></html>""", status_code=status, headers=HEADERS)

    async def connect(self, request):
        if (not request.client or request.client.host != HOST or request.headers.get("host") != AUTHORITY
                or request.url.query):
            return Response(status_code=403)
        if request.method != "POST":
            return self.page()
        if (request.headers.get("origin") != ORIGIN
                or request.headers.get("sec-fetch-site", "same-origin") != "same-origin"
                or request.headers.get("content-type", "").split(";")[0] != "application/x-www-form-urlencoded"):
            return Response(status_code=403)
        body = bytearray()
        async for part in request.stream():
            if len(body) + len(part) > 2048:
                return Response(status_code=413)
            body.extend(part)
        try:
            fields = parse_qs(body.decode("ascii"), strict_parsing=True, max_num_fields=3)
            if not secrets.compare_digest(fields.get("nonce", [""])[0].encode(), self.nonce.encode()):
                return Response(status_code=403)
        except ValueError:
            return Response(status_code=400)
        if self.ready or self.lock.locked() or time.monotonic() < self.next_try:
            return self.page("Повторная проверка недоступна.", 409)
        async with self.lock:
            try:
                key = load_key() if self.stored else normalize(fields.get("key", [""])[0])
            except KeyStorageError:
                return self.page("У Windows нет доступа к сохранённому ключу.", 503)
            if not key or (not self.stored and fields.get("free") != ["yes"]):
                return self.page("Вставь ключ авторизации и подтверди бесплатный тариф.", 400)
            self.next_try = time.monotonic() + 4
            issue = await self.activate(key)
            return self.page(issue, 503 if issue else 200)


async def prepare():
    preview.PORT, preview.ORIGIN = PORT, ORIGIN
    app, hr = preview.local_app()
    os.environ.update(GIGACHAT_SCOPE="GIGACHAT_API_PERS", GIGACHAT_MODEL="GigaChat-2",
                      GIGACHAT_MENTOR_MODEL="GigaChat-2")
    transport = httpx.ASGITransport(app=app, client=(HOST, 12345))
    async with httpx.AsyncClient(transport=transport, base_url=ORIGIN, trust_env=False) as client:
        app.state.preview = await preview.seed(client, hr)
    personal = Personal(app)
    wrapper = Starlette(routes=[Route("/connect", personal.connect, methods=["GET", "POST"]),
                                Mount("/", app)])
    return wrapper, personal


async def run(check):
    wrapper, personal = await prepare()
    if check:
        await self_check(wrapper, personal)
        return
    try:
        saved = load_key()
        if saved:
            personal.stored = True
            await personal.activate(saved)
    except KeyStorageError:
        personal.stored = True
    server = uvicorn.Server(uvicorn.Config(wrapper, host=HOST, port=PORT, proxy_headers=False,
                                           access_log=False, log_level="error"))
    timer = asyncio.get_running_loop().call_later(12 * 60 * 60, setattr, server, "should_exit", True)
    try:
        await server.serve()
    finally:
        timer.cancel()


async def self_check(app, personal):
    from unittest.mock import patch
    from types import SimpleNamespace
    transport = httpx.ASGITransport(app=app, client=(HOST, 12345))
    async with httpx.AsyncClient(transport=transport, base_url=ORIGIN, trust_env=False) as client:
        path = "/connect"
        page = await client.get(path)
        assert page.status_code == 200 and page.headers["cache-control"] == "no-store"
        assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
        assert (await client.get(path, headers={"Host": "example.org"})).status_code == 403
        assert (await client.get(preview.PREVIEW)).status_code == 200
        assert (await client.get("/api/health")).json()["repository_mode"] == "local"
        dummy = base64.b64encode(b"example01:synthetic001").decode()
        data = {"nonce": personal.nonce, "key": dummy, "free": "yes"}
        assert (await client.post(path, data=data)).status_code == 403
        client.headers["origin"] = ORIGIN
        assert (await client.post(path, data={**data, "nonce": "x"})).status_code == 403
        assert (await client.post(path, data={**data, "free": "no"})).status_code == 400
        assert (await client.post(path, data={**data, "key": "x" * 2500})).status_code == 413
        with patch(__name__ + ".authenticate", return_value=SimpleNamespace(engine="gigachat")) as auth, \
                patch(__name__ + ".save_key") as save:
            result = await client.post(path, data=data)
            assert result.status_code == 200 and dummy not in result.text
            assert (await client.post(path, data=data)).status_code == 409
            auth.assert_awaited_once_with(dummy)
            save.assert_called_once_with(dummy)
        health = (await client.get("/api/health")).json()
        assert health["repository_mode"] == "gigachat" and health["mode"] == "local"
        assert health["hr_mode"] == "gigachat"
        print("PASS local setup, isolation, credentials, consent, no outgoing requests")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Use a synthetic key without network or storage")
    asyncio.run(run(parser.parse_args().check))
