"""Private, server-checked game progress. Never an input to the public score."""
import json
from pathlib import Path
import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, StrictInt, StringConstraints, field_validator

from cabinet import Planet, account, no_store, student
from cabinet_store import archive, test_hr_session
from game_python import check_lesson
from streaks import credit
from student_auth import LegacyOwner


router = APIRouter(prefix="/api/v1/cabinet", tags=["progress"], dependencies=[Depends(no_store)])
# Generated from the game's decks by node scripts/export-game-tasks.mjs.
TASKS = json.loads((Path(__file__).parent / "data/game_tasks.json").read_text(encoding="utf-8"))
Track = Annotated[str, StringConstraints(strict=True, strip_whitespace=False, pattern=r"^(?:[1-9]|[12][0-9]|3[0-6])$")]
Answer = Annotated[str, StringConstraints(strict=True, strip_whitespace=False, min_length=1, max_length=1500)]


class Mission(Planet):
    track: Track
    id: Annotated[StrictInt, Field(ge=1, le=10)]
    answers: list[Answer] = Field(min_length=1, max_length=36, repr=False)

    @field_validator("answers")
    @classmethod
    def bounded(cls, values):
        if sum(map(len, values)) > 1500 or any(not v.strip() for v in values):
            raise ValueError("Проверь длину ответа.")
        return values


def _normal(text):
    return " ".join(text.lower().replace("ё", "е").split())


def _number(value, target):
    text = value.strip().replace(",", ".").replace("−", "-")
    return (re.fullmatch(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)", text) is not None
            and abs(float(text) - float(target)) <= 1e-8)


def _correct(data):
    values = data.answers
    if data.track == "14":
        return len(values) == 1 and check_lesson(data.id, values[0])
    task = TASKS[data.track][data.id - 1]
    kind, answers = task["kind"], task["answers"]
    if len(answers) != len(values):
        return False
    if kind == "write":
        text = _normal(values[0])
        return (len(values[0]) <= 700 and len(set(re.findall(r"[^\W_]+", text))) >= 2
                and all(any(_normal(term) in text for term in group) for group in task["groups"]))
    if kind in ("pick", "grid"):
        return sorted(values) == sorted(answers)
    if kind in ("number", "tune"):
        return all(_number(value, target) for value, target in zip(values, answers))
    return kind in ("order", "match", "slots") and values == answers


def record_practice(user: dict, track: str, exercise: str) -> bool:
    """Called by the grader under the account lock. The caller persists the user."""
    if (not user.get("login") or (track != "14" and track not in TASKS)
            or not re.fullmatch(r"(?:lab|interview)-[0-5]|quiz-[0-2]", exercise)):
        return False
    practice = user.setdefault("game", {}).setdefault("practice", {})
    previous = practice.get(track, [])
    if exercise in previous:
        return False
    practice[track] = sorted([*previous, exercise])
    return True


def _registered(owner: str = Depends(student)):
    if isinstance(owner, LegacyOwner) or test_hr_session.get():
        raise HTTPException(403, "Войди по логину и паролю для синхронизации.")
    return owner


def _student(db, owner):
    user = account(db, owner)
    if not user.get("login"):
        raise HTTPException(401, "Войди снова.")
    if not user.get("planet_seed"):
        raise HTTPException(409, "Сначала открой свою планету.")
    return user


def _state(user):
    from step_checks import study_marks

    game = user.get("game", {})
    cities = game.get("cities", {})
    # A fixed answer has a canonical transcript. Derive it without adding it
    # to every account, preserving old journal entries verbatim. Free text
    # and Python submissions are used only during grading.
    journals = {track: dict(entries) for track, entries in game.get("journals", {}).items()}
    for track, level in cities.items():
        for i, task in enumerate(TASKS.get(track, [])[:level]):
            if "note" in task:
                journals.setdefault(track, {}).setdefault(str(i), task["note"])
    return {"planet_seed": user["planet_seed"],
            "map_version": user["versions"][0]["version"] if user["versions"] else 0,
            "cities": cities, "practice": game.get("practice", {}), "journals": journals,
            **study_marks(user)}


@router.get("/game")
def read_game(owner: str = Depends(_registered)):
    with archive(write=False) as db:
        return _state(_student(db, owner))


@router.post("/game")
def solve_mission(data: Mission, owner: str = Depends(_registered)):
    # Grade outside the write transaction. Recheck ownership, planet and the
    # next unlocked mission under the same row lock as the calendar update.
    correct = _correct(data)
    with archive() as db:
        user = _student(db, owner)
        if user["planet_seed"] != data.planet_seed:
            raise HTTPException(409, "Планета изменилась. Открой свой профиль заново.")
        cities = user.setdefault("game", {}).setdefault("cities", {})
        level = cities.get(data.track, 0)
        if data.id > level + 1:
            raise HTTPException(409, "Сначала пройди предыдущее задание.")
        if not correct:
            raise HTTPException(422, "Решение не прошло проверку. Проверь ответ и попробуй снова.")
        if data.id == level + 1:
            cities[data.track] = data.id
            credit(user)
            db.put_private(owner, user)
        return _state(user)
