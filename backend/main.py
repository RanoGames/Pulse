"""Serve /api and the built React app from the same origin."""

import asyncio
import os
import re
import time
from urllib.parse import urlsplit
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse

from gigachat import GigaChat
from interview import Interview, Result, interview, is_school, prepare
import ai_audit
import economy
import hr_partners
from economy_api import router as economy_api
from admission import router as admission
from rehearsal import router as rehearsal_router
from room_checkin import router as room_checkin_router
from career_life import router as career_life_router
from coach import Coach
from routes import router as career
from mentor import router as mentor
from insight import router as insight
from match_review import router as match_review
from career_files import router as files
from cabinet import router as cabinet
from portfolio import router as portfolio
from repository_review import router as repositories
from streaks import router as streaks_router
from step_checks import router as step_checks_router
from leaderboard import router as leaderboard_router
from game_progress import router as game_router
from method_api import router as method_router
import methodology
import site_stats
import server_load
from starlette.concurrency import run_in_threadpool
from cabinet_store import _postgres, organizer_scope, test_hr_session, valid_demo_pass
from pulse_bot_link import router as telegram
from progress import router as progress_router
from legacy_scores import router as scores
from resume_pdf import router as resume
from skill_lab import router as skill_lab
from voice import router as voice

app = FastAPI(title="Пульс · Карьерный ассистент", version="2.0", docs_url="/api/v1/docs", redoc_url=None,
              lifespan=server_load.lifespan)
DIST = (Path(__file__).resolve().parents[1] / "frontend" / "dist").resolve()
provider = GigaChat()
app.state.coach = Coach(provider)
app.include_router(career)
app.include_router(mentor)
app.include_router(insight)
app.include_router(match_review)
app.include_router(files)
app.include_router(cabinet)
app.include_router(portfolio)
app.include_router(repositories)
app.include_router(streaks_router)
app.include_router(step_checks_router)
app.include_router(leaderboard_router)
app.include_router(game_router)
app.include_router(progress_router)
app.include_router(method_router)
app.include_router(site_stats.router)
app.include_router(server_load.router)
app.include_router(telegram)
app.include_router(scores)
app.include_router(resume)
app.include_router(skill_lab)
app.include_router(voice)
app.include_router(economy_api)
app.include_router(admission)
app.include_router(rehearsal_router)
app.include_router(room_checkin_router)
app.include_router(career_life_router)


def frame_policy(request:Request):
    # Query parameters may select one exact configured parent, never grant access.
    own = "frame-ancestors 'self'"
    if request.url.path != "/embed":
        return own
    requested = request.query_params.getlist("origin")
    if len(requested) != 1:
        return own
    origin = requested[0]
    allowed = (item.strip() for item in os.getenv("PULSE_EMBED_ORIGINS", "").split(","))
    if origin not in allowed or not re.fullmatch(
            r"https?://(?:[a-z0-9][a-z0-9.-]*|\[[a-f0-9:]+\])(?::[0-9]{1,5})?", origin):
        return own
    try:
        if urlsplit(origin).port == 0:
            return own
    except ValueError:
        return own
    return f"{own} {origin}"


