"""Calendar sync against an isolated cabinet database."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from fastapi import FastAPI
import httpx

import cabinet
from cabinet_store import archive, owner_id
import streaks
from streaks import router
from test_cabinet import call, isolated, journey, save


app = FastAPI()
app.include_router(router)
seed = "a" * 32


def create(planet=seed):
    return call("/create", data={"consent": True, "planet_seed": planet})["token"]


def read(key, days=None, steps=(), status=200, **extra):
    async def perform():
        async with httpx.AsyncClient(base_url="http://testserver", transport=httpx.ASGITransport(app=app)) as client:
            headers = {"Authorization": "Bearer " + key}
            if days is None:
                return await client.get("/api/v1/cabinet/streak", headers=headers)
            return await client.post("/api/v1/cabinet/streak", headers=headers,
                                     json={"planet_seed": seed, "days": days, "steps": steps, **extra})
    response = asyncio.run(perform())
    assert response.status_code == status
    if status == 200:
        assert response.headers["cache-control"] == "no-store"
        return response.json()


def test_calendar_is_server_owned_even_with_overlapping_old_clients():
    key = create()
    today = streaks.today()
    empty = {"days": [], "steps": [], "today": str(today), "length": 0, "freezes": 5, "earned": False}
    assert read(key) == empty
    dates = [str(today - timedelta(days=i)) for i in range(352)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda day: read(key, [day, *dates], ["14/dev-8"]), dates[:4]))
    assert results == [empty] * 4
    assert read(key) == empty
    with archive(write=False) as db:
        user = db.one(owner_id(key))
        assert "streak" not in user and "study_calendar" not in user
    read(key, [], planet_seed="b" * 32, status=409)
    read(create(None), [], status=409)
    read("invalid", status=401)
    for day in ("2024-02-30", "2024-03-04T00:00", str(today + timedelta(days=1)), 123):
        read(key, [day], status=422)
    read(key, [], steps=["arbitrary text"], status=422)
    read(key, [], freezes=100, status=422)


def clock(monkeypatch, day):
    monkeypatch.setattr(cabinet, "now", lambda: f"{day}T08:30:00+00:00")
    monkeypatch.setattr(streaks, "today", lambda: date.fromisoformat(day))


def test_new_signed_steps_correct_scenes_and_freezes(monkeypatch, journey):
    clock(monkeypatch, "2026-12-01")
    key = create()
    track = journey["plan"]["tracks"][0]
    role, step = track["id"], track["steps"][0]["id"]
    save(key, journey)
    assert not read(key)["earned"]
    complete = {**journey, "done": {role: [step]}}
    save(key, complete, 1)
    def confirm(material):
        from step_checks import confirm_step
        with archive() as db:
            user = db.one(owner_id(key))
            confirm_step(user, role, material, "quiz")
            db.put_private(owner_id(key), user)

    assert not read(key)["earned"]
    confirm(step)
    assert read(key) == {"days":["2026-12-01"], "steps":[], "today":"2026-12-01",
                         "length":1, "freezes":5, "earned":True}
    clock(monkeypatch, "2026-12-03")
    save(key, journey, 2)
    save(key, complete, 3)
    choices = track["scene"][0]["choices"]
    answers = [next(i for i, c in enumerate(choices) if c["correct"] == valid) for valid in (False, True)]
    save(key, {**complete, "played": {role:[answers[0]]}}, 4)
    assert not read(key)["earned"] and read(key)["freezes"] == 4
    save(key, {**complete, "played": {role:[answers[1]]}}, 5)
    assert read(key)["length"] == 2 and read(key)["earned"]
    clock(monkeypatch, "2026-12-08")
    assert read(key)["length"] == 2 and read(key)["freezes"] == 0
    clock(monkeypatch, "2026-12-09")
    assert read(key)["length"] == 0 and not read(key)["earned"]
    save(key, {**complete, "done":{role:[step, track["steps"][1]["id"]]}}, 6)
    assert not read(key)["earned"]
    confirm(track["steps"][1]["id"])
    assert read(key)["length"] == 1 and read(key)["freezes"] == 0
    assert "study_calendar" not in call("/me", key)


def test_tampered_legacy_history_uses_only_recorded_work_and_never_mutates_on_read(monkeypatch, journey):
    clock(monkeypatch, "2026-12-17")
    key = create()
    track = journey["plan"]["tracks"][0]
    step = track["steps"][0]["id"]
    save(key, {**journey, "done": {track["id"]: [step]}})
    forged = {"days":[str(date(2026,1,1) + timedelta(days=i)) for i in range(352)], "steps":["1/dev-1234"]}
    with archive() as db:
        user = db.one(owner_id(key))
        user.pop("study_calendar")
        user["streak"] = forged
        db.put(owner_id(key), user)
    clock(monkeypatch, "2026-12-18")
    report = read(key)
    assert report["days"] == ["2026-12-17"] and report["steps"] == [track["id"]+"/"+step]
    assert report["length"] == 1 and not report["earned"]
    with archive() as db:
        user = db.one(owner_id(key))
        assert "study_calendar" not in user and user["streak"] == forged
        assert streaks.credit(user) and not streaks.credit(user)
        db.put(owner_id(key), user)
    assert read(key)["length"] == 2
    with archive(write=False) as db:
        assert db.one(owner_id(key))["streak"] == forged


def test_plausible_import_uses_server_timezone_and_ignores_future_entries(monkeypatch):
    clock(monkeypatch, "2026-12-18")
    user = {"created":"2026-12-15T19:15:00+00:00", "versions":[],
            "streak":{"days":["2026-12-15","2026-12-16","2026-12-17","2026-12-19"],"steps":[]}}
    assert streaks.calendar_state(user)["days"] == ["2026-12-16", "2026-12-17"]
    clock(monkeypatch, "2026-12-20")
    assert streaks.calendar_state(user)["days"] == ["2026-12-16", "2026-12-17"]
