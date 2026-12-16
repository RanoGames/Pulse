"""Student job board and applications, with signed local plans and temporary SQLite."""
import asyncio
from datetime import timedelta
import json

from fastapi import FastAPI
import httpx

import events
from match_review import router
from routes import sign
from test_cabinet import ADMIN, call, create, isolated, journey, save


app = FastAPI()
app.include_router(router)


def board(j, code=200, **override):
    body = {"plan": j["plan"], "track_id": j["selected"], "done": j["done"].get(j["selected"], []),
            "started": j.get("started", []), "all_done": j["done"], "played": j["played"], **override}
    async def perform():
        async with httpx.AsyncClient(base_url="http://testserver", transport=httpx.ASGITransport(app=app)) as client:
            return await client.post("/api/v1/plan/jobs", json=body)
    response = asyncio.run(perform())
    assert response.status_code == code, response.text[:120]
    if code == 200:
        assert response.headers["Cache-Control"] == "no-store"
        return response.json()["offers"]


def post(**extra):
    return call("/hr/catalog", ADMIN, {
        "kind": "vacancy", "title": "Стажёр в продуктовую команду",
        "description": "Собирать отчёты по проекту", "deadline": str(events.today() + timedelta(days=2)),
        "url": "https://example.org/career", **extra})


def test_board_uses_only_started_roles_and_real_progress(journey):
    first, other = journey["plan"]["tracks"]
    role = other["id"]
    direct = post(roles=[role], skills=[])
    combined = post(skills=["SQL", "Excel"])
    open_job = post(skills=["SQL", "Python"], accept_partial=True)
    post(skills=["Python"], accept_partial=False)
    post(kind="course", skills=[])
    assert [offer["id"] for offer in board(journey)] == [open_job["id"]]
    journey["started"] = [first["id"], role]
    assert [offer["id"] for offer in board(journey)] == [direct["id"], open_job["id"]]
    journey["done"] = {first["id"]: [first["steps"][0]["id"]], role: [other["steps"][0]["id"]]}
    full, role_only, partial = board(journey)
    assert full["id"] == combined["id"] and full["fit"] == "match" and full["matched"] == ["SQL", "Excel"]
    assert role_only["id"] == direct["id"] and role_only["fit"] == "match"
    assert partial["id"] == open_job["id"] and partial["fit"] == "open" and partial["missing"] == ["Python"]
    assert partial["matched"] == ["SQL"]
    journey["selected"] = role
    assert board(journey) == [full, role_only, partial]
    board(journey, 409, plan={**journey["plan"], "signature": "stale"})
    board(journey, 422, started=["absent"])
    board(journey, 422, all_done={first["id"]: ["invalid"]})
    board(journey, 422, played={first["id"]: [-1]})
    board(journey, 422, done=[])


