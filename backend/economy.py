"""Anonymous dialog budget. Never stores questions, answers, maps, user IDs or API keys."""
from __future__ import annotations

import asyncio
from collections import OrderedDict, Counter
from contextlib import contextmanager, closing
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import datetime, timezone, timedelta
from functools import lru_cache
import hmac
import json
import math
import os
from pathlib import Path
import secrets
import sqlite3
import tempfile
import threading
import time
import uuid
from zoneinfo import ZoneInfo

from starlette.concurrency import run_in_threadpool

from identity import signing_key
from cabinet_store import DB_ERRORS, postgres_conn, tenant, test_hr_session
from events import resolve_timezone

ROOT = Path(__file__).resolve().parent / ".runtime"
IDLE = 30
SESSION = "X-Pulse-Session"
ZONE = timezone(timedelta(hours=5))
STAGES = (("start", "Диалог начат"), ("answered", "Есть ответ"), ("review", "Профиль готов"),
          ("choices", "Направления открыты"), ("map", "Карта открыта"))
REASONS = {"time":"Не хватило времени", "unclear":"Непонятно, как продолжить",
           "irrelevant":"Не подошли рекомендации", "technical":"Техническая ошибка",
           "other":"Другая причина", "restart":"Начали заново", "unknown":"Причину не указали"}
TASKS = {"interview":"Вопрос анкеты", "plan":"Подбор материалов", "adjust":"Уточнение профиля",
         "ask":"Ответ наставника", "rehearse":"Пробное собеседование",
         "hr_draft":"Черновик вакансии", "hr_review":"Разбор для работодателя", "git_review":"Разбор проекта"}
ENDPOINTS = {"/api/interview":"interview", "/api/v1/interview":"interview", "/api/v1/plan":"plan",
             "/api/v1/cabinet/hr/catalog/draft":"hr_draft", "/api/v1/cabinet/hr/review":"hr_review",
             "/api/v1/cabinet/repositories/review":"git_review",
             "/api/v1/plan/adjust":"adjust", "/api/v1/plan/ask":"ask",
             "/api/v1/plan/feed":"feed", "/api/v1/plan/rehearse":"rehearse"}


def integer(name, default, cap):
    try:
        return max(0, min(cap, int(os.getenv(name, str(default)))))
    except ValueError:
        return default


def limit():
    return integer("PULSE_SESSION_TOKEN_LIMIT", 8000, 10_000_000)


def ttl():
    return integer("PULSE_CACHE_TTL", 300, 3600)


def price():
    try:
        value = float(os.getenv("PULSE_PRICE_PER_1K", "0").replace(",", "."))
        return value if math.isfinite(value) and 0 < value <= 1_000_000 else 0
    except ValueError:
        return 0


@lru_cache(maxsize=1)
def _key():
    return signing_key()


