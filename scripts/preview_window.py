"""Local desktop preview with a disposable student. Pass --check to run without a socket."""

import argparse
import asyncio
from datetime import date, timedelta
import os
from pathlib import Path
import secrets
import sys
import tempfile

import httpx
import uvicorn
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Route


ROOT = Path(__file__).resolve().parents[1]
HOST = "127.0.0.1"
PORT = 8898
ORIGIN = f"http://{HOST}:{PORT}"
PREVIEW = "/api/preview/window"
DASHBOARD = ROOT / "output" / "Pulse-Glass.html"


def local_app():
    # Set every runtime path before importing the application or its storage modules.
    for key in list(os.environ):
        if key.startswith(("PULSE_", "GIGACHAT_", "TELEGRAM_")) or key == "BOT_TOKEN":
            os.environ.pop(key)
    parent = ROOT / "tmp"
    parent.mkdir(exist_ok=True)
    home = Path(tempfile.mkdtemp(dir=parent, prefix="window-lab-"))
    hr = secrets.token_urlsafe(24)
    os.environ.update(
        PULSE_CABINET_DB=str(home / "lab.sqlite"),
        PULSE_ECONOMY_DB=str(home / "cost.sqlite"),
        PULSE_CABINET_PARTNER="local-window-demo",
        PULSE_HR_TOKEN=hr,
        PULSE_TELEGRAM_ENABLED="0",
        PULSE_SIGNING_KEY=secrets.token_hex(32),
        PULSE_AUDIT_MEMORY="1",
        PULSE_VOICE_ENGINE="off",
        PULSE_PUBLIC_BASE_URL=ORIGIN + "/",
        PULSE_VOICE_CACHE=str(home / "voice"),
        PULSE_ENV_FILE=str(home / "noop"),
    )
    sys.path.insert(0, str(ROOT / "backend"))
    import cabinet_store
    cabinet_store.HOME = home
    import main
    main.DIST = parent / "window-preview"
    app = main.app
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=[HOST])

    async def student(request):
        if (not request.client or request.client.host != HOST
                or request.headers.get("origin", ORIGIN) != ORIGIN
                or request.headers.get("sec-fetch-site", "same-origin") not in {"same-origin", "none"}):
            return Response(status_code=403)
        return JSONResponse(request.app.state.preview, headers={
            "Cache-Control": "no-store",
            "Cross-Origin-Resource-Policy": "same-origin",
        })

    async def dashboard(_request):
        if not DASHBOARD.is_file():
            return Response(status_code=404)
        return FileResponse(DASHBOARD, media_type="text/html", headers={"Cache-Control": "no-store"})

    # These two routes must precede the SPA fallback.
    app.router.routes[:0] = [Route(PREVIEW, student), Route("/dashboard", dashboard)]
    return app, hr


async def seed(client, hr):
    async def post(path, payload, token=""):
        headers = {"Authorization": "Bearer " + token} if token else {}
        if path == "plan":
            headers["X-Pulse-Steps"] = "10"
        response = await client.post("/api/v1/" + path, json=payload, headers=headers)
        if response.status_code != 200:
            raise RuntimeError(f"Local fixture failed at {path} (HTTP {response.status_code})")
        return response.json()

    plan = await post("plan", {
        "minor": False,
        "answers": [{"id": "interest", "text": "Хочу писать код на Python и создавать сервисы"}],
    })
    python = next(track for track in plan["tracks"] if track["id"] == "14")
    journey = {
        "plan": plan, "selected": python["id"],
        "started": [track["id"] for track in plan["tracks"]],
        "done": {python["id"]: [python["steps"][0]["id"]]}, "played": {},
    }
    for title, description, skill in [
        ("Стажёр Python", "Развивать сервис для поиска городских маршрутов в учебной команде.", "Python"),
        ("Младший аналитик", "Исследовать данные учебного проекта и собирать еженедельные отчёты.", "SQL"),
    ]:
        await post("cabinet/hr/catalog", {
            "kind": "vacancy", "title": title, "description": description,
            "skills": [skill], "accept_partial": True, "deadline": str(date.today() + timedelta(days=24)),
        }, hr)
    identity = secrets.token_hex(16)
    account = await post("cabinet/create", {
        "consent": True, "minor": False, "guardian": False, "planet_seed": identity,
    })
    token = account["token"]
    await post("cabinet/versions", {"version": account["state"]["version"], "journey": journey}, token)
    days = [str(date.today() - timedelta(days=n)) for n in (4, 3, 1)]
    await post("cabinet/streak", {"planet_seed": identity, "days": days, "steps": []}, token)
    return {"token": token, "seed": identity, "state": {
        "step": "results", "restored": True, "person": {"minor": False, "year": "1"},
        "answers": [], "journey": journey,
    }}


async def run(check):
    app, hr = local_app()
    transport = httpx.ASGITransport(app=app, client=(HOST, 12345))
    async with httpx.AsyncClient(transport=transport, base_url=ORIGIN, trust_env=False) as client:
        app.state.preview = await seed(client, hr)
        if check:
            health = (await client.get("/api/health")).json()
            assert health["mode"] == "local" and health["database"] == "sqlite"
            assert not health["telegram_enabled"] and health["gigachat"] == "disabled"
            profile = await client.get(PREVIEW)
            assert profile.json() == app.state.preview and profile.headers["cache-control"] == "no-store"
            journey = profile.json()["state"]["journey"]
            assert 2 <= len(journey["started"]) <= 3 and len(journey["done"]["14"]) == 1
            assert all(len(t["steps"]) == 10 for t in journey["plan"]["tracks"])
            assert (await client.get(PREVIEW, headers={"Origin": "https://example.org"})).status_code == 403
            assert (await client.get(PREVIEW, headers={"Host": "example.org"})).status_code == 400
            catalog = await client.get("/api/v1/cabinet/hr/catalog", headers={"Authorization": "Bearer " + hr})
            assert len(catalog.json()["items"]) == 2
            if DASHBOARD.is_file():
                assert (await client.get("/dashboard")).content == DASHBOARD.read_bytes()
            if (ROOT / "tmp/window-preview/index.html").is_file():
                assert (await client.get("/")).status_code == 200
            print("PASS local preview, student, Python plan, vacancies, access checks")
            return
    server = uvicorn.Server(uvicorn.Config(
        app, host=HOST, port=PORT, proxy_headers=False, access_log=False, log_level="error",
    ))
    timer = asyncio.get_running_loop().call_later(12 * 60 * 60, setattr, server, "should_exit", True)
    try:
        await server.serve()
    finally:
        timer.cancel()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Test fixtures in process and exit")
    asyncio.run(run(parser.parse_args().check))