def test_combined_profile_search_and_letter_lifecycle(journey):
    first, other = journey["plan"]["tracks"]
    role = other["id"]
    solved = next(i for i, choice in enumerate(first["scene"][0]["choices"]) if choice["correct"])
    journey.update(started=[first["id"], role], job_status="looking", job_since=str(events.today()),
                   experience_months=7, done={role: [other["steps"][0]["id"]]}, played={first["id"]: [solved]})
    item = post(roles=[role], skills=["SQL", "Excel"])
    key = create()
    state = save(key, journey)
    assert call("/versions/1", key) == journey
    assert state["offers"][0]["id"] == item["id"]
    apply = {"id": item["id"], "version": 1, "action": "apply", "letter": "Решал задачи с SQL.\nГотов к стажировке."}
    call("/applications", key, apply, 409)
    assert not call("/hr", ADMIN)["candidates"]
    call("/preferences", key, {"share": True, "version": 1})
    call("/applications", key, {**apply, "version": 0}, 409)
    for bad in ["Пишите на student@example.ru", "Пример https://example.org", "Мой телефон 8 999 111 22 33",
                " ", "<script>", "Меня зовут Анна", "а" * 1501]:
        call("/applications", key, {**apply, "letter": bad}, 422)
    assert call("/me", key)["applications"] == []
    [record] = call("/applications", key, apply)["applications"]
    assert record["letter"] == apply["letter"] and record["status"] == "pending"
    assert call("/applications", key, apply)["applications"] == [record]
    [card] = call("/hr/search", ADMIN, {"offer": item["id"]})["candidates"]
    assert card["applications"] == [record]
    assert card["job_status"] == "looking" and card["job_since"] == str(events.today())
    assert card["experience_months"] == 7 and card["skills"] == ["SQL"]
    assert card["completed_skills"] == ["Excel"] and "Excel" not in card["studying"]
    assert [t["id"] for t in card["roles"]] == journey["started"]
    assert "evidence" not in str(card) and "played" not in str(card) and key not in str(card)
    call("/preferences", key, {"share": False})
    assert not call("/hr", ADMIN)["candidates"]
    call("/preferences", key, {"share": True})
    call("/applications", key, {"action": "cancel", "id": item["id"]})
    assert not call("/hr", ADMIN)["candidates"][0]["applications"]
    [replacement] = call("/applications", key, {"action": "apply", "id": item["id"]})["applications"]
    assert "letter" not in replacement and replacement["submission"] != record["submission"]


def test_recheck_publication_and_declared_partial_match(journey):
    first, other = journey["plan"]["tracks"]
    journey["started"] = [first["id"]]
    key = create()
    for entry in [{"started": ["unknown"]}, {"started": [first["id"]] * 2},
                  {"job_since": str(events.today() + timedelta(days=1))}, {"job_since": "2026-02-31"},
                  {"job_status": "secret"}, {"experience_months": -1}, {"experience_months": 961}]:
        save(key, {**journey, **entry}, code=422)
    save(key, journey)
    call("/preferences", key, {"share": True})
    strict = post(roles=[other["id"]], skills=["Python"])
    partial = post(roles=[other["id"]], skills=["Python"], accept_partial=True)
    assert [row["id"] for row in board(journey)] == [partial["id"]]
    call("/applications", key, {"action": "apply", "id": strict["id"]}, 409)
    call("/applications", key, {"action": "apply", "id": partial["id"]})
    assert len(call("/hr/search", ADMIN, {"offer": partial["id"]})["candidates"]) == 1
    call("/applications", key, {"action": "cancel", "id": partial["id"]})
    post(id=partial["id"], version=1, roles=[other["id"]], skills=["Python"], accept_partial=False)
    call("/applications", key, {"action": "apply", "id": partial["id"]}, 409)
    assert not board(journey)


def test_block_restricted_jobs_and_untyped_external_flags(journey, tmp_path, monkeypatch):
    file = tmp_path / "jobs.json"
    file.write_text(json.dumps([{"id": "test-intern", "kind": "internship", "title": "Study",
                                 "description": "Study", "url": "https://example.org/study",
                                 "deadline": str(events.today()), "skills": ["Python"],
                                 "accept_partial": "true"}]), encoding="utf-8")
    monkeypatch.setenv("PULSE_OPPORTUNITIES_PATH", str(file))
    assert board(journey) == []
    job = post(skills=[])
    assert board(journey)[0]["id"] == job["id"]
    for portrait in ({"grade": "9 класс"}, {"minor": True}):
        plan = journey["plan"]
        plan.pop("signature")
        plan["portrait"] = portrait
        plan["signature"] = sign(plan)
        assert not board(journey)
    key = call("/create", data={"consent": True, "minor": True, "guardian": True})["token"]
    assert not save(key, journey)["offers"]
    call("/preferences", key, {"share": True})
    call("/applications", key, {"id": job["id"], "action": "apply"}, 409)
    call("/guardian", key, {"agree": False})
    call("/applications", key, {"id": job["id"], "action": "apply"}, 403)
