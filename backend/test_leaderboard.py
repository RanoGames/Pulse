"""Standings are scoped, explicitly published and derived from saved work."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import secrets
from threading import Barrier

import cabinet_store
import leaderboard
import student_auth
from test_cabinet import ADMIN, BASE, call, create, isolated, journey, save
from test_student_auth import api, bearer


URL = BASE + "/leaderboard"


def register(name, **details):
    return call("/register", data={"login": name, "password": secrets.token_hex(12),
                                   "consent": True, **details})["token"]


def board(api, key, track="all", enabled=None):
    if enabled is None:
        response = api.get(URL, headers=bearer(key), params={"track": track})
    else:
        response = api.post(URL, headers=bearer(key), json={"enabled": enabled, "track": track})
    assert response.status_code == 200, response.text[:200]
    assert response.headers["Cache-Control"] == "no-store"
    return response.json()


def progress(journey, count):
    track = journey["plan"]["tracks"][0]
    return dict(journey, done={track["id"]: [step["id"] for step in track["steps"][:count]]})


def test_opt_in_rank_ties_and_private_fields(api, journey, monkeypatch):
    first = register("PrivateFirst", planet_seed="ab" * 16)
    second = register("PrivateSecond")
    third = register("PrivateThird")
    viewer = register("PrivateViewer")
    role = journey["selected"]
    suggested = journey["plan"]["tracks"][1]["id"]
    for key, count in [(first, 2), (second, 2), (third, 1)]:
        save(key, progress(journey, count))
        owner = student_auth.resolve(key)
        with cabinet_store.archive() as db:
            user = db.one(owner)
            user["verified_steps"] = {role: dict.fromkeys(progress(journey, count)["done"][role], "quiz")}
            db.put_private(owner, user)
    # HR sharing and ranking are independent. There are no synthetic rows.
    call("/preferences", first, {"share": True})
    assert board(api, first) == dict(enabled=False, total=0, entries=[], mine=None)
    mine = board(api, first, enabled=True)["mine"]
    assert mine["seed"] == "ab" * 16 and mine["score"] == 2 and mine["track"] == role
    assert board(api, first, enabled=True)["mine"] == mine
    assert board(api, second, enabled=True)["mine"]["place"] == 1
    assert not call("/me", second)["share"]
    assert board(api, third, enabled=True)["mine"]["place"] == 3
    public = board(api, viewer)
    assert not public["enabled"] and public["mine"] is None and public["total"] == 3
    assert [row["place"] for row in public["entries"]] == [1, 1, 3]
    assert all(not row["self"] and set(row) == {
        "name", "seed", "track", "completed", "total", "projects", "score", "place", "self"
    } for row in public["entries"])
    raw = json.dumps(public)
    assert all(text not in raw for text in ("Private", first, student_auth.resolve(first), call("/me", first)["id"]))
    assert board(api, first, suggested) == dict(enabled=True, total=0, entries=[], mine=None)
    direction = board(api, first, role)["mine"]
    assert direction["name"] == mine["name"] and direction["seed"] == mine["seed"]
    assert "projects" not in direction and direction["score"] == round(2000 / mine["total"])
    monkeypatch.setattr(leaderboard, "TOP", 1)
    outside = board(api, third)
    assert len(outside["entries"]) == 1 and outside["total"] == 3
    assert outside["mine"]["place"] == 3 and outside["mine"]["self"]
    assert board(api, second)["mine"]["place"] == board(api, first)["mine"]["place"] == 1
    assert not board(api, first, role, enabled=False)["enabled"]
    assert board(api, first)["mine"] is None and call("/me", first)["share"]
    call("/me", second, method="DELETE")
    assert board(api, third, role)["total"] == board(api, third)["total"] == 1


def test_only_latest_saved_work_and_verified_unique_repositories_count(api, journey, monkeypatch):
    key = register("SampleOwner")
    owner = student_auth.resolve(key)
    old = board(api, key, enabled=True)["mine"]
    assert old["track"] == "all" and old["score"] == 0 and len(old["seed"]) == 32
    role = journey["selected"]
    alt = journey["plan"]["tracks"][1]["id"]
    save(key, dict(progress(journey, 2), started=[role, alt]))
    assert board(api, key, alt)["mine"]["score"] == 0

    def project(repo, points=5, **changes):
        return {"url": "https://" + repo, "review": {"control_verified": True, "points": points, **changes}}

    with cabinet_store.archive() as db:
        user = db.one(owner)
        user["portfolio"] = [
            project("github.com/me/demo.git/", 4), project("github.com/Me/DEMO"),
            project("gitverse.ru/me/one", 3), project("gitlab.com/me/two", 2),
            project("github.com/me/fork", fork=True), project("github.com/me/no", control_verified=False),
            project("github.com/me/bad", 6), project("gitlab.com/me/bad", True), project("example.org/other/p"),
        ]
        db.put(owner, user)
    current = board(api, key)["mine"]
    assert current["completed"] == 0 and current["score"] == 9 and current["projects"] == 9
    assert current["seed"] == old["seed"] and current["name"] == old["name"]
    assert board(api, key, role)["mine"]["score"] == 0
    save(key, progress(journey, 1), version=1)
    assert board(api, key, alt)["total"] == 0 and board(api, key)["mine"]["score"] == 9
    with cabinet_store.archive() as db:
        user = db.one(owner)
        user["portfolio"] = []
        db.put(owner, user)
        execute = db.execute
        queries = []

        def observe(query, params=()):
            queries.append(query)
            return execute(query, params)

        monkeypatch.setattr(db, "execute", observe)
        user["notify"] = True
        db.put(owner, user)
        assert not any("pulse_ranking" in q for q in queries)

    def no_archive(*args):
        raise AssertionError("GET must use the score projection without deserializing maps")

    monkeypatch.setattr(cabinet_store.Store, "one", no_archive)
    assert board(api, key)["mine"]["score"] == 0


def test_only_registered_active_students_can_join_and_guardian_withdrawal_removes_rows(api, journey):
    key = register("MinorStudent", minor=True, guardian=True)
    viewer = register("OtherStudent")
    save(key, journey)
    for token in (create(), ADMIN):
        assert api.get(URL, headers=bearer(token)).status_code == 403
        assert api.post(URL, headers=bearer(token), json={"enabled": True}).status_code == 403
    assert api.get(URL).status_code == 401
    assert api.get(URL, headers=bearer(viewer), params={"track": "unknown"}).status_code == 422
    for changes in ({}, {"enabled": 1}, {"enabled": "true"}, {"enabled": True, "track": "unknown"},
                    {"enabled": True, "score": 999}, {"enabled": True, "seed": "0"*32}):
        assert api.post(URL, headers=bearer(key), json=changes).status_code == 422
    assert board(api, viewer)["total"] == 0
    board(api, key, enabled=True)
    assert board(api, viewer)["total"] == 1
    call("/guardian", key, {"agree": False})
    assert api.get(URL, headers=bearer(key)).status_code == 403
    assert api.post(URL, headers=bearer(key), json={"enabled": True}).status_code == 403
    assert board(api, viewer)["total"] == board(api, viewer, journey["selected"])["total"] == 0
    call("/guardian", key, {"agree": True})
    assert not board(api, key)["enabled"]


def test_partner_and_demo_isolation(api, monkeypatch, tmp_path):
    monkeypatch.setenv("PULSE_HR_PARTNERS", json.dumps({
        "studio": {"name": "Studio", "token": secrets.token_hex(16)}}))
    key = register("SameStudent")
    board(api, key, enabled=True)
    partner = {"X-Pulse-Partner": "studio"}
    form = {"consent": True, "login": "SameStudent", "password": secrets.token_hex(12)}
    other = api.post(BASE+"/register", headers=partner, json=form).json()["token"]
    headers = {**partner, **bearer(other)}
    assert api.get(URL, headers={**partner, **bearer(key)}).status_code == 401
    assert api.get(URL, headers=headers).json()["total"] == 0
    assert api.post(URL, headers=headers, json={"enabled": True}).json()["total"] == 1
    assert board(api, key)["total"] == 1
    secret = secrets.token_hex(16)
    (tmp_path/"hr-test.txt").write_text(secret, encoding="ascii")
    demo = {"X-Pulse-Demo-Student": cabinet_store.issue_demo_pass(secret)}
    assert api.get(URL, headers={**demo, **bearer(key)}).status_code == 401
    guest = api.post(BASE+"/create", headers=demo, json={"consent": True}).json()["token"]
    headers = {**demo, **bearer(guest)}
    assert api.get(URL, headers=headers).status_code == 403
    assert api.post(URL, headers=headers, json={"enabled": True}).status_code == 403


def test_parallel_devices_share_a_single_entry_and_game_data_stays_private(api, journey):
    pair = {"login": "BothDevices", "password": secrets.token_hex(12)}
    seed = "ac" * 16
    desktop = call("/register", data={**pair, "consent": True, "planet_seed": seed})["token"]
    phone = call("/login", data=pair)["token"]
    save(desktop, progress(journey, 1))
    start = Barrier(2)

    def join(token):
        start.wait(timeout=10)
        return board(api, token, enabled=True)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.map(join, [desktop, phone])
    assert first == second and first["total"] == 1
    state = {"planet_seed": seed, "cities": {"16": 8}, "practice": {"16": ["quiz-0"]},
             "journals": {"16": {"0": "private journal"}}}
    assert api.post(BASE+"/game", headers=bearer(phone), json=state).status_code == 422
    mission = {"planet_seed": seed, "track": "16", "id": 1, "answers": ["4", "1"]}
    assert api.post(BASE+"/game", headers=bearer(phone), json=mission).status_code == 200
    assert board(api, desktop) == first
    save(phone, progress(journey, 2), version=1)
    assert board(api, desktop)["mine"]["score"] == 0
    board(api, desktop, enabled=False)
    assert board(api, phone) == dict(enabled=False, total=0, entries=[], mine=None)


def test_full_offline_save_and_calendar_grant_no_ranking_points(api, journey):
    seed = secrets.token_hex(16)
    key = register("PrivateActivity", planet_seed=seed)
    save(key, progress(journey, 1))
    overall = board(api, key, enabled=True)
    track = journey["selected"]
    direction = board(api, key, track)
    cities = {str(n):10 for n in range(1, 37)}
    exercises = [f"{kind}-{i}" for kind, n in (("quiz", 3), ("lab", 6), ("interview", 6)) for i in range(n)]
    state = {"planet_seed":seed, "cities":cities, "practice":{k:exercises for k in cities}, "journals":{}}
    calendar = {"planet_seed":seed, "days":[str(datetime.now(timezone.utc).date())], "steps":["14/dev-8"]}
    for path, body in (("/game", state), ("/streak", calendar)):
        assert api.post(BASE+path, headers=bearer(key), json=body).status_code == (422 if path == "/game" else 200)
        assert api.post(BASE+path, headers=bearer(key), json={**body, "score":1000}).status_code == 422
    assert board(api, key) == overall
    assert board(api, key, track) == direction