def digest(*parts):
    raw = json.dumps(parts, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hmac.digest(_key(), raw.encode(), "sha256").hex()


def partner():
    return digest("economy/v1", tenant())


def session_id(token):
    value = uuid.UUID(token)
    if value.version != 4 or str(value) != token.lower():
        raise ValueError("Invalid session UUID")
    return digest(partner(), "session", value.hex)


@dataclass
class Turn:
    sid: str
    event: str
    started: float
    stage: int = 0
    interest: bool = False
    messages: int = 0
    fingerprint: str = ""
    art: str = ""
    hits: int = 0
    searches: int = 0
    search_hits: int = 0
    calls: int = 0
    limited: int = 0
    failed: bool = False
    unavailable: bool = False
    meter: dict | None = None
    requested: int = 0
    simple: bool = False


current: ContextVar[Turn | None] = ContextVar("pulse_economy", default=None)


def simple_language():
    turn = current.get()
    return bool(turn and turn.simple)


def automatic_generation():
    # A browser's finite allowance is for explicit requests. Offline tools
    # without a site context keep their original generation policy.
    from site_stats import ai_automatic_disabled
    return not ai_automatic_disabled()


def interview_stage(req, question):
    turn = current.get()
    if turn is None:
        return
    turn.stage = 1 if not req.answers else (2 if question else 3)
    turn.interest = any(a.id=="interest" for a in req.answers)
    turn.messages = 2 if req.answers else 1
    # Only the last HMAC is used for retries. No free text crosses into storage.
    turn.fingerprint = digest(turn.sid, "turn", [(a.id, a.text) for a in req.answers],
                              req.finish, question.id if question else "")


def proposed(seed, answers):
    turn = current.get()
    if turn and turn.event == "plan":
        turn.stage = 3
        turn.art = digest(turn.sid, "art", seed)
        turn.messages = len(answers)
        turn.interest = any(a.id=="interest" for a in answers)


# The file is in the persistent application volume. Multiple workers serialize only
# short read/modify/write operations. The network is never inside a DB transaction.
SCHEMA = """
CREATE TABLE IF NOT EXISTS dialogs (
 sid TEXT PRIMARY KEY, org TEXT NOT NULL, began REAL NOT NULL, last REAL NOT NULL,
 mapped REAL DEFAULT 0, stage INTEGER DEFAULT 0, art TEXT DEFAULT '', reason TEXT DEFAULT '',
 fingerprint TEXT DEFAULT '', messages INTEGER DEFAULT 0, interest INTEGER DEFAULT 0,
 provider INTEGER DEFAULT 0, estimated INTEGER DEFAULT 0, cloud INTEGER DEFAULT 0,
 spent INTEGER DEFAULT 0, pending INTEGER DEFAULT 0, calls INTEGER DEFAULT 0,
 limited INTEGER DEFAULT 0, hits INTEGER DEFAULT 0, local INTEGER DEFAULT 0,
 errors INTEGER DEFAULT 0, searches INTEGER DEFAULT 0, search_hits INTEGER DEFAULT 0,
 later_calls INTEGER DEFAULT 0, later_tokens INTEGER DEFAULT 0, over_budget INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS dialogs_cohort ON dialogs(org, began);
CREATE TABLE IF NOT EXISTS pending_calls (
 ticket TEXT PRIMARY KEY, sid TEXT NOT NULL REFERENCES dialogs(sid) ON DELETE CASCADE,
 reserved INTEGER NOT NULL, cloud INTEGER NOT NULL, began REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS pending_age ON pending_calls(began);
CREATE TABLE IF NOT EXISTS model_policy (
 org TEXT NOT NULL, revision INTEGER NOT NULL, changed REAL NOT NULL,
 cap INTEGER NOT NULL, reserve INTEGER NOT NULL, rate REAL NOT NULL,
 PRIMARY KEY(org,revision)
);
CREATE TABLE IF NOT EXISTS model_hours (
 org TEXT NOT NULL, hour INTEGER NOT NULL, event TEXT NOT NULL,
 calls INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(org,hour,event)
);
"""
SCHEMA_POSTGRES = (
    """CREATE TABLE IF NOT EXISTS dialogs (
 sid TEXT PRIMARY KEY, org TEXT NOT NULL, began DOUBLE PRECISION NOT NULL, last DOUBLE PRECISION NOT NULL,
 mapped DOUBLE PRECISION DEFAULT 0, stage INTEGER DEFAULT 0, art TEXT DEFAULT '', reason TEXT DEFAULT '',
 fingerprint TEXT DEFAULT '', messages INTEGER DEFAULT 0, interest INTEGER DEFAULT 0,
 provider BIGINT DEFAULT 0, estimated BIGINT DEFAULT 0, cloud BIGINT DEFAULT 0,
 spent BIGINT DEFAULT 0, pending BIGINT DEFAULT 0, calls INTEGER DEFAULT 0,
 limited INTEGER DEFAULT 0, hits INTEGER DEFAULT 0, local INTEGER DEFAULT 0,
 errors INTEGER DEFAULT 0, searches INTEGER DEFAULT 0, search_hits INTEGER DEFAULT 0,
 later_calls INTEGER DEFAULT 0, later_tokens BIGINT DEFAULT 0, over_budget INTEGER DEFAULT 0,
 map_builds INTEGER DEFAULT 0, quoted_cost DOUBLE PRECISION DEFAULT 0,
 unpriced BIGINT DEFAULT 0, later_cost DOUBLE PRECISION DEFAULT 0,
 later_unpriced BIGINT DEFAULT 0, later_cloud BIGINT DEFAULT 0, later_hits INTEGER DEFAULT 0
)""",
    "CREATE INDEX IF NOT EXISTS dialogs_cohort ON dialogs(org, began)",
    """CREATE TABLE IF NOT EXISTS pending_calls (
 ticket TEXT PRIMARY KEY, sid TEXT NOT NULL REFERENCES dialogs(sid) ON DELETE CASCADE,
 reserved BIGINT NOT NULL, cloud INTEGER NOT NULL, began DOUBLE PRECISION NOT NULL,
 rate DOUBLE PRECISION DEFAULT 0, cap BIGINT DEFAULT 0, later INTEGER DEFAULT 0, hour BIGINT DEFAULT 0
)""",
    "CREATE INDEX IF NOT EXISTS pending_age ON pending_calls(began)",
    """CREATE TABLE IF NOT EXISTS model_policy (
 org TEXT NOT NULL, revision INTEGER NOT NULL, changed DOUBLE PRECISION NOT NULL,
 cap BIGINT NOT NULL, reserve BIGINT NOT NULL, rate DOUBLE PRECISION NOT NULL,
 PRIMARY KEY(org,revision)
)""",
    """CREATE TABLE IF NOT EXISTS model_hours (
 org TEXT NOT NULL, hour BIGINT NOT NULL, event TEXT NOT NULL,
 calls INTEGER NOT NULL DEFAULT 0, tokens BIGINT NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(org,hour,event)
)""",
)
_PG_UPGRADES = (
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS interest INTEGER DEFAULT 0",
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS map_builds INTEGER DEFAULT 0",
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS quoted_cost DOUBLE PRECISION DEFAULT 0",
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS unpriced BIGINT DEFAULT 0",
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS later_cost DOUBLE PRECISION DEFAULT 0",
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS later_unpriced BIGINT DEFAULT 0",
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS later_cloud BIGINT DEFAULT 0",
    "ALTER TABLE dialogs ADD COLUMN IF NOT EXISTS later_hits INTEGER DEFAULT 0",
    "ALTER TABLE pending_calls ADD COLUMN IF NOT EXISTS rate DOUBLE PRECISION DEFAULT 0",
    "ALTER TABLE pending_calls ADD COLUMN IF NOT EXISTS cap BIGINT DEFAULT 0",
    "ALTER TABLE pending_calls ADD COLUMN IF NOT EXISTS later INTEGER DEFAULT 0",
    "ALTER TABLE pending_calls ADD COLUMN IF NOT EXISTS hour BIGINT DEFAULT 0",
)
_init_lock = threading.Lock()
_test_dir = None
_prepared_pg: set[tuple[str, str]] = set()


def db_path():
    global _test_dir
    if filename := os.getenv("PULSE_ECONOMY_DB"):
        return Path(filename)
    if "PYTEST_CURRENT_TEST" in os.environ or os.getenv("PULSE_AUDIT_MEMORY") == "1":
        if not _test_dir:
            _test_dir = tempfile.TemporaryDirectory(prefix="pulse-economy-")
        return Path(_test_dir.name) / "test.sqlite3"
    return ROOT / "economy.sqlite3"


@lru_cache(maxsize=32)
def _prepare_sqlite(path):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=4)) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(SCHEMA)
        # Older ledgers did not retain the topic of an accepted answer. Do not
        # infer interest from a complete profile or from a map alone.
        with db:
            db.execute("BEGIN IMMEDIATE")
            fields = {
                "dialogs":{"interest":"INTEGER","map_builds":"INTEGER","quoted_cost":"REAL",
                            "unpriced":"INTEGER","later_cost":"REAL","later_unpriced":"INTEGER",
                            "later_cloud":"INTEGER","later_hits":"INTEGER"},
                "pending_calls":{"rate":"REAL","cap":"INTEGER","later":"INTEGER","hour":"INTEGER"}
            }
            for table, columns in fields.items():
                existing={col[1] for col in db.execute(f"PRAGMA table_info({table})")}
                for name,kind in columns.items():
                    if name in existing:
                        continue
                    db.execute(f"ALTER TABLE {table} ADD COLUMN {name} {kind} DEFAULT 0")
                    # The historic tariff was never stored. Retroactive prices would be misleading.
                    if name=="unpriced":
                        db.execute("UPDATE dialogs SET unpriced=cloud")
                    if name=="later_unpriced":
                        db.execute("UPDATE dialogs SET later_unpriced=later_tokens")
                    if name=="map_builds":
                        db.execute("UPDATE dialogs SET map_builds=1 WHERE mapped>0 OR art<>''")


