"""One-minute resource and traffic history. No account IDs, paths, requests or addresses."""
import asyncio
from collections import defaultdict
from contextlib import asynccontextmanager
from dataclasses import dataclass
import logging
from pathlib import Path
import time

from fastapi import APIRouter, Depends, HTTPException
from starlette.concurrency import run_in_threadpool

from cabinet import no_store
from cabinet_store import DB_ERRORS
from method_api import editor
from site_stats import _prune, _store

router = APIRouter(prefix="/api/v1/method", dependencies=[Depends(editor),Depends(no_store)])
_PERIOD = {60:60, 1440:900, 10080:3600}
_SCHEMA = """CREATE TABLE IF NOT EXISTS pulse_load (
    stamp BIGINT PRIMARY KEY, ticks INTEGER NOT NULL,
    cpu_sum DOUBLE PRECISION NOT NULL, cpu_n INTEGER NOT NULL,
    ram_sum DOUBLE PRECISION NOT NULL, ram_total DOUBLE PRECISION NOT NULL,
    ram_n INTEGER NOT NULL, active INTEGER NOT NULL, visits INTEGER NOT NULL,
    requests INTEGER NOT NULL, actions INTEGER NOT NULL, errors INTEGER NOT NULL,
    ai INTEGER NOT NULL, elapsed BIGINT NOT NULL, peak BIGINT NOT NULL)"""


@dataclass
class Work:
    requests: int = 0
    actions: int = 0
    errors: int = 0
    ai: int = 0
    elapsed: int = 0
    peak: int = 0

    def add(self, item):
        self.requests += item.requests
        self.actions += item.actions
        self.errors += item.errors
        self.ai += item.ai
        self.elapsed += item.elapsed
        self.peak = max(self.peak, item.peak)


class Traffic:
    def __init__(self):
        self.pending = defaultdict(Work)

    def record(self, method, path, status, seconds, generated):
        # Keep these counters on the event loop. No per-request DB I/O or identifiers.
        if (not path.startswith("/api/") or path in ("/api/health","/api/v1/visits","/api/v1/ai/allowance")
                or path.startswith("/api/v1/method")):
            return
        minute = int(time.time())//60*60
        row = self.pending[minute]
        row.requests += 1
        if method in ("POST","PUT","PATCH","DELETE") and path not in (
            "/api/v1/cabinet/streak","/api/v1/cabinet/game","/api/v1/cabinet/versions",
            "/api/v1/economy/exit","/api/v1/economy/choices","/api/v1/economy/map",
        ):
            row.actions += 1
        row.errors += int(status >= 500)
        row.ai += int(generated)
        ms = round(seconds*1000)
        row.elapsed += ms
        row.peak = max(row.peak,ms)

    async def flush(self, now, resources):
        batch, self.pending = self.pending, defaultdict(Work)
        try:
            await run_in_threadpool(_persist,now,batch,resources)
        except Exception:
            # Telemetry must not degrade the site or grow unbounded during a DB outage.
            for at, row in batch.items():
                if at >= now-3600:
                    self.pending[at].add(row)
            logging.warning("Не удалось записать замер нагрузки Пульса.")


def _resources(previous=None, proc=Path("/proc")):
    # Linux host counters, including other workloads running on the same host.
    tick = cpu = used = total = None
    try:
        with (proc/"stat").open(encoding="ascii") as file:
            values = [int(x) for x in file.readline().split()[1:9]]
        tick = (sum(values),values[3]+values[4])
        if previous and tick[0]>previous[0]:
            busy = 1-(tick[1]-previous[1])/(tick[0]-previous[0])
            cpu = max(0,min(100,100*busy))
    except (OSError,ValueError,IndexError):
        pass
    try:
        mem = {p[0]:int(p[1]) for line in (proc/"meminfo").read_text(encoding="ascii").splitlines()
               if (p:=line.split()) and p[0] in ("MemTotal:","MemAvailable:")}
        if mem["MemTotal:"]>0 and 0<=mem["MemAvailable:"]<=mem["MemTotal:"]:
            total = mem["MemTotal:"]/1048576
            used = total-mem["MemAvailable:"]/1048576
    except (OSError,ValueError,KeyError,IndexError):
        pass
    return tick, (cpu,used,total)


def _prepare(db):
    if db.postgres:
        if db.execute("SELECT to_regclass('pulse_load') AS name").fetchone()["name"]:
            return
        db.execute("SELECT pg_advisory_xact_lock(83891253)")
    db.execute(_SCHEMA)
    db.execute("CREATE INDEX IF NOT EXISTS pulse_visits_active ON pulse_site_visits(last_seen)")


