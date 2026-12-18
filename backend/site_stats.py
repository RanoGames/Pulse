"""Anonymous visits and the permanent per-IP model allowance, excluding Git reviews."""
import asyncio
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import ipaddress
import json
import os
import time
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, StrictInt, StringConstraints
from starlette.concurrency import run_in_threadpool

import economy
import guest_access
import student_auth
from cabinet import no_store
from cabinet_store import DB_ERRORS, archive, tenant, test_hr_session
from interview import Strict
from method_api import editor

LIMIT = 5
INTERVIEWS_PER_HOUR = 20
GIT_REVIEW = "/api/v1/cabinet/repositories/review"
HARD_LIMIT = ("/api/v1/plan/ask", "/api/v1/cabinet/hr/catalog/draft", "/api/v1/cabinet/hr/review")
EXHAUSTED = "Для этого IP-адреса использованы все 5 запросов к ИИ. Лимит не обновляется. Разбор Git-проектов, обучение и игра доступны."
UNAVAILABLE = "Не удалось проверить лимит ИИ. Попробуй позже."
ZONE = timezone(timedelta(hours=5))
# Several classes can share an external address. Only new tabs consume
# these rolling allowances. Existing sessions can still send heartbeats.
VISITS_PER_5_MINUTES = 60
VISITS_PER_HOUR = 300
VISIT_GRACE = 2
router = APIRouter(prefix="/api/v1", tags=["statistics"], dependencies=[Depends(no_store)])
SCHEMA = (
    """CREATE TABLE IF NOT EXISTS pulse_ai_quota (
        address_hash TEXT PRIMARY KEY, used INTEGER NOT NULL CHECK(used BETWEEN 1 AND 5))""",
    """CREATE TABLE IF NOT EXISTS pulse_ai_daily (
        day TEXT PRIMARY KEY, accepted BIGINT NOT NULL, denied BIGINT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS pulse_interview_budget (
        address_hash TEXT PRIMARY KEY, window_start BIGINT NOT NULL, used INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS pulse_site_visits (
        visit TEXT PRIMARY KEY, ip TEXT NOT NULL, device TEXT NOT NULL, began BIGINT NOT NULL,
        last_seen BIGINT NOT NULL, seconds INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS pulse_site_recent ON pulse_site_visits(began DESC)",
    "CREATE INDEX IF NOT EXISTS pulse_site_ip_began ON pulse_site_visits(ip,began)",
)


def _initialized(db):
    # Older stores may lack either the visit index or the interview budget.
    if db.postgres:
        return db.execute("""SELECT to_regclass('pulse_interview_budget') IS NOT NULL AND
            to_regclass('pulse_site_ip_began') IS NOT NULL AS ready""").fetchone()["ready"]
    return db.execute("""SELECT count(*) AS found FROM sqlite_master
        WHERE (type='table' AND name='pulse_interview_budget')
        OR (type='index' AND name='pulse_site_ip_began')""").fetchone()["found"] == 2


@contextmanager
def _store(write=True):
    # Same persistent store as the model budget, but separate from dialogs and profiles.
    with economy.tx(write=write) as db:
        if not _initialized(db):
            if db.postgres:
                db.execute("SELECT pg_advisory_xact_lock(83891252)")
            for statement in SCHEMA:
                db.execute(statement)
        yield db


def _ip(raw):
    if not raw or "%" in raw:
        raise ValueError()
    value = ipaddress.ip_address(raw)
    return str(getattr(value, "ipv4_mapped", None) or value)


def client_ip(request):
    """Only our specific reverse proxy may supply the one address it overwrites."""
    peer = request.client.host if request.client else ""
    trusted = os.getenv("PULSE_TRUSTED_PROXY", "").strip()
    if trusted and peer == trusted:
        values = request.headers.getlist("X-Forwarded-For")
        if len(values) != 1:
            return None
        peer = values[0].strip()
    try:
        return _ip(peer)
    except ValueError:
        # Non-IP transports cannot claim different addresses via arbitrary headers.
        return None


class GuestRequest(Strict):
    """Only an empty object is accepted. The server chooses the guest ID."""


@router.post("/guest")
def guest_profile(data: GuestRequest, request: Request, response: Response):
    return guest_access.open_profile(request, response)


def require_student(request):
    if test_hr_session.get():
        return  # The middleware has already verified the signed employer demo pass.
    values = request.headers.getlist("Authorization")
    if not values and guest_access.allows(request):
        call = current.get()
        if call is not None:
            # The middleware runs this check in a worker. Mutate its request-
            # local object so the calling async task sees the same decision.
            call.guest = True
            return
    kind, _, token = (values[0] if len(values) == 1 else "").partition(" ")
    if kind.lower() != "bearer" or not token.startswith(student_auth.SESSION_PREFIX) or len(token)>256:
        raise HTTPException(401, "Сначала зарегистрируйся или войди в аккаунт.")
    owner = student_auth.resolve(token)
    with archive(write=False) as db:
        row = db.execute("SELECT state FROM pulse_accounts WHERE tenant=? AND owner=?", (tenant(),owner)).fetchone()
        state = json.loads(row[0]) if row else {}
        if not state.get("login"):
            raise HTTPException(401, "Войди в аккаунт заново.")
        if state.get("minor") and not state.get("guardian"):
            raise HTTPException(403, "Нужно согласие законного представителя.")
        if (call := current.get()) is not None:
            call.minor = bool(state.get("minor"))


def needs_student(path):
    path = path.rstrip("/")
    return (path in ("/api/interview", "/api/v1/interview", "/api/v1/plan", "/api/v1/ai/allowance")
            or path.startswith("/api/v1/plan/"))


def _day(now):
    return datetime.fromtimestamp(now, ZONE).date()


def _key(ip):
    # The signing secret persists across worker restarts. No account or tenant key.
    return economy.digest("ai/site/ip/v1", ip)


def _remaining(ip):
    with _store() as db:
        row = db.execute("SELECT used FROM pulse_ai_quota WHERE address_hash=?", (_key(ip),)).fetchone()
        return LIMIT - (row["used"] if row else 0)


def _reserve(ip):
    # The conditional increment and the daily counter commit before the upstream call.
    # No read-then-write race, no window, no expiry and no reset at logout.
    with _store() as db:
        row = db.execute("""INSERT INTO pulse_ai_quota(address_hash,used) VALUES (?,1)
            ON CONFLICT(address_hash) DO UPDATE SET used=pulse_ai_quota.used+1
            WHERE pulse_ai_quota.used<? RETURNING used""", (_key(ip), LIMIT)).fetchone()
        db.execute("""INSERT INTO pulse_ai_daily(day,accepted,denied) VALUES (?,?,?)
            ON CONFLICT(day) DO UPDATE SET accepted=pulse_ai_daily.accepted+excluded.accepted,
            denied=pulse_ai_daily.denied+excluded.denied""",
            (_day(time.time()).isoformat(), int(bool(row)), int(not row)))
        return LIMIT-row["used"] if row else -1


def _reserve_interview(ip):
    # One row per address, no answers or account identifiers. The conditional
    # update also serializes simultaneous submissions across app workers.
    now = int(time.time())
    with _store() as db:
        db.execute("DELETE FROM pulse_interview_budget WHERE window_start<=?", (now - 3600,))
        row = db.execute("""INSERT INTO pulse_interview_budget(address_hash,window_start,used)
            VALUES (?,?,1) ON CONFLICT(address_hash) DO UPDATE SET used=pulse_interview_budget.used+1
            WHERE pulse_interview_budget.used<? RETURNING used""",
            (economy.digest("interview/ip/v1",ip),now,INTERVIEWS_PER_HOUR)).fetchone()
        return bool(row)


@dataclass
class Call:
    ip: str | None
    path: str
    remaining: int | None = None
    refused: int = 0
    review_batches: int = 0
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    guest: bool = False
    minor: bool = False
    interview_consent: bool = False
    interview_sent: bool = False


current: ContextVar[Call | None] = ContextVar("pulse_site_call", default=None)


def is_guest() -> bool:
    call = current.get()
    return call is not None and call.guest


def ai_automatic_disabled():
    return current.get() is not None


async def admit_ai():
    call = current.get()
    if call is None:
        return True  # Non-HTTP workers have no visitor.
    if call.path == "/api/v1/plan" and call.interview_consent and not call.minor:
        async with call.lock:
            if not call.ip or call.interview_sent:
                return False
            call.interview_sent = True
            try:
                return await run_in_threadpool(_reserve_interview, call.ip)
            except DB_ERRORS + (ValueError,):
                return False
    if call.guest:
        return False  # Local curriculum only. Do not spend or reset the IP quota.
    async with call.lock:
        # A Git review is one portfolio operation with up to three pairs of
        # fragments. Do not reserve a chat message or emit a remaining header.
        if call.path == GIT_REVIEW:
            if call.review_batches >= 3:
                return False
            call.review_batches += 1
            return True
        if call.remaining is not None or call.refused:
            return False  # At most one generation per user action, including retries.
        try:
            if not call.ip:
                raise ValueError()
            remaining = await run_in_threadpool(_reserve, call.ip)
        except DB_ERRORS + (ValueError,):
            call.refused = 503
        else:
            call.remaining = max(0, remaining)
            if remaining >= 0:
                return True
            call.refused = 429
        if call.path in HARD_LIMIT:
            raise HTTPException(call.refused, EXHAUSTED if call.refused==429 else UNAVAILABLE)
        return False


def limit_response(call):
    headers = {"Cache-Control":"no-store"}
    if call.refused == 429:
        headers["X-Pulse-AI-Remaining"] = "0"
    return JSONResponse({"detail": EXHAUSTED if call.refused==429 else UNAVAILABLE},
                        status_code=call.refused,headers=headers)


@router.get("/ai/allowance")
def allowance(request:Request):
    try:
        ip = client_ip(request)
        if ip:
            return {"limit": LIMIT, "remaining": _remaining(ip)}
    except DB_ERRORS:
        pass
    raise HTTPException(503, UNAVAILABLE)


class Visit(Strict):
    id: Annotated[str, StringConstraints(strict=True, pattern=r"^[a-f0-9]{32}$")]
    seconds: Annotated[StrictInt, Field(ge=0, le=2_147_483_647)]


def _device(agent):
    ua = agent[:512].lower()
    if "ipad" in ua or "tablet" in ua or "android" in ua and "mobile" not in ua:
        return "tablet"
    if any(w in ua for w in ("iphone", "mobile", "android")):
        return "mobile"
    if any(w in ua for w in ("windows", "linux", "macintosh", "cros")):
        return "desktop"
    return "other"


def _prune(db, now):
    # Keep identifiable visit rows for 30 calendar days. Never expire the separate quota.
    cutoff = _midnight(_day(now)-timedelta(days=29))
    db.execute("DELETE FROM pulse_site_visits WHERE began<?", (cutoff,))


def _midnight(day):
    return int(datetime.combine(day, datetime.min.time(), ZONE).timestamp())


def _pulse(db, key, ip, device, now, seconds):
    # SQLite already holds BEGIN IMMEDIATE. Serialize the count and insert
    # across Postgres workers even when this IP has no rows to lock yet.
    if db.postgres:
        db.execute("SELECT pg_advisory_xact_lock(83891254, hashtext(?))", (ip,))
    row = db.execute("SELECT last_seen,seconds FROM pulse_site_visits WHERE visit=?", (key,)).fetchone()
    if row is None:
        counts = db.execute("""SELECT count(*) AS hourly,
            count(CASE WHEN began>? THEN 1 END) AS recent
            FROM pulse_site_visits WHERE ip=? AND began>?""", (now-300, ip, now-3600)).fetchone()
        if counts["hourly"] >= VISITS_PER_HOUR or counts["recent"] >= VISITS_PER_5_MINUTES:
            return
        db.execute("""INSERT INTO pulse_site_visits(visit,ip,device,began,last_seen,seconds)
            VALUES (?,?,?,?,?,0)""", (key, ip, device, now, now))
        return

    elapsed = now - row["last_seen"]
    previous = row["seconds"]
    if elapsed < 0:
        return
    # The browser reports cumulative visible time. A hidden tab cannot bank
    # idle time for a later burst. Tolerate rounding without granting extra
    # seconds on every pulse, including rapid retries in the same second.
    if not previous <= seconds <= previous + elapsed + VISIT_GRACE:
        seconds = previous
    seconds = min(seconds, max(previous, VISIT_GRACE) + elapsed)
    if elapsed or seconds != previous:
        db.execute("UPDATE pulse_site_visits SET last_seen=?,seconds=? WHERE visit=?", (now, seconds, key))


@router.post("/visits", status_code=204)
def record(data:Visit, request:Request):
    if request.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
        raise HTTPException(403, "Запрос с другого сайта.")
    ip = client_ip(request)
    if not ip:
        raise HTTPException(503, "Не удалось определить адрес.")
    now = int(time.time())
    device = _device(request.headers.get("user-agent",""))
    key = economy.digest("visit/v1", data.id, ip)
    try:
        with _store() as db:
            _prune(db, now)
            _pulse(db, key, ip, device, now, data.seconds)
    except DB_ERRORS:
        raise HTTPException(503, "Статистика временно недоступна.") from None


@router.get("/method/visits", dependencies=[Depends(editor)])
def report(days:int=7):
    if days not in (1,7,30):
        raise HTTPException(422, "Выбери 1, 7 или 30 дней.")
    now = int(time.time())
    end = _day(now)
    dates = [end-timedelta(days=i) for i in reversed(range(days))]
    start = _midnight(dates[0])
    try:
        with _store() as db:
            _prune(db, now)
            total = db.execute("""SELECT count(*) AS visits,count(DISTINCT ip) AS ips,avg(seconds) AS duration
                FROM pulse_site_visits WHERE began>=?""", (start,)).fetchone()
            rows = db.execute("""SELECT began,ip,device,seconds FROM pulse_site_visits
                WHERE began>=? ORDER BY began DESC,visit LIMIT 50""", (start,)).fetchall()
            counts = {int(row["bucket"]): row["n"] for row in db.execute(
                """SELECT (began-?)/86400 AS bucket,count(*) AS n FROM pulse_site_visits
                    WHERE began>=? GROUP BY 1""",(start,start))}
            ai = db.execute("""SELECT sum(accepted) AS requests,sum(denied) AS blocked
                FROM pulse_ai_daily WHERE day>=?""", (dates[0].isoformat(),)).fetchone()
    except DB_ERRORS:
        raise HTTPException(503, "Статистика временно недоступна.") from None
    return dict(visits=total["visits"], unique_ips=total["ips"], avg_seconds=round(total["duration"] or 0),
                ai_requests=int(ai["requests"] or 0), ai_blocked=int(ai["blocked"] or 0),
                daily=[dict(date=day.isoformat(),visits=counts.get(i,0)) for i,day in enumerate(dates)],
                recent=[dict(at=datetime.fromtimestamp(r["began"],ZONE).isoformat(), ip=r["ip"],
                             device=r["device"],seconds=r["seconds"]) for r in rows])
