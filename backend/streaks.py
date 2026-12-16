"""Private learning calendar, independent of signed plans and public scores."""
from datetime import date, datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, StringConstraints, field_validator

from cabinet import Planet, account, no_store, student
from cabinet_store import archive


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
        # A local date can already be tomorrow in the easternmost time zone.
        latest = (datetime.now(timezone.utc) + timedelta(hours=14)).date()
        if any(date.fromisoformat(value) > latest for value in values):
            raise ValueError("Недопустимая дата занятия.")
        return values


@router.post("/streak")
def merge_calendar(data: Calendar, owner: str = Depends(student)):
    # One locked read/merge/write keeps offline devices from erasing one
    # another's dates. Never accept counters or a different planet's log.
    with archive() as db:
        user = account(db, owner)
        if user.get("planet_seed") != data.planet_seed:
            raise HTTPException(409, "Обнови профиль для синхронизации серии.")
        current = user.get("streak", {"days": [], "steps": []})
        days = sorted(set(current["days"]).union(data.days))
        steps = sorted(set(current["steps"]).union(data.steps))
        if len(days) > MAX_DAYS or len(steps) > MAX_STEPS:
            raise HTTPException(422, "Слишком много записей в календаре.")
        merged = {"days": days, "steps": steps}
        if merged != current:
            user["streak"] = merged
            db.put(owner, user)
        return merged