def _persist(now, batch, resources):
    minute = now//60*60
    with _store() as db:
        _prepare(db)
        if minute%3600 == 0:
            _prune(db,now)
        db.execute("DELETE FROM pulse_load WHERE stamp<?", (minute-30*86400,))
        active = db.execute("SELECT count(*) AS n FROM pulse_site_visits WHERE last_seen>?",(now-60,)).fetchone()["n"]
        for stamp in sorted(set(batch)|{minute}):
            row = batch.get(stamp,Work())
            current = stamp==minute
            cpu,used,total = resources if current else (None,None,None)
            visits = db.execute("""SELECT count(*) AS n FROM pulse_site_visits
                WHERE began>=? AND began<?""",(stamp,stamp+60)).fetchone()["n"]
            db.execute("""INSERT INTO pulse_load
                (stamp,ticks,cpu_sum,cpu_n,ram_sum,ram_total,ram_n,active,visits,requests,actions,errors,ai,elapsed,peak)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(stamp) DO UPDATE SET
                ticks=pulse_load.ticks+excluded.ticks,
                cpu_sum=pulse_load.cpu_sum+excluded.cpu_sum,cpu_n=pulse_load.cpu_n+excluded.cpu_n,
                ram_sum=pulse_load.ram_sum+excluded.ram_sum,ram_total=pulse_load.ram_total+excluded.ram_total,
                ram_n=pulse_load.ram_n+excluded.ram_n,
                active=CASE WHEN excluded.active>pulse_load.active THEN excluded.active ELSE pulse_load.active END,
                visits=excluded.visits, requests=pulse_load.requests+excluded.requests,
                actions=pulse_load.actions+excluded.actions, errors=pulse_load.errors+excluded.errors,
                ai=pulse_load.ai+excluded.ai, elapsed=pulse_load.elapsed+excluded.elapsed,
                peak=CASE WHEN excluded.peak>pulse_load.peak THEN excluded.peak ELSE pulse_load.peak END""",
                (stamp,int(current),cpu or 0,int(cpu is not None),used or 0,total or 0,int(total is not None),
                 active if current else 0,visits,row.requests,row.actions,row.errors,row.ai,row.elapsed,row.peak))


@asynccontextmanager
async def lifespan(app):
    traffic = Traffic()
    app.state.traffic = traffic
    stop = asyncio.Event()

    async def collect():
        tick,_ = await run_in_threadpool(_resources)
        while not stop.is_set():
            try:
                await asyncio.wait_for(stop.wait(),timeout=10)
            except asyncio.TimeoutError:
                pass
            if stop.is_set() and not traffic.pending:
                break
            tick,resources = await run_in_threadpool(_resources,tick)
            await traffic.flush(int(time.time()),resources)

    worker = asyncio.create_task(collect())
    try:
        yield
    finally:
        stop.set()
        await worker
        app.state.traffic = None


def _report(minutes, end):
    step = _PERIOD[minutes]
    end = end//step*step
    start = end-minutes*60+step
    with _store() as db:
        _prepare(db)
        rows = db.execute("""SELECT (stamp/?)*? AS bucket,sum(cpu_sum) AS cpu,sum(cpu_n) AS nc,
            sum(ram_sum) AS ram,sum(ram_total) AS capacity,sum(ram_n) AS nr,max(active) AS active,
            sum(visits) AS visits,sum(requests) AS requests,sum(actions) AS actions,sum(errors) AS errors,
            sum(ai) AS ai,sum(elapsed) AS elapsed,max(peak) AS peak
            FROM pulse_load WHERE stamp>=? AND stamp<? GROUP BY 1 ORDER BY 1""",
            (step,step,start,end+step)).fetchall()
    points = []
    for r in rows:
        points.append(dict(at=int(r["bucket"]),
            cpu=round(r["cpu"]/r["nc"],1) if r["nc"] else None,
            ram=round(100*r["ram"]/r["capacity"],1) if r["capacity"] else None,
            ram_gb=round(r["ram"]/r["nr"],2) if r["nr"] else None,
            total_gb=round(r["capacity"]/r["nr"],2) if r["nr"] else None,
            avg_ms=round(r["elapsed"]/r["requests"]) if r["requests"] else 0,
            peak_ms=r["peak"],**{k:int(r[k]) for k in ("active","requests","actions","errors","ai","visits")}))
    return {"rows":points,"step":step,"end":end}


@router.get("/load")
def report(minutes:int=60,end:int|None=None):
    now = int(time.time())
    if minutes not in _PERIOD or end is not None and not now-31*86400<=end<=now+3600:
        raise HTTPException(422,"Проверь период нагрузки.")
    try:
        return _report(minutes,end if end is not None else now)
    except DB_ERRORS:
        raise HTTPException(503,"История нагрузки временно недоступна.") from None
