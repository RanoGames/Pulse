"""Host-independent career plans. Signed client snapshots require no student database."""
from datetime import date
import hashlib
import math
import hmac
from html import escape
import json
import os
import re
import secrets
from pathlib import Path
from identity import signing_key
from typing import Any
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, Response
from pydantic import Field
from starlette.concurrency import run_in_threadpool

import events
import economy
import methodology
import trajectory
from catalogue import BY_ID
from handout import make_pdf
from interview import Interview, Result, Strict, Suggestion, interview, prepare
from trajectory import build_plan, catalog_item

router = APIRouter(prefix="/api/v1", tags=["career"])
SECRET = signing_key()
STUDENT_PDF=Path(__file__).resolve().parents[1]/"study"/"student.pdf"


class Export(Strict):
    plan: dict[str, Any]
    program_id: str | None = Field(default=None, max_length=64)
    track_id: str = Field(max_length=30)
    done: list[str] = Field(default_factory=list, max_length=trajectory.STEP_LIMIT)


# Shared cap for explicit choices, saved progress, job matching and chat context.
# The initial recommendation still contains only the two suggested roles.
DIRECTION_LIMIT = 36


class AddDirection(Export):
    direction_id: str = Field(pattern=r"^[1-9][0-9]?$")


def sign(plan):
    def canonical(v):
        if isinstance(v,dict):
            return {k:canonical(value) for k,value in v.items()}
        if isinstance(v,list):
            return [canonical(value) for value in v]
        if isinstance(v,float):
            if not math.isfinite(v):
                raise HTTPException(422,"Проверь числовые значения в карте.")
            if v.is_integer():
                return int(v)
        return v
    data=json.dumps(canonical(plan), ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hmac.new(SECRET,data.encode(),hashlib.sha256).hexdigest()


def base(request):
    configured=os.environ.get("PULSE_PUBLIC_BASE_URL","").rstrip("/")
    if configured:
        return configured
    host=urlsplit(str(request.base_url))
    if host.hostname in ("localhost","127.0.0.1","::1","testserver"):
        return str(request.base_url).rstrip("/")
    return "http://127.0.0.1:8765"


def resolve(request, data):
    plan=data.plan.copy()
    signature=plan.pop("signature",None)
    if not isinstance(signature,str) or not hmac.compare_digest(signature.encode(),sign(plan).encode()):
        raise HTTPException(409,"Карта устарела. Обнови подбор.")
    track=next((t for t in plan["tracks"] if t["id"]==data.track_id),None)
    if not track or len(set(data.done)) != len(data.done) or set(data.done)-{s["id"] for s in track["steps"]}:
        raise HTTPException(422,"Проверь выбранный трек и шаги.")
    if any(not (live:=catalog_item(s["id"])) or any(s[field]!=live[field] for field in ("title","kind","url"))
           for t in plan["tracks"] for s in (*t["steps"],*t.get("continuation",[]))):
        raise HTTPException(409,"Состав каталога изменился. Обнови подбор.")
    def full_url(path):
        return base(request)+path if path.startswith("/") else path
    return plan,track,full_url


def upcoming(track=None):
    row=events.nearest(track=track)
    if not row:
        return None
    start=date.fromisoformat(row["start"])
    last=date.fromisoformat(row["end"])-events.timedelta(days=1)
    label=(start.strftime("%d.%m")+" – " if start!=last else "")+last.strftime("%d.%m.%Y")
    return {**row,"label":label}


def signed(snapshot):
    # Expand only after the interview and initial prioritisation. All later
    # changes (including a new direction via chat) inherit the signed limit.
    if snapshot.get("stepLimit") == trajectory.STEP_LIMIT:
        for track in snapshot["tracks"]:
            trajectory.extend_track(track)
    # Recalculate from the signed evidence, including for previously saved
    # plans without directionFit. Only the server can issue an updated score.
    if portrait := snapshot.get("portrait"):
        from calibration import direction_fit
        snapshot = {**snapshot, "portrait": {**portrait, "directionFit": direction_fit(portrait)}}
    return {**snapshot, "signature":sign(snapshot)}


async def build_snapshot(payload,request):
    """Build two evidence-backed tracks. No student name, credentials or contacts required."""
    seeds=request.headers.getlist("X-Pulse-Art-Seed")
    if seeds and (len(seeds)!=1 or not re.fullmatch(r"[a-f0-9]{24}",seeds[0])):
        raise HTTPException(422,"Проверь код визуализации профиля.")
    if not payload.answers:
        raise HTTPException(422,"Нужен хотя бы один ответ для подбора.")
    payload=prepare(payload)
    result=interview(payload.model_copy(update={"finish": True}))
    from interview_ai import analyse
    analysis=await analyse(payload,request)
    analysis.select(payload,result)
    snapshot=await run_in_threadpool(build_plan,payload,result)
    if not snapshot["tracks"]:
        raise HTTPException(422,"Пока не удалось подобрать роль. Уточни, чем хочешь заниматься.")
    snapshot["event"]=upcoming()
    snapshot["version"]=1
    from mentor import portrait
    from site_stats import is_guest
    snapshot["portrait"]=portrait(payload,inferred=analysis.inferred)
    analysis.apply(snapshot["portrait"])
    if is_guest() and not payload.minor:
        # A guest has not declared their age or consented to data transfer.
        snapshot["portrait"].pop("minor", None)
    snapshot["portrait"]["artSeed"]=seeds[0] if seeds else secrets.token_hex(12)
    decorate(snapshot,snapshot["portrait"])
    await request.app.state.coach.personalize(payload,snapshot)
    if analysis.status=="used":
        snapshot["engine"]="gigachat"
    return snapshot


def decorate(snapshot,portrait_data):
    from mentor import FACULTY, school
    from catalogue import BY_ID
    for track in snapshot["tracks"]:
        track["event"]=upcoming(track)
        if track["event"]:
            track["event_reason"]=["По направлению","По навыкам","Общее расписание"][events.match(track["event"],track)]
        track["gaps"]=[s["name"] for s in track["skills"] if s["status"]=="Нет материала"]
        if portrait_data.get("grade"):
            track["school_area"]=FACULTY.get(BY_ID[int(track["id"])].group,track["title"])
            track["school"]=school(track)


@router.post("/plan")
async def plan(payload: Interview,request:Request):
    lengths = request.headers.getlist("X-Pulse-Steps")
    if lengths and lengths not in (["3"], [str(trajectory.STEP_LIMIT)]):
        raise HTTPException(422, "Выбери план из 3 или 10 шагов.")
    snapshot = await build_snapshot(payload,request)
    if lengths == [str(trajectory.STEP_LIMIT)]:
        snapshot["stepLimit"] = trajectory.STEP_LIMIT
    result=signed(snapshot)
    economy.proposed(result["portrait"]["artSeed"],payload.answers)
    return result


@router.post("/plan/extend")
def extend(data: Export, request: Request):
    """Opt in a previously signed map without changing any existing step IDs."""
    snapshot, _, _ = resolve(request, data)
    if snapshot.get("stepLimit") == trajectory.STEP_LIMIT:
        return {"plan": data.plan}
    snapshot["stepLimit"] = trajectory.STEP_LIMIT
    snapshot["version"] = snapshot.get("version", 1) + 1
    for track in snapshot["tracks"]:
        old_count = len(track["steps"])
        trajectory.extend_track(track)
        if track.get("hours") and not track.get("paused") and len(track["steps"]) > old_count:
            # Keep all old due dates. Begin the new group after the current
            # schedule, even when a student returns after a long break.
            hours = track["hours"]
            original = track["steps"][:old_count]
            last = max([events.today() - events.timedelta(days=1)] +
                       [date.fromisoformat(s["due"]) for s in original if s.get("due")])
            week = max((s.get("week", 0) for s in original), default=0)
            for i, step in enumerate(track["steps"][old_count:]):
                block = 1 + i // hours
                step.update(week=week + block, due=(last + events.timedelta(weeks=block)).isoformat())
    return {"plan": signed(snapshot)}


def _available_directions(policy):
    for role in BY_ID.values():
        key = str(role.id)
        if (key in trajectory.ROLES and key in trajectory.MATCHES
                and not policy["paths"].get(key, {}).get("archived")):
            yield key, role


@router.get("/plan/directions")
def directions(school: bool = False):
    """Only roles with real requirements and editorial practice tasks."""
    catalog = []
    for key, role in _available_directions(methodology.read_optional()):
        skills = methodology.choices(key)
        if school and key in trajectory.SCHOOL_SEQUENCE:
            skills = [trajectory.PRACTICE[k]["name"] for k in trajectory.SCHOOL_SEQUENCE[key]]
        catalog.append({"id": key, "title": role.title, "skills": skills})
    return {"directions": catalog, "limit": DIRECTION_LIMIT}


@router.post("/plan/add-direction")
def add_direction(data: AddDirection, request: Request):
    """Append one explicit choice. Never regenerate or reorder a student's existing work."""
    snapshot, _, _ = resolve(request, data)
    tracks = snapshot["tracks"]
    key = data.direction_id
    if any(t["id"] == key for t in tracks):
        raise HTTPException(409, "Направление уже есть в твоей карте.")
    if len(tracks) >= DIRECTION_LIMIT:
        raise HTTPException(409, f"В карте уже {DIRECTION_LIMIT} направлений.")
    policy = methodology.read_optional()
    role = dict(_available_directions(policy)).get(key)
    if not role:
        raise HTTPException(422, "Выбери доступное направление из каталога.")
    # The client cannot provide a new age, curriculum, skill claims or URLs.
    portrait = snapshot.get("portrait", {})
    req = Interview(education={"year": portrait.get("grade") or ""},
                    minor=portrait.get("minor", False), tests=portrait.get("tests") or None, finish=True)
    choice = Suggestion(id=key, title=role.title, why="Здесь ты будешь " + role.work + ".", next=role.step)
    new = build_plan(req, Result(roles=[choice]))
    decorate(new, portrait)
    track = new["tracks"][0]
    track.update(added=True, methodVersion=policy["version"], advice=track["next"])
    methodology.apply(track, school=bool(portrait.get("grade")), policy=policy)
    tracks.append(track)
    snapshot["version"] = snapshot.get("version", 1) + 1
    return {"plan": signed(snapshot)}


@router.post("/exports/map.pdf",response_class=Response,responses={200:{"content":{"application/pdf":{}}}})
def handout(data:Export,request:Request):
    """Return the same plan, both hypotheses and the original source annotations."""
    snapshot,track,url=resolve(request,data)
    if data.program_id:
        snapshot["admission"]=admission_choice(track,data.program_id)
    document=make_pdf(snapshot,track["id"],data.done,url,catalog_item)
    return Response(document,media_type="application/pdf",headers={
        "Content-Disposition":'attachment; filename="pulse-map.pdf"', "Cache-Control":"no-store"})


def admission_choice(track,program_id):
    from admission_catalog import selected_program
    chosen=selected_program(track,program_id) if track.get("school_area") else None
    if not chosen:
        raise HTTPException(422,"Выбери программу заново в разделе «Вузы».")
    return chosen


def calendar_data(data:Export,request:Request):
    snapshot,track,url=resolve(request,data)
    ev=track.get("event",snapshot["event"])
    if not ev or ev!=upcoming(track if "event" in track else None):
        raise HTTPException(409,"Расписание изменилось. Обнови карту.")
    return ev,track,url


@router.post("/exports/calendar-links")
def web_calendar(data:Export,request:Request):
    """Prefilled calendar drafts using the same signed plan as the iCalendar export."""
    ev,track,url=calendar_data(data,request)
    return events.calendar_links(ev,track,url,data.done)


@router.post("/exports/next.ics",response_class=Response,responses={200:{"content":{"text/calendar":{}}}})
def calendar(data:Export,request:Request):
    """Export the nearest verified date and the steps in the selected order."""
    ev,track,url=calendar_data(data,request)
    return Response(events.make_calendar(ev,track,url,data.done),media_type="text/calendar; charset=utf-8",headers={
        "Content-Disposition":'attachment; filename="pulse-next.ics"', "Cache-Control":"no-store"})


@router.get("/events/nearest")
def nearest():
    return {"event":upcoming()}


@router.get("/guide.pdf")
def guide():
    return FileResponse(STUDENT_PDF,media_type="application/pdf")


@router.get("/catalog/{item_id}")
def card(item_id:str,request:Request):
    row=catalog_item(item_id)
    if row is None:
        raise HTTPException(404,"Записи нет в каталоге.")
    if "text/html" not in request.headers.get("accept",""):
        return row
    e={k:escape(v) for k,v in row.items()}
    return HTMLResponse(f"""<!doctype html><html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e["title"]} · Пульс</title><link rel="icon" href="/mark.svg">
<style>body{{margin:0;color:#142621;font:18px/1.6 Arial,sans-serif}}main{{max-width:740px;margin:6vh auto;padding:0 6vw}}
strong{{color:#087745;font-weight:600}}h1{{line-height:1.13;font-size:clamp(29px,4.4vw,47px);letter-spacing:-.04em}}
p{{overflow-wrap:anywhere;white-space:pre-line}}footer{{border-top:1px solid #dce4df;margin-top:3em;padding-top:1em;font-size:14px;color:#51655c}}
</style></head><body><main><strong>Пульс　 /　 {e["kind"]}　 /　 Аннотация</strong>
<h1>{e["title"]}</h1><p>{e["description"]}</p><footer>{e["source"]}<br>
Выгрузка содержит описание материала. Ссылки на полную версию в ней нет.</footer></main></body></html>""")