@app.middleware("http")
async def framing(request:Request, call_next):
    if os.getenv("PULSE_TELEGRAM_ENABLED")=="0" and request.url.path.startswith((
        "/api/v1/telegram/","/api/v1/cabinet/life/link","/api/v1/cabinet/life/worker/",
    )):
        return JSONResponse(status_code=404,content={"detail":"Бот отключён на этом сервере."})
    demo=request.headers.getlist("X-Pulse-Demo-Student")
    if demo:
        if len(demo)!=1 or not valid_demo_pass(demo[0]):
            return JSONResponse(status_code=403,content={"detail":"Открой новую тестовую анкету из кабинета работодателя."})
        if request.url.path.startswith(("/api/v1/method","/api/v1/cabinet/hr","/api/v1/hr/","/api/v1/cabinet/life/worker","/api/v1/telegram/")):
            return JSONResponse(status_code=403,content={"detail":"В тестовой анкете этот раздел недоступен."})
    # Bind before metering and model caches. The public workspace selector is
    # only accepted on student routes. HR identity is derived from the key.
    selector = request.headers.getlist("X-Pulse-Partner")
    path = request.url.path
    hr_route = path.startswith(("/api/v1/cabinet/hr", "/api/v1/hr/"))
    code = ""
    is_demo = bool(demo)
    if path.startswith("/api/"):
        try:
            partners = hr_partners.registry()
        except hr_partners.InvalidPartners:
            return JSONResponse(status_code=503, content={"detail":"Проверьте конфигурацию партнёров."})
        if selector:
            if (len(selector) != 1 or selector[0] not in partners or demo or hr_route
                    or path.startswith(("/api/v1/method", "/api/v1/cabinet/life/worker", "/api/v1/telegram/"))):
                return JSONResponse(status_code=403, content={"detail":"Проверь ссылку на кабинет партнёра."})
            code = selector[0]
        if hr_route:
            credentials = request.headers.getlist("Authorization")
            if len(credentials) > 1:
                return JSONResponse(status_code=403, content={"detail":"Укажи один ключ организатора."})
            if path in economy.ENDPOINTS and credentials:
                kind, _, token = credentials[0].partition(" ")
                if kind.lower() == "bearer" and 1 <= len(token) <= 256:
                    desk = await run_in_threadpool(organizer_scope, token)
                    if desk is not None:
                        code, is_demo = desk
    partner_context = hr_partners.current.set(code)
    scope=test_hr_session.set(is_demo)
    access = site_stats.Call(site_stats.client_ip(request), path.rstrip("/"))
    visitor = site_stats.current.set(access)
    started = time.monotonic()
    status = 500
    rules=None
    try:
        if site_stats.needs_student(path):
            try:
                await run_in_threadpool(site_stats.require_student,request)
            except HTTPException as error:
                status = error.status_code
                return JSONResponse(status_code=error.status_code,content={"detail": error.detail},
                                    headers={"Cache-Control":"no-store"})
        if request.url.path in economy.ENDPOINTS and request.method=="POST":
            rules=methodology.current.set(await run_in_threadpool(methodology.read_optional))
        response=await economy.measure(request,call_next)
        status = access.refused if access.path in site_stats.HARD_LIMIT and access.refused else response.status_code
    finally:
        traffic = getattr(app.state, "traffic", None)
        if traffic is not None:
            traffic.record(request.method, access.path, status, time.monotonic()-started,
                           access.review_batches > 0 or (access.remaining is not None and not access.refused))
        site_stats.current.reset(visitor)
        if rules is not None:
            methodology.current.reset(rules)
        test_hr_session.reset(scope)
        hr_partners.current.reset(partner_context)
    if access.remaining is not None:
        response.headers["X-Pulse-AI-Remaining"] = str(access.remaining)
    if access.refused and access.path in site_stats.HARD_LIMIT:
        return site_stats.limit_response(access)
    if "text/html" in response.headers.get("content-type",""):
        response.headers["Content-Security-Policy"]=frame_policy(request)
    response.headers["X-Content-Type-Options"]="nosniff"
    if request.method=="POST":response.headers["Cache-Control"]="no-store"
    return response


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, _exc: RequestValidationError):
    # Never echo the original answers or unrecognised personal details in errors.
    if _request.url.path in ("/api/v1/cabinet/login", "/api/v1/cabinet/register"):
        return JSONResponse(status_code=422, content={"detail":"Проверь логин (3–32 символа) и пароль (8–128 символов)."})
    return JSONResponse(status_code=422, content={"detail": "Проверь данные профиля и ответы."})


@app.get("/api/health")
def health():
    if dsn := os.getenv("PULSE_CABINET_POSTGRES"):
        try:
            with _postgres(dsn) as conn:
                conn.execute("SELECT 1").fetchone()
        except Exception:
            return JSONResponse(status_code=503, content={"status": "unavailable", "database": "postgres"})
    return {"status": "ok", "mode": app.state.coach.engine, "version": app.version,
            "database": "postgres" if os.getenv("PULSE_CABINET_POSTGRES") else "sqlite",
            "telegram_enabled": os.getenv("PULSE_TELEGRAM_ENABLED")!="0",
            "gigachat": provider.status,
            "repository_mode": getattr(app.state, "repository_coach", app.state.coach).engine,
            "hr_mode": getattr(app.state, "hr_coach", app.state.coach).engine}


