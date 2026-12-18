"""Private learning calendar. Only server-observed actions can add a day."""
from datetime import date, datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, StringConstraints, field_validator

from cabinet import Planet, account, no_store, student
from cabinet_store import DB_ERRORS, archive, test_hr_session
from student_auth import SESSION_PREFIX, resolve


ZONE = timezone(timedelta(hours=5))
# Never turn a future day submitted before the changeover into a valid
# entry simply because the student visits again months later.
LEGACY_END = date(2026, 12, 18)
FREEZES = 5


router = APIRouter(prefix="/api/v1/cabinet", tags=["progress"], dependencies=[Depends(no_store)])
Day = Annotated[str, StringConstraints(strict=True, pattern=r"^\d{4}-\d{2}-\d{2}$")]
Step = Annotated[str, StringConstraints(strict=True, pattern=r"^[1-9][0-9]?/dev-[0-9]{1,12}$")]
MAX_DAYS, MAX_STEPS = 36525, 4096


class Calendar(Planet):
    days: list[Day] = Field(max_length=MAX_DAYS)
    steps: list[Step] = Field(max_length=MAX_STEPS)

    @field_validator("days")
    @classmethod
    def calendar_days(cls, values):
        latest = today()
        if any(date.fromisoformat(value) > latest for value in values):
            raise ValueError("Недопустимая дата занятия.")
        return values


def today():
    return datetime.now(ZONE).date()


def _day(stamp):
    value = datetime.fromisoformat(stamp)
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(ZONE).date()


def _milestones(journey):
    steps, scenes = set(), set()
    for track in journey["plan"]["tracks"]:
        key = track["id"]
        done = set(journey.get("done", {}).get(key, []))
        steps.update(key + "/" + s["id"] for s in track["steps"] if s["id"] in done)
        answers = journey.get("played", {}).get(key, [])
        for i, (scene, answer) in enumerate(zip(track.get("scene", ()), answers)):
            options = scene["choices"]
            if 0 <= answer < len(options) and options[answer]["correct"]:
                scenes.add(f"{key}/{i}")
    return steps, scenes


def _history(user, now):
    first = _day(user["created"])
    if "study_calendar" in user:
        saved = user["study_calendar"]
        return ({day for day in saved["days"] if first.isoformat() <= day <= now.isoformat()},
                set(saved["steps"]), set(saved["scenes"]))

    # Leave the untrusted v1 log intact, outside the public profile. GET is
    # read-only. The first server-side save freezes the migrated history.
    last = min(now, LEGACY_END)
    legacy = {date.fromisoformat(day) for day in user.get("streak", {}).get("days", [])}
    # The old UI used the device time zone. Drop boundary dates, but don't
    # invalidate a complete history for a one-day time-zone difference.
    suspect = any((first-day).days > 1 or (day-last).days > 1 for day in legacy)
    days = {day.isoformat() for day in legacy if first <= day <= last}
    steps, scenes, confirmed = set(), set(), set()
    for index, version in enumerate(reversed(user["versions"])):
        done, correct = _milestones(version["journey"])
        # If earlier versions were rotated out, the oldest remaining map
        # is a baseline rather than evidence of a completion on that day.
        if (index or version["version"] == 1) and (done - steps or correct - scenes):
            confirmed.add(_day(version["when"]).isoformat())
        steps.update(done)
        scenes.update(correct)
    if suspect:
        days.intersection_update(confirmed)
    return days, steps, scenes


def _save(user, days, steps, scenes):
    user["study_calendar"] = {"days": sorted(days), "steps": sorted(steps), "scenes": sorted(scenes)}


def credit(user):
    """Call under the account lock after validating an actual exercise."""
    now = today()
    days, steps, scenes = _history(user, now)
    if now.isoformat() in days:
        return False
    days.add(now.isoformat())
    _save(user, days, steps, scenes)
    return True


def credit_session(request, track, exercises):
    """Optional session on practice routes. A demo never updates a student."""
    values = request.headers.getlist("Authorization")
    scheme, _, token = (values[0] if len(values) == 1 else "").partition(" ")
    if (test_hr_session.get() or request.headers.get("X-Pulse-Practice", "").lower() == "demo"
            or scheme.lower() != "bearer"
            or not token.startswith(SESSION_PREFIX) or len(token) > 256):
        return False
    try:
        owner = resolve(token)
        with archive() as db:
            user = account(db, owner)
            from game_progress import record_practice
            if any([record_practice(user, track, item) for item in exercises]):
                credit(user)
                db.put_private(owner, user)
                return True
    except (HTTPException, *DB_ERRORS):
        # A session may expire while an exercise is being graded.
        pass
    return False


def credit_journey(user, journey):
    """The caller holds the lock and has validated the signed map and answers."""
    now = today()
    days, steps, scenes = _history(user, now)
    _, correct = _milestones(journey)
    if correct - scenes:
        days.add(now.isoformat())
    _save(user, days, steps, scenes | correct)


def calendar_state(user):
    now = today()
    days, steps, _ = _history(user, now)
    ordered = sorted(days)
    length, freezes, previous = 0, FREEZES, None
    # Only missed *complete* days consume a freeze. Today is still available.
    for i, day in enumerate([*map(date.fromisoformat, ordered), now]):
        if previous is not None:
            missed = max(0, (day - previous).days - 1)
            if missed > freezes:
                length = 0
            freezes = max(0, freezes - missed)
        if i < len(ordered):
            length += 1
        previous = day
    return {"days":ordered, "steps":sorted(steps), "today":now.isoformat(),
            "length":length, "freezes":freezes, "earned":now.isoformat() in days}


@router.get("/streak")
def read_calendar(owner: str = Depends(student)):
    with archive(write=False) as db:
        return calendar_state(account(db, owner))


@router.post("/streak")
def legacy_calendar(data: Calendar, owner: str = Depends(student)):
    # Old clients used to upload their whole calendar on every visit.
    # Preserve the read response but ignore all supplied days and step IDs.
    with archive(write=False) as db:
        user = account(db, owner)
        if user.get("planet_seed") != data.planet_seed:
            raise HTTPException(409, "Обнови профиль для синхронизации серии.")
        return calendar_state(user)
