"""One-use, account-bound checks for signed study materials."""
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, StrictInt, StrictStr

from cabinet import account, no_store, student
from cabinet_store import archive, latest, test_hr_session
from interview import Strict
from skill_lab_bank import ROLE
from streaks import _history, credit, today
from student_auth import LegacyOwner
from study_steps import EXERCISES
from trajectory import PRACTICE


router = APIRouter(prefix="/api/v1/cabinet/step-checks", tags=["progress"], dependencies=[Depends(no_store)])
WINDOW = 300
TTL = 600


class Start(Strict):
    track: StrictStr = Field(pattern=r"^[1-9][0-9]?$")
    step: StrictStr = Field(pattern=r"^dev-[0-9]{1,12}$")
    signature: StrictStr = Field(min_length=1, max_length=128)


class Answer(Start):
    challenge: StrictStr = Field(pattern=r"^[A-Za-z0-9_-]{32}$")
    answers: list[StrictInt] = Field(min_length=3, max_length=3)


def _track(user, key):
    j = latest(user) or {}
    return next((t for t in j.get("plan", {}).get("tracks", []) if t["id"] == key), None)


def marks(user, key):
    confirmed = dict(user.get("verified_steps", {}).get(key, {}))
    if (latest(user) or {}).get("selected") == key:
        # Legacy integration receipts belong to the selected map only.
        confirmed.update({k: v for k, v in user.get("progress_sources", {}).items() if v == "partner"})
    return confirmed


def retain_receipts(user):
    key = (latest(user) or {}).get("selected")
    if key and "partner" in user.get("progress_sources", {}).values():
        user.setdefault("verified_steps", {})[key] = marks(user, key)


def confirm_step(user, track, step, source):
    if source not in ("quiz", "partner"):
        raise ValueError("Unknown evidence")
    old = marks(user, track).get(step)
    user.setdefault("verified_steps", {}).setdefault(track, {})[step] = old or source
    if not old:
        credit(user)
    return not old


def study_marks(user):
    verified, scenes = {}, {}
    j = latest(user)
    if j:
        _, _, earned = _history(user, today())
        for track in j["plan"]["tracks"]:
            key = track["id"]
            valid = marks(user, key)
            steps = [s["id"] for s in track["steps"] if s["id"] in valid]
            indexes = [i for i in range(len(track.get("scene", ()))) if f"{key}/{i}" in earned]
            if steps:
                verified[key] = steps
            if indexes:
                scenes[key] = indexes
    return {"verified": verified, "scenes": scenes}


def question_bank(track, step):
    """Build three checks from editorial content. Shuffle only on issue."""
    task = step["description"]
    others = dict.fromkeys([s["description"] for s in track["steps"]] +
                           [description for _, description in EXERCISES.values()])
    others.pop(task, None)
    alternatives = sorted(others, key=lambda x: abs(len(task) - len(x)))[:3]
    cases = {case["name"]: case for case in PRACTICE.values()}
    case = cases.get(step["skill"])
    if case is None:
        row = int(step["id"][4:])
        case = next((c for c in cases.values() if row in c["rows"]), None)
        if case is None:
            related = [cases[s["skill"]] for s in track["steps"] if s["skill"] in cases]
            case = (related[row % len(related)] if related else next(iter(cases.values())))
    options = sorted(case["choices"], key=lambda c: not c["correct"])
    prompt, good, bad, _ = ROLE[int(track["id"])]
    return [(f'Какое задание относится к шагу «{step["title"]}»?', [task, *alternatives]),
            (case["prompt"], [c["text"] for c in options]), (prompt, [good, bad])]


def _student(db, owner):
    if isinstance(owner, LegacyOwner) or test_hr_session.get():
        raise HTTPException(403, "Войди по логину и паролю для проверки.")
    user = account(db, owner)
    if not user.get("login"):
        raise HTTPException(401, "Войди снова.")
    return user


def _current(user, data):
    j = latest(user)
    track = _track(user, data.track)
    if not track or j["plan"]["signature"] != data.signature:
        raise HTTPException(409, "Карта изменилась. Открой актуальную версию.")
    step = next((s for s in track["steps"] if s["id"] == data.step), None)
    if not step or data.step not in j["done"].get(data.track, []):
        raise HTTPException(409, "Сначала отметь шаг и сохрани карту.")
    if data.step in marks(user, data.track):
        raise HTTPException(409, "Этот шаг уже подтверждён.")
    return track, step


@router.get("")
def status(track: str, owner: str = Depends(student)):
    with archive(write=False) as db:
        user = _student(db, owner)
        current = _track(user, track)
        if not current:
            return {"verified": {}, "available": []}
        ids = {s["id"] for s in current["steps"]}
        return {"verified": {k: v for k, v in marks(user, track).items() if k in ids},
                "available": [k for k in latest(user)["done"].get(track, []) if k in ids]}


def _limits(user, key, now):
    state = user.setdefault("check_attempts", {})
    state["issued"] = [t for t in state.get("issued", []) if t > now - WINDOW]
    state["wrong"] = [[k, t] for k, t in state.get("wrong", []) if t > now - WINDOW]
    if sum(k == key for k, _ in state["wrong"]) >= 3:
        raise HTTPException(429, "Три неудачные попытки. Повтори материал и попробуй через 5 минут.")
    state["active"] = [a for a in state.get("active", []) if a["until"] > now]
    return state


@router.post("/start")
def start(data: Start, owner: str = Depends(student)):
    with archive() as db:
        user = _student(db, owner)
        track, step = _current(user, data)
        now = int(time.time())
        key = data.track + "/" + data.step
        state = _limits(user, key, now)
        if len(state["issued"]) >= 30:
            raise HTTPException(429, "Слишком много проверок. Попробуй через 5 минут.")
        token = secrets.token_urlsafe(24)
        questions, right = [], []
        for prompt, options in question_bank(track, step):
            order = list(range(len(options)))
            secrets.SystemRandom().shuffle(order)
            questions.append({"prompt": prompt, "options": [options[i] for i in order]})
            right.append(order.index(0))
        state["issued"].append(now)
        active = [a for a in state["active"] if a["key"] != key]
        state["active"] = [*active[-2:], {"key": key, "signature": data.signature, "token": token,
                                        "until": now + TTL, "right": right}]
        db.put_private(owner, user)
        return {"challenge": token, "questions": questions}


@router.post("/answer")
def answer(data: Answer, owner: str = Depends(student)):
    with archive() as db:
        user = _student(db, owner)
        _current(user, data)
        now = int(time.time())
        key = data.track + "/" + data.step
        state = _limits(user, key, now)
        attempt = next((a for a in state["active"] if a["key"] == key and a["signature"] == data.signature
                        and secrets.compare_digest(a["token"], data.challenge)), None)
        if not attempt:
            raise HTTPException(409, "Проверка уже пройдена или устарела. Начни заново.")
        state["active"].remove(attempt)
        passed = data.answers == attempt["right"]
        if passed:
            confirm_step(user, data.track, data.step, "quiz")
        else:
            state["wrong"].append([key, now])
        db.put_private(owner, user)
        return {"passed": passed, "feedback": ("Шаг подтверждён." if passed else
                "Есть ошибка. Повтори материал и попробуй ещё раз.")}
