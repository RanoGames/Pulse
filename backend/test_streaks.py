"""Calendar sync against an isolated cabinet database."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from fastapi import FastAPI
import httpx

from streaks import router
from test_cabinet import call, isolated


app = FastAPI()
app.include_router(router)
seed = "a" * 32


def create(planet=seed):
    return call("/create", data={"consent": True, "planet_seed": planet})["token"]


def merge(key, days=(), steps=(), status=200, **extra):
    async def perform():
        async with httpx.AsyncClient(base_url="http://testserver", transport=httpx.ASGITransport(app=app)) as client:
            return await client.post("/api/v1/cabinet/streak", headers={"Authorization": "Bearer " + key},
                                     json={"planet_seed": seed, "days": days, "steps": steps, **extra})
    response = asyncio.run(perform())
    assert response.status_code == status
    if status == 200:
        assert response.headers["cache-control"] == "no-store"
        return response.json()


def test_private_merge_between_devices():
    key = create()
    empty = {"days": [], "steps": []}
    assert merge(key) == empty
    merge(key, ["2024-02-29", "2024-03-01"], ["14/dev-8"])
    expected = {"days": ["2024-02-28", "2024-02-29", "2024-03-01"], "steps": ["14/dev-8", "16/dev-9"]}
    assert merge(key, ["2024-03-01", "2024-02-28"], ["16/dev-9"]) == expected
    assert merge(key, ["2024-03-01"], ["16/dev-9"]) == expected
    assert merge(key) == expected
    assert "streak" not in call("/me", key)
    assert merge(create()) == empty
    merge(key, planet_seed="b" * 32, status=409)
    merge(create(None), status=409)
    merge("invalid", status=401)


def test_dates_and_ids_only():
    key = create()
    for day in ("2024-02-30", "2024-03-04T00:00", str(date.today() + timedelta(days=3)), 123):
        merge(key, [day], status=422)
    merge(key, steps=["arbitrary text"], status=422)
    merge(key, freezes=100, status=422)
    assert merge(key) == {"days": [], "steps": []}


def test_overlapping_sync_requests():
    key = create()
    dates = ["2024-01-0" + str(i) for i in range(1, 5)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda day: merge(key, [day]), dates))
    assert merge(key)["days"] == dates
