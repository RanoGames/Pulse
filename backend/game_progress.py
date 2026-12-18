"""Private, monotonic city and practice saves. Never an input to the public score."""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, StrictInt, StringConstraints

from cabinet import Planet, account, no_store, student
from cabinet_store import archive, test_hr_session
from interview import Strict
from streaks import credit
from student_auth import LegacyOwner


router = APIRouter(prefix="/api/v1/cabinet", tags=["progress"], dependencies=[Depends(no_store)])
Track = Annotated[str, StringConstraints(strict=True, pattern=r"^(?:[1-9]|[12][0-9]|3[0-6])$")]
Level = Annotated[StrictInt, Field(ge=0, le=10)]
Exercise = Annotated[str, StringConstraints(strict=True, pattern=r"^(?:(?:lab|interview)-[0-5]|quiz-[0-2])$")]
Stage = Annotated[str, StringConstraints(strict=True, pattern=r"^[0-9]$")]
Note = Annotated[str, StringConstraints(strict=True, min_length=1, max_length=900,
                                      pattern=r"^[^\x00-\x09\x0b-\x1f\x7f]+$")]


class Mission(Strict):
    track: Track
    kind: Literal["city"]
    id: Annotated[StrictInt, Field(ge=1, le=10)]


class Game(Planet):
    cities: dict[Track, Level]
    practice: dict[Track, Annotated[list[Exercise], Field(max_length=15)]]
    journals: dict[Track, dict[Stage, Note]]
    active: Mission | None = None


def _student(db, owner):
    if isinstance(owner, LegacyOwner) or test_hr_session.get():
        raise HTTPException(403, "Войди по логину и паролю для синхронизации.")
    user = account(db, owner)
    if not user.get("login"):
        raise HTTPException(401, "Войди снова.")
    if not user.get("planet_seed"):
        raise HTTPException(409, "Сначала открой свою планету.")
    return user


def _state(user):
    return {"planet_seed": user["planet_seed"],
            "map_version": user["versions"][0]["version"] if user["versions"] else 0,
            **user.get("game", {"cities": {}, "practice": {}, "journals": {}})}


@router.get("/game")
def read_game(owner: str = Depends(student)):
    with archive(write=False) as db:
        return _state(_student(db, owner))


@router.post("/game")
def save_game(data: Game, owner: str = Depends(student)):
    # Take the account row lock before merging, including concurrent offline replays.
    with archive() as db:
        user = _student(db, owner)
        if user["planet_seed"] != data.planet_seed:
            raise HTTPException(409, "Планета изменилась. Открой свой профиль заново.")
        state = _state(user)
        cities, practice, journals = state["cities"], state["practice"], state["journals"]
        changed = False
        for track, level in data.cities.items():
            if level > cities.get(track, 0):
                # Importing a save, replaying an old sync or jumping straight
                # to a later chapter does not count as today's activity.
                active = data.active
                if active and active.track == track and active.id == level == cities.get(track, 0) + 1:
                    credit(user)
                cities[track] = level
                changed = True
        for track, exercises in data.practice.items():
            before = practice.get(track, [])
            merged = sorted(set(before).union(exercises))
            if merged != before:
                practice[track] = merged
                changed = True
        for track, notes in data.journals.items():
            for stage, text in notes.items():
                if track == "14" or int(stage) >= cities.get(track, 0):
                    raise HTTPException(422, "Можно сохранить только пройденные этапы с журналом.")
                log = journals.setdefault(track, {})
                if stage not in log:
                    log[stage] = text
                    changed = True
        if changed:
            user["game"] = dict(cities=cities, practice=practice, journals=journals)
            db.put(owner, user)
        return state