def _prepare(path):
    if not path.is_file():
        _prepare_sqlite.cache_clear()
    return _prepare_sqlite(path)


def reset_caches():
    _prepare_sqlite.cache_clear()
    with _init_lock:
        _prepared_pg.clear()


_prepare.cache_clear = reset_caches
_prepare.cache_info = _prepare_sqlite.cache_info


class _EcoDB:
    def __init__(self, conn, postgres: bool):
        self.conn = conn
        self.postgres = postgres

    def execute(self, query, params=()):
        if self.postgres:
            from psycopg.rows import dict_row
            query = query.replace("?", "%s")
            cur = self.conn.cursor(row_factory=dict_row)
            return cur.execute(query, params)
        return self.conn.execute(query, params)


def _postgres_dsn():
    if os.getenv("PULSE_ECONOMY_DB"):
        return None
    return os.getenv("PULSE_CABINET_POSTGRES") or None


@contextmanager
def tx(write=True):
    if dsn := _postgres_dsn():
        pg_key = (dsn, "")
        with _init_lock:
            need_prepare = pg_key not in _prepared_pg
        with postgres_conn(dsn) as conn:
            if need_prepare:
                conn.execute("SELECT pg_advisory_xact_lock(83891246)")
                for stmt in (*SCHEMA_POSTGRES, *_PG_UPGRADES):
                    conn.execute(stmt)
            yield _EcoDB(conn, True)
            if hasattr(conn, "commit"):
                conn.commit()
            if need_prepare:
                with _init_lock:
                    _prepared_pg.add(pg_key)
        return
    path = db_path()
    with _init_lock:
        _prepare(path)
    with closing(sqlite3.connect(path, timeout=4)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield _EcoDB(db, False)


def _policy(db):
    row=db.execute("""SELECT revision,cap,reserve,rate,changed FROM model_policy
                      WHERE org=? ORDER BY revision DESC LIMIT 1""",(partner(),)).fetchone()
    return dict(row) if row else {"revision":0,"cap":limit(),"reserve":0,"rate":price(),"changed":0}


def policy():
    with tx(write=False) as db:
        return _policy(db)


def set_policy(revision, cap, reserve, rate):
    from fastapi import HTTPException
    with tx() as db:
        if revision != _policy(db)["revision"]:
            raise HTTPException(409,"Настройки уже изменились. Обновите сводку и проверьте значения.")
        db.execute("""INSERT INTO model_policy(org,revision,changed,cap,reserve,rate)
                      VALUES (?,?,?,?,?,?)""", (partner(), revision+1, time.time(), cap, reserve, rate))
        return _policy(db)


def _insert(db, turn):
    first = turn.event in {"interview","plan"}
    db.execute("""INSERT INTO dialogs(sid,org,began,last,stage) VALUES (?,?,?,?,?) ON CONFLICT(sid) DO NOTHING""",
               (turn.sid, partner(), turn.started, turn.started, int(first)))
    if first:
        db.execute("UPDATE dialogs SET stage=1,began=? WHERE sid=? AND stage=0", (turn.started,turn.sid))


def _hour(db, turn, *, calls=0, tokens=0, errors=0):
    # This series follows request time, including calls made after a map. It
    # cannot be derived from the cohort where an entire dialog belongs to day 1.
    db.execute("""INSERT INTO model_hours(org,hour,event,calls,tokens,errors)
                  VALUES (?,?,?,?,?,?) ON CONFLICT(org,hour,event) DO UPDATE SET
                  calls=model_hours.calls+excluded.calls,tokens=model_hours.tokens+excluded.tokens,
                  errors=model_hours.errors+excluded.errors""",
               (partner(),turn.requested,turn.event,calls,tokens,errors))


def _account(db,row,used,actual):
    cloud=used if row["cloud"] else 0
    cost=cloud*row["rate"]/1000
    unpriced=cloud if not row["rate"] else 0
    if row["later"]:
        db.execute("""UPDATE dialogs SET later_tokens=later_tokens+?,later_cloud=later_cloud+?,
                      later_cost=later_cost+?,later_unpriced=later_unpriced+? WHERE sid=?""",
                   (used,cloud,cost,unpriced,row["sid"]))
    else:
        db.execute("""UPDATE dialogs SET pending=pending-?,spent=spent+?,provider=provider+?,
                      estimated=estimated+?,cloud=cloud+?,quoted_cost=quoted_cost+?,unpriced=unpriced+?,
                      over_budget=CASE WHEN spent+?>? THEN 1 ELSE over_budget END WHERE sid=?""",
                   (row["reserved"],used,used if actual else 0,0 if actual else used,
                    cloud,cost,unpriced,used,row["cap"] or limit(),row["sid"]))


def _expire(db, now, sid=None):
    # A worker may have died after submitting a request. Count the entire reservation
    # as estimated instead of silently refunding a possibly billed generation.
    sql="""SELECT p.*,d.org FROM pending_calls p JOIN dialogs d ON d.sid=p.sid WHERE p.began < ?"""
    records=db.execute(sql+" AND p.sid=?", (now-90,sid)) if sid else db.execute(sql,(now-90,))
    for row in records.fetchall():
        _account(db,row,row["reserved"],False)
        db.execute("UPDATE dialogs SET errors=errors+1 WHERE sid=?", (row["sid"],))
        # Ticket prefixes carry the public operation label. Legacy tickets may
        # contain just a random ID, so no task is inferred for those.
        event = row["ticket"].partition(".")[0]
        if event in TASKS:
            db.execute("""UPDATE model_hours SET tokens=tokens+?,errors=errors+1
                          WHERE org=? AND event=? AND hour=?""",
                       (row["reserved"],row["org"],event,row["hour"] or int(row["began"]//3600)*3600))
        db.execute("DELETE FROM pending_calls WHERE ticket=?", (row["ticket"],))
    if not sid:
        db.execute("DELETE FROM dialogs WHERE began < ?", (now - 366*86400,))
        db.execute("DELETE FROM model_hours WHERE hour < ?", (now - 48*3600,))


def _finish(turn, ok):
    now = time.time()
    with tx() as db:
        if ok and turn.event in {"interview", "plan"}:
            _insert(db, turn)
        row = db.execute("""SELECT stage,mapped,fingerprint,messages,art,spent,estimated,pending
                            FROM dialogs WHERE sid=?""", (turn.sid,)).fetchone()
        if not row:
            return
        if turn.calls and (turn.failed or not ok):
            _hour(db, turn, errors=1)
        if row["stage"]:
            policy = _policy(db)
            cap = policy["cap"]
            turn.meter = {"X-Pulse-Tokens":str(row["spent"]),
                          "X-Pulse-Estimated":str(row["estimated"]),
                          "X-Pulse-Token-Limit":str(cap),
                          "X-Pulse-Plan-Reserve":str(policy["reserve"]),
                          "X-Pulse-Remaining":str(max(0,cap-row["spent"]-row["pending"]))}
        db.execute("UPDATE dialogs SET searches=searches+?, search_hits=search_hits+? WHERE sid=?",
                   (turn.searches,turn.search_hits,turn.sid))
        if ok and turn.art and turn.event=="plan":
            db.execute("UPDATE dialogs SET map_builds=map_builds+1 WHERE sid=?",(turn.sid,))
        if row["mapped"] or not row["stage"] or turn.event == "feed":
            if turn.hits:
                db.execute("UPDATE dialogs SET later_hits=later_hits+? WHERE sid=?",(turn.hits,turn.sid))
            return
        if ok and turn.interest:
            db.execute("UPDATE dialogs SET interest=1 WHERE sid=?", (turn.sid,))
        duplicate = bool((turn.fingerprint and row["fingerprint"] == turn.fingerprint)
                         or (turn.event == "plan" and row["art"]))
        messages = row["messages"]
        if ok and not duplicate:
            if turn.event == "interview":
                messages += turn.messages
            elif turn.event == "plan":
                messages = max(messages, turn.messages)
            else:
                messages += 2
        # A retry may produce a second art seed. The first valid response can still
        # be the one selected by the user after a retry, an undo or a network race.
        versions = row["art"]
        if ok and turn.art:
            versions = ",".join(([v for v in versions.split(",") if v and v != turn.art]+[turn.art])[-8:])
        if not ok or duplicate:
            # A late retry, e.g. after the client reported its exit, must not
            # turn an abandoned session back into an active one.
            db.execute("UPDATE dialogs SET errors=errors+?,hits=hits+?,limited=limited+?,art=? WHERE sid=?",
                       (int(not ok or turn.failed),turn.hits,turn.limited,versions,turn.sid))
            return
        db.execute("""UPDATE dialogs SET last=?,stage=CASE WHEN stage>? THEN stage ELSE ? END,reason='',messages=?,
                    fingerprint=coalesce(nullif(CAST(? AS TEXT),''),fingerprint),art=?,
                    hits=hits+?,limited=limited+?,local=local+?,errors=errors+? WHERE sid=?""",
                   (now,turn.stage,turn.stage,messages,turn.fingerprint,versions,turn.hits,turn.limited,
                    int(not turn.calls),int(turn.failed),turn.sid))


async def measure(request, call_next):
    event = ENDPOINTS.get(request.url.path)
    if not event or request.method != "POST":
        return await call_next(request)
    from fastapi.responses import JSONResponse
    # Cabinet tools must never attach an employer's calls to a student's interview.
    headers = [] if event in {"hr_draft","hr_review","git_review"} else request.headers.getlist(SESSION)
    raw = headers[0] if headers else str(uuid.uuid4())
    try:
        sid = session_id(raw)
        if len(headers) > 1:
            raise ValueError
    except ValueError:
        return JSONResponse(status_code=422,content={"detail":"Проверь код диалога."})
    turn = Turn(sid,event,time.time(),simple=request.headers.get("X-Pulse-Simple") == "1")
    if event in {"ask","adjust","rehearse"}:
        body = await request.body()
        turn.fingerprint = hmac.digest(_key(),turn.sid.encode()+event.encode()+bytes([turn.simple])+body,"sha256").hex()
    token = current.set(turn)
    response = None
    try:
        response = await call_next(request)
    finally:
        current.reset(token)
        try:
            await run_in_threadpool(_finish, turn, response is not None and response.status_code < 400)
        except DB_ERRORS:
            turn.unavailable = True
    response.headers[SESSION] = raw
    if turn.meter:
        response.headers.update(turn.meter)
    if turn.unavailable:
        response.headers["X-Pulse-Economy"] = "unavailable"
    elif turn.limited:
        response.headers["X-Pulse-Economy"] = "limit"
    elif turn.hits:
        response.headers["X-Pulse-Economy"] = "cache"
    return response


def mark_open(sid, seed, final=False):
    if not seed:
        return False
    now = time.time()
    stage = 5 if final else 4
    with tx() as db:
        # A map can arrive before its choices event. The late event must be a no-op.
        art_match = "strpos(art,?)>0" if db.postgres else "instr(art,?)>0"
        result = db.execute(f"""UPDATE dialogs SET mapped=?,last=?,stage=?,reason=''
                            WHERE sid=? AND stage>=3 AND stage<? AND mapped=0 AND {art_match}""",
                            (now if final else 0,now,stage,sid,stage,digest(sid,"art",seed)))
        return bool(result.rowcount)


def leave(sid, reason):
    with tx() as db:
        db.execute("UPDATE dialogs SET reason=?,last=? WHERE sid=? AND mapped=0 AND stage>0 AND reason=''",
                   (reason,time.time(),sid))


def _reserve(turn, maximum, cloud):
    with tx() as db:
        _insert(db, turn)
        _expire(db,time.time(),turn.sid)
        row = db.execute("SELECT spent,pending,mapped,stage FROM dialogs WHERE sid=?", (turn.sid,)).fetchone()
        turn.requested = int(time.time()//3600)*3600
        config = _policy(db)
        later = bool(row["mapped"] or not row["stage"])
        available = config["cap"] - (0 if turn.event=="plan" else config["reserve"])
        if not later and row["spent"]+row["pending"]+maximum > available:
            return ""
        ticket = turn.event+"."+secrets.token_hex(16)
        db.execute("""INSERT INTO pending_calls(ticket,sid,reserved,cloud,began,rate,cap,later,hour)
                      VALUES (?,?,?,?,?,?,?,?,?)""", (ticket,turn.sid,maximum,int(cloud),time.time(),
                                                    config["rate"],config["cap"],int(later),turn.requested))
        _hour(db,turn,calls=1)
        if later:
            db.execute("UPDATE dialogs SET later_calls=later_calls+1 WHERE sid=?", (turn.sid,))
        else:
            db.execute("UPDATE dialogs SET pending=pending+?,calls=calls+1 WHERE sid=?", (maximum,turn.sid))
        return ticket


def _settle(turn,ticket,used,actual,cloud,denied=False):
    with tx() as db:
        reservation = db.execute("SELECT * FROM pending_calls WHERE ticket=? AND sid=?", (ticket,turn.sid)).fetchone()
        if not reservation:
            return
        if denied:
            # Reverse the call counters reserved before the IP check. The
            # normal zero-usage settlement also releases the pending budget.
            if reservation["later"]:
                db.execute("UPDATE dialogs SET later_calls=later_calls-1 WHERE sid=?", (turn.sid,))
            else:
                db.execute("UPDATE dialogs SET calls=calls-1 WHERE sid=?", (turn.sid,))
        _hour(db,turn,calls=-int(denied),tokens=used)
        _account(db,reservation,used,actual)
        db.execute("DELETE FROM pending_calls WHERE ticket=?", (ticket,))


def _usage(data):
    usage = data.get("usage")
    if not isinstance(usage,dict):
        usage = data
    valid = lambda n: type(n) is int and 0 <= n < 100_000_000
    total = usage.get("total_tokens")
    total = total if valid(total) else 0
    for x,y in (("prompt_tokens","completion_tokens"),("tokens_evaluated","tokens_predicted")):
        if valid(usage.get(x)) and valid(usage.get(y)) and usage[x]+usage[y] > 0:
            return max(total,usage[x]+usage[y])
    return total or None


class Charge:
    """Reserve input UTF-8 bytes + framing margin + max output, then settle actual usage."""
    def __init__(self, prompt, output, *, cloud):
        self.turn = current.get()
        self.cloud = cloud
        self.maximum = len(prompt.encode()) + 64 + output
        self.ticket = ""
        self.actual = None
        self.dispatched = False
        self.denied = False

    async def __aenter__(self):
        if self.turn is None:
            return self
        # An explicitly requested project review can contain several batches.
        # Each still reserves real provider tokens and goes through dispatch.
        if self.turn.calls and self.turn.event != "git_review" and not automatic_generation():
            return None
        try:
            self.ticket = await run_in_threadpool(_reserve, self.turn,self.maximum,self.cloud)
        except DB_ERRORS:
            self.turn.unavailable = True
            self.turn.failed = True
            return None
        if not self.ticket:
            self.turn.limited += 1
            return None
        self.turn.calls += 1
        return self

    async def dispatch(self):
        """Check the lifetime quota only after local filters, cache and budget."""
        from site_stats import admit_ai
        # A denial may raise HTTP 429 or leave a local-only feature available.
        # Both outcomes, including cancellation, must release the reservation.
        self.denied = True
        if not await admit_ai():
            return False
        self.denied = False
        self.dispatched = True
        return True

    def usage(self, data):
        if isinstance(data, dict):
            self.actual = _usage(data)

    def failed(self):
        if self.turn and not self.denied:
            self.turn.failed = True

    async def __aexit__(self, kind, value, trace):
        if not self.turn or not self.ticket:
            return
        if self.denied:
            self.turn.calls -= 1
            self.turn.limited += 1
        elif kind is not None or not self.dispatched:
            self.failed()
        used = self.actual if self.actual is not None else (self.maximum if self.dispatched else 0)
        try:
            await asyncio.shield(run_in_threadpool(_settle,self.turn,self.ticket,used,self.actual is not None,self.cloud,self.denied))
        except DB_ERRORS:
            self.turn.unavailable = True


class Cache:
    """Process-local bounded LRU. Never keep raw input or profile text as a key."""
    def __init__(self, capacity):
        self.items = OrderedDict()
        self.capacity = capacity
        self.lock = threading.Lock()

    def get(self, key, lifetime):
        if not lifetime:
            return None
        with self.lock:
            entry = self.items.get(key)
            if not entry:
                return None
            if time.monotonic() - entry[0] > lifetime:
                del self.items[key]
                return None
            self.items.move_to_end(key)
            return entry[1]

    def put(self, key, value):
        with self.lock:
            self.items[key] = (time.monotonic(),value)
            self.items.move_to_end(key)
            if len(self.items) > self.capacity:
                self.items.popitem(last=False)


responses = Cache(512)
retrieval = Cache(512)
_inflight = {}
_guard = threading.Lock()


def cloud_model():
    # Older installs used the retired "GigaChat" alias. Preserve explicit model IDs.
    model=os.getenv("GIGACHAT_MODEL","").strip()
    return "GigaChat-3-Lightning" if model in ("","GigaChat") else model


def mentor_model():
    """Keep the interview lightweight. Never silently change a custom base model."""
    base=cloud_model()
    return os.getenv("GIGACHAT_MENTOR_MODEL","").strip() or (
        "GigaChat-3-Pro" if base=="GigaChat-3-Lightning" else base)


def cache_key(*parts):
    turn = current.get()
    if not turn or not ttl():
        return ""
    return digest(partner(),os.getenv("PYTEST_CURRENT_TEST",""),cloud_model(),*parts)


async def cached(key, request, valid):
    """Reuse only a validated catalogue question or a numeric ranking. Never an open reply."""
    turn = current.get()
    if turn and key:
        # Even a previously cached suggestion must use the fully local path
        # if the operator switches the project into local-only mode.
        try:
            if (await run_in_threadpool(policy))["cap"] == 0:
                key=""
        except DB_ERRORS:
            key=""
    if not turn or not key:
        result = await request()
        if result is None or not valid(result):
            if turn and (not turn.limited or result is not None):
                turn.failed = True
            return None
        return result
    loop = asyncio.get_running_loop()
    scope = (loop,key)
    if (hit := responses.get(key,ttl())) is not None:
        turn.hits += 1
        return hit
    # Coalesce simultaneous identical requests on the same worker. A cancelled
    # waiter must never cancel the generation owned by another HTTP request.
    with _guard:
        pending = _inflight.get(scope)
        if pending is None:
            _inflight[scope] = future = loop.create_future()
    if pending is not None:
        result = await asyncio.shield(pending)
        if result is not None:
            turn.hits += 1
            return result
        # If the producer timed out, do not build a serial queue of costly retries.
        # A rate-limited leader belongs to one session. Other sessions are free
        # to try again on their next independent turn.
        turn.failed = True
        return None
    try:
        result = await request()
        if result is None or not valid(result):
            if not turn.limited or result is not None:
                turn.failed = True
            return None
        responses.put(key,result)
        future.set_result(result)
        return result
    finally:
        with _guard:
            _inflight.pop(scope,None)
        if not future.done():
            future.set_result(None)


def report(days, since=None, until=None):
    """Cohort by dialog start in configured timezone. No per-session records in the dashboard."""
    now = time.time()
    tz = resolve_timezone()
    now_dt = datetime.fromtimestamp(now, tz)
    offset = now_dt.utcoffset() or timedelta(0)
    offset_sec = int(offset.total_seconds())
    sign = "+" if offset_sec >= 0 else "-"
    abs_sec = abs(offset_sec)
    offset_str = f"UTC{sign}{abs_sec // 3600:02d}:{(abs_sec % 3600) // 60:02d}"
    today = now_dt.replace(hour=0, minute=0, second=0, microsecond=0)
    if since is None:
        since, until = today.date() - timedelta(days=days - 1), today.date()
    days = (until - since).days + 1
    start = datetime.combine(since, datetime.min.time(), tz).timestamp()
    stop = datetime.combine(until + timedelta(days=1), datetime.min.time(), tz).timestamp()
    first_hour = (int(now // 3600) - 23) * 3600
    hours = {h: {"hour": datetime.fromtimestamp(h, tz).isoformat(), "calls": 0, "tokens": 0, "errors": 0}
             for h in range(first_hour, first_hour + 24 * 3600, 3600)}
    by_task = Counter()
    if not test_hr_session.get():
        with tx() as db:
            _expire(db, now)
    with tx(write=False) as db:
        # Only aggregated columns leave DB. Neither full rows nor identifiers
        # are materialized in the reporting process, even for long date ranges.
        scope = (partner(), start, stop)
        settings = _policy(db)
        sums = db.execute("""
            SELECT count(*) AS dialogs,
                   count(*) FILTER (WHERE mapped>0) AS maps,
                   count(*) FILTER (WHERE interest=1) AS interests,
                   count(*) FILTER (WHERE interest=1 AND mapped>0) AS interest_maps,
                   COALESCE(SUM(CASE WHEN last>began THEN last-began ELSE 0 END), 0) AS seconds,
                   COALESCE(SUM(messages), 0) AS messages,
                   COALESCE(SUM(spent), 0) AS tokens, COALESCE(SUM(provider), 0) AS provider_tokens,
                   COALESCE(SUM(estimated), 0) AS estimated_tokens, COALESCE(SUM(cloud), 0) AS cloud_tokens,
                   COALESCE(SUM(map_builds), 0) AS map_builds, count(*) FILTER (WHERE map_builds>0) AS built_sessions,
                   COALESCE(SUM(CASE WHEN map_builds>1 THEN map_builds-1 ELSE 0 END), 0) AS repeat_builds,
                   count(*) FILTER (WHERE map_builds>0 AND mapped=0) AS unopened,
                   COALESCE(SUM(spent) FILTER (WHERE mapped=0), 0) AS without_map_tokens,
                   COALESCE(SUM(cloud) FILTER (WHERE mapped>0), 0) AS finished_cloud,
                   COALESCE(SUM(quoted_cost), 0) AS quoted_cost, COALESCE(SUM(unpriced), 0) AS unpriced,
                   COALESCE(SUM(quoted_cost) FILTER (WHERE mapped>0), 0) AS finished_cost,
                   COALESCE(SUM(unpriced) FILTER (WHERE mapped>0), 0) AS finished_unpriced,
                   COALESCE(SUM(pending), 0) AS pending_tokens, COALESCE(SUM(over_budget), 0) AS over_budget,
                   COALESCE(SUM(calls), 0) AS calls, COALESCE(SUM(hits), 0) AS cache_hits,
                   COALESCE(SUM(limited), 0) AS limited, COALESCE(SUM(local), 0) AS local_replies,
                   COALESCE(SUM(errors), 0) AS errors
            FROM dialogs WHERE org=? AND began>=? AND began<? AND stage>0""", scope).fetchone()
        extra = db.execute("""
            SELECT COALESCE(SUM(searches), 0) AS searches, COALESCE(SUM(search_hits), 0) AS search_hits,
                   COALESCE(SUM(later_cost), 0) AS later_cost, COALESCE(SUM(later_unpriced), 0) AS later_unpriced,
                   COALESCE(SUM(later_cloud), 0) AS later_cloud, COALESCE(SUM(later_hits), 0) AS later_hits,
                   COALESCE(SUM(later_tokens), 0) AS after_map_tokens, COALESCE(SUM(later_calls), 0) AS after_map_calls
            FROM dialogs WHERE org=? AND began>=? AND began<?""", scope).fetchone()
        stages, stops, reasons = Counter(), Counter(), Counter()
        for row in db.execute("""
            SELECT stage,reason,(mapped=0 AND (reason<>'' OR last<?)) AS stopped,count(*) AS n
            FROM dialogs WHERE org=? AND began>=? AND began<? AND stage>0 GROUP BY stage,reason,stopped""",
                              (now - IDLE * 60, *scope)):
            for name, _ in STAGES[:row["stage"]]:
                stages[name] += row["n"]
            if row["stopped"]:
                stops[STAGES[row["stage"] - 1][0]] += row["n"]
                reasons[row["reason"] or "unknown"] += row["n"]
        if db.postgres:
            if isinstance(tz, ZoneInfo):
                daily_sql = """
                    SELECT to_char(to_timestamp(began) AT TIME ZONE ?, 'YYYY-MM-DD') AS date, count(*) AS dialogs,
                           count(*) FILTER (WHERE mapped>0) AS maps, COALESCE(SUM(spent), 0)::BIGINT AS tokens
                    FROM dialogs WHERE org=? AND began>=? AND began<? AND stage>0 GROUP BY 1 ORDER BY 1"""
                daily_params = (tz.key, *scope)
            else:
                daily_sql = """
                    SELECT to_char((to_timestamp(began) + (? * interval '1 second')) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
                           count(*) AS dialogs, count(*) FILTER (WHERE mapped>0) AS maps, COALESCE(SUM(spent), 0)::BIGINT AS tokens
                    FROM dialogs WHERE org=? AND began>=? AND began<? AND stage>0 GROUP BY 1 ORDER BY 1"""
                daily_params = (offset_sec, *scope)
        else:
            daily_sql = """
                SELECT date(began, 'unixepoch', ?) AS date, count(*) AS dialogs,
                       count(*) FILTER (WHERE mapped>0) AS maps, COALESCE(SUM(spent), 0) AS tokens
                FROM dialogs WHERE org=? AND began>=? AND began<? AND stage>0 GROUP BY 1 ORDER BY 1"""
            daily_params = (f"{offset_sec:+d} seconds", *scope)
        daily = [dict(row) for row in db.execute(daily_sql, daily_params)]
        for item in db.execute("SELECT * FROM model_hours WHERE org=? AND hour>=?", (partner(), first_hour)):
            if item["hour"] not in hours:
                continue
            bucket = hours[item["hour"]]
            for name in ("calls", "tokens", "errors"):
                bucket[name] += item[name]
            by_task[item["event"]] += item["calls"]
    n, m = sums["dialogs"], sums["maps"]
    dropped = sum(stops.values())
    def ratio(value, size):
        return round(value / size, 4) if size else 0
    rate = settings["rate"]
    def rubles(cost, missing, count=1):
        return round(float(cost) / count, 6) if (rate or cost) and not missing and count else None
    def series(labels, counts):
        return [{"id": name, "label": label, "count": counts[name]} for name, label in labels]
    quoted_cost = float(sums["quoted_cost"])
    finished_cost = float(sums["finished_cost"])
    later_cost = float(extra["later_cost"])
    return {
        "days": days, "timezone": offset_str, "dialogs": n, "maps": m, "conversion": ratio(m, n),
        "start": since.isoformat(), "end": until.isoformat(),
        "interests": sums["interests"], "interest_maps": sums["interest_maps"],
        "interest_conversion": ratio(sums["interest_maps"], sums["interests"]),
        "active": n - m - dropped, "abandoned": dropped, "idle_minutes": IDLE,
        "avg_messages": ratio(sums["messages"], n), "avg_seconds": ratio(float(sums["seconds"]), n),
        **{name: int(sums[name]) for name in ("tokens", "provider_tokens", "estimated_tokens", "cloud_tokens", "finished_cloud",
             "pending_tokens", "over_budget", "calls", "cache_hits", "limited", "local_replies", "errors",
             "map_builds", "built_sessions", "repeat_builds", "unopened", "without_map_tokens", "unpriced")},
        **{name: int(extra[name]) for name in extra.keys() if name != "later_cost"},
        "token_limit": settings["cap"], "price_per_1k": rate, "policy": settings, "editable": not test_hr_session.get(),
        "cost": rubles(quoted_cost, sums["unpriced"]),
        "priced_subtotal": round(quoted_cost, 6),
        "without_map_cost": rubles(quoted_cost - finished_cost, sums["unpriced"] - sums["finished_unpriced"]),
        "after_map_cost": rubles(later_cost, extra["later_unpriced"]),
        "cost_per_map": rubles(finished_cost, sums["finished_unpriced"], m),
        "cost_all_per_map": rubles(quoted_cost, sums["unpriced"], m), "tokens_per_map": ratio(int(sums["tokens"]), m) if m else None,
        "cache_ttl": ttl(), "funnel": series(STAGES, stages), "stops": series(STAGES[:-1], stops),
        "reasons": series(REASONS.items(), reasons), "daily": daily,
        "hourly": list(hours.values()), "tasks": series(TASKS.items(), by_task),
        "benchmark": benchmark(),
    }


def question_prompt(subject, question):
    text = f"Тема: {subject}. Вопрос: {question.text} Примеры: {', '.join(question.examples)}"
    return text + (" Используй простые слова. Задай только один короткий вопрос." if simple_language() else "")


@lru_cache(maxsize=1)
def benchmark():
    """Synthetic replay. Both paths use the same questions and a stub, never the network."""
    from gigachat import SYSTEM
    from interview import Interview, Answer, interview, rank
    from catalogue import BY_ID
    requests = []
    req = Interview()
    for _ in range(7):
        q = interview(req).question
        if not q:
            break
        if q.id != "goal":
            roles = rank(req)[0]
            prompt = question_prompt(BY_ID[roles[0]].title if roles else "Выбор профессии", q)
            history = json.dumps([a.model_dump() for a in req.answers],ensure_ascii=False)
            requests.append((history,prompt,q.text))
        req.answers.append(Answer(id=q.id,question=q.text,text=q.examples[0]))
    trace = requests + requests[-2:]
    def run(compact):
        cache = Cache(512)
        calls = []
        results = []
        for history,prompt,answer in trace:
            key = digest(SYSTEM,prompt)
            value = cache.get(key,300) if compact else None
            if value is None:
                calls.append(SYSTEM + ("" if compact else history) + prompt)
                value = answer
                if compact:
                    cache.put(key,value)
            results.append(value)
        return len(calls),sum(map(len,calls)),results
    before,n0,r0 = run(False)
    after,n1,r1 = run(True)
    return {"before_calls":before,"after_calls":after,"before_chars":n0,"after_chars":n1,
            "turns":len(trace),"same_replies":r0==r1,"repeats":min(2,len(requests)),
            "synthetic":True}