@app.post("/api/v1/interview", response_model=Result,tags=["career"])
@app.post("/api/interview", response_model=Result,include_in_schema=False)
async def run_interview(payload: Interview) -> Result:
    payload = prepare(payload)
    result = interview(payload)
    economy.interview_stage(payload,result.question)
    simple_mode = payload.minor or economy.simple_language()
    if result.question and simple_mode and not is_school(payload):
        simple={"goal":"Что хочешь выбрать или найти?", "interest":"Что тебе интересно делать?",
                "experience":"Что у тебя уже получается?", "behavior":"Чем ты помогаешь команде?",
                "values":"Что для тебя важно в работе?"}
        if result.question.id == "behavior" and "С помощью графика" in result.question.examples:
            result.question.text = "Как ты объясняешь другим, что получилось?"
        elif result.question.id in simple and "блог" not in result.question.text.lower():
            result.question.text = simple[result.question.id]
    # Keep the five activities in their shared setting, including for adult profiles.
    if not result.question or result.question.basis or is_school(payload) or payload.minor or site_stats.is_guest():
        ai_audit.record("local","dialogue","local")
        return result
    if result.question and app.state.coach.local:
        if await app.state.coach.ask(payload, result.question):
            result.mode="qwen"
    elif provider.mode == "gigachat" and result.question and result.question.id != "goal":
        try:
            text = await asyncio.wait_for(provider.rewrite(payload, result.question), timeout=7)
        except TimeoutError:
            text = None
        if text:
            result.mode = "gigachat"
            result.question.text = text
    else:
        ai_audit.record("local","dialogue","local")
    return result


@app.get("/api/v1/ai/audit",tags=["career"])
def ai_usage():
    return ai_audit.totals()


# Files are public only by explicit release convention, even if a runtime
# volume, report or database is accidentally copied into the build directory.
PUBLIC_FILES = frozenset({
    "index.html", "calendar.html", "logos.html", "demo.html", "partner.html",
    "manifest.webmanifest", "pulse-widget.js", "sw.js", "mark.svg", "step.png",
    "pulse-192.png", "pulse-512.png", "brand/nova.svg", "brand/orbit.svg",
    "brand/signal.svg", "brand/terra.svg", "demo/protocol.pdf", "demo/pulse-map.pdf",
    "demo/pulse-map.pptx", "demo/pulse-next.ics", "demo/standard-calendar-gnome.png",
    "demo/standard-calendar-month.png", "demo/technical.csv",
})
BUILD_ASSET = re.compile(r"assets/[\w.-]+-[\w-]{8}\.(?:css|js|webp|svg|png|woff2?)")
PRIVATE_DIRS = {"backend", "runtime", "backups", "backup", "database", "db",
                "secrets", "logs", "stats", "config", "postgres", "pgdata"}


@app.api_route("/{path:path}", methods=["GET","HEAD"], include_in_schema=False)
async def frontend(path: str):
    if "\\" in path or "\0" in path or path == "api" or path.startswith("api/") or any(
        part.startswith(".") or part.casefold() in PRIVATE_DIRS for part in path.split("/")
    ):
        raise HTTPException(404)
    public = path in PUBLIC_FILES or BUILD_ASSET.fullmatch(path)
    if not public and (Path(path).suffix or path.startswith("assets/")):
        raise HTTPException(404)
    candidate = (DIST / path).resolve()
    if not candidate.is_relative_to(DIST) or candidate != DIST / path:
        raise HTTPException(404)
    if candidate.is_file():
        if not public:
            raise HTTPException(404)
        if candidate.suffix == ".ics":
            return FileResponse(candidate, media_type="text/calendar; charset=utf-8", filename=candidate.name)
        if candidate.suffix == ".pptx":
            return FileResponse(candidate, media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation", filename=candidate.name)
        return FileResponse(candidate)
    if public:
        raise HTTPException(404)
    index = DIST / "index.html"
    if index.is_symlink() or not index.is_file():
        raise HTTPException(503, "Сначала собери клиент в frontend.")
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
