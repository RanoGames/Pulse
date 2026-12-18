"""Partner isolation through the deployed ASGI stack. Synthetic identities only."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import json

import pytest
from fastapi.testclient import TestClient

import cabinet_store
import events
import main
from test_cabinet import ADMIN, BASE, journey


NORTH = "synthetic-north-desk-key-001"
SOUTH = "synthetic-south-desk-key-002"
ADDITIONAL = {"north": {"name": "Север", "token": NORTH}, "south": {"name": "Юг", "token": SOUTH}}
HEADER = "X-Pulse-Partner"


def headers(key="", code=""):
    return {**({"Authorization": "Bearer " + key} if key else {}), **({HEADER: code} if code else {})}


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setattr(cabinet_store, "HOME", tmp_path)
    monkeypatch.setenv("PULSE_CABINET_DB", str(tmp_path / "students.sqlite"))
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "economy.sqlite"))
    monkeypatch.setenv("PULSE_HR_TOKEN", ADMIN)
    monkeypatch.setenv("PULSE_CABINET_PARTNER", "campus-a")
    monkeypatch.setenv("PULSE_HR_NAME", "Университет")
    monkeypatch.setenv("PULSE_HR_PARTNERS", json.dumps(ADDITIONAL))
    for key in ("PULSE_CABINET_POSTGRES", "PULSE_OPPORTUNITIES_PATH"):
        monkeypatch.delenv(key, raising=False)
    with TestClient(main.app) as client:
        yield client


def post(api, path, headers, body, expected=200):
    response = api.post(BASE + path, headers=headers, json=body)
    assert response.status_code == expected, response.text[:128]
    return response.json()


def candidate(api, journey, code):
    new = post(api, "/create", headers(code=code), {"consent": True})
    auth = headers(new["token"], code)
    post(api, "/versions", auth, {"journey": journey, "version": 0})
    return auth, new["state"]["id"]


def publish(api, key):
    return post(api, "/hr/catalog", headers(key), {
        "kind": "vacancy", "title": "Аналитик данных",
        "description": "Составление отчётов по данным о продажах",
        "deadline": str(events.today() + timedelta(days=30)), "skills": [],
    })


def test_selective_sharing_jobs_and_invites(api, journey):
    directory = api.get(BASE + "/partners").json()["partners"]
    assert directory == [{"id": "", "name": "Университет"}, {"id": "north", "name": "Север"},
                         {"id": "south", "name": "Юг"}]
    north = headers(NORTH)
    south = headers(SOUTH)
    first, ref = candidate(api, journey, "north")
    second, other = candidate(api, journey, "south")
    assert api.get(BASE + "/me", headers={**first, HEADER: "south"}).status_code == 401
    assert api.get(BASE + "/me", headers={"Authorization": first["Authorization"]}).status_code == 401
    assert post(api, "/hr/search", north, {})["candidates"] == []
    for auth in (first, second):
        post(api, "/preferences", auth, {"version": 1, "share": True})
    position = publish(api, NORTH)
    offer = position["id"]
    assert offer in [x["id"] for x in api.get(BASE + "/me", headers=first).json()["offers"]]
    assert offer not in [x["id"] for x in api.get(BASE + "/me", headers=second).json()["offers"]]
    post(api, "/hr/search", south, {"offer": offer}, 409)
    post(api, "/hr/catalog/visibility", south, {"id": offer, "version": 1, "active": False}, 404)
    post(api, "/hr/review", south, {"candidate": ref}, 404)
    post(api, "/hr/shortlist", south, {"candidate": ref, "selected": True}, 404)
    post(api, "/hr/invite", south, {"candidate": ref, "topic": "Собеседование"}, 404)
    post(api, "/hr/invite", south, {"candidate": other, "topic": "Собеседование", "offer": offer}, 409)
    post(api, "/hr/shortlist", north, {"candidate": ref, "selected": True})
    post(api, "/hr/invite", north, {"candidate": ref, "topic": "Собеседование", "offer": offer})
    action = {"id": offer, "version": 1, "action": "apply", "letter": "Хочу попробовать себя в аналитике"}
    post(api, "/applications", second, action, 409)
    state = post(api, "/applications", first, action)
    assert state["invites"][0]["offer"] == offer
    decision = {"candidate": ref, "id": offer, "submission": state["applications"][0]["submission"],
                "answer": "accepted"}
    post(api, "/hr/decision", south, decision, 409)
    assert post(api, "/hr/decision", north, decision)["applications"][0]["status"] == "accepted"

    def lookup(key):
        [result] = post(api, "/hr/search", headers(key), {})["candidates"]
        return result["id"], result["shortlisted"], bool(result["invites"]), bool(result["applications"])

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert list(pool.map(lookup, [NORTH, SOUTH]*4)) == [(ref, True, True, True), (other, False, False, False)]*4
    assert post(api, "/hr/search", headers(ADMIN), {})["candidates"] == []
    post(api, "/preferences", first, {"share": False})
    assert post(api, "/hr/search", north, {})["candidates"] == []
    assert lookup(SOUTH)[0] == other


def test_legacy_and_key_rotation(api, journey, monkeypatch):
    monkeypatch.delenv("PULSE_HR_PARTNERS")
    existing, ref = candidate(api, journey, "")
    post(api, "/preferences", existing, {"share": True})
    monkeypatch.setenv("PULSE_HR_PARTNERS", json.dumps(ADDITIONAL))
    assert api.get(BASE + "/me", headers=existing).json()["id"] == ref
    assert post(api, "/hr/search", headers(ADMIN), {})["candidates"][0]["id"] == ref
    row = publish(api, NORTH)
    replacement = "replacement-key-for-north-only"
    monkeypatch.setenv("PULSE_HR_PARTNERS", json.dumps({"north": {"name": "Север 2", "token": replacement}}))
    assert api.get(BASE + "/hr/catalog", headers=headers(NORTH)).status_code == 403
    catalog = api.get(BASE + "/hr/catalog", headers=headers(replacement)).json()
    assert catalog["items"] == [row] and catalog["partner"]["name"] == "Север 2"
    assert post(api, "/hr/search", headers(replacement), {})["candidates"] == []


def test_no_workspace_override(api):
    for code in ("north", "south", "unknown", "hr-test:campus-a"):
        assert api.get(BASE + "/hr/catalog", headers=headers(NORTH, code)).status_code == 403
    assert api.get(BASE + "/hr", headers=[("Authorization", "Bearer "+NORTH),
                                         ("Authorization", "Bearer "+SOUTH)]).status_code == 403
    for value in ("", "NO", "north,south", "campus-a", "hr-test:campus-a"):
        post(api, "/create", {HEADER: value}, {"consent": True}, 403)
    post(api, "/create", [(HEADER, "north"), (HEADER, "south")], {"consent": True}, 403)


def test_only_primary_organizer_has_analytics_and_budget(api, tmp_path):
    demo = "synthetic-employer-demo-token"
    (tmp_path/"hr-test.txt").write_text(demo, encoding="ascii")
    path = "/api/v1/hr/economy"
    policy = {"revision": 0, "cap": 1515, "reserve": 29, "rate": 12.0}
    reports = (path, BASE + "/hr/pilot", BASE + "/hr/outcomes")
    for key in (NORTH, SOUTH, demo):
        assert api.get(BASE + "/hr/catalog", headers=headers(key)).status_code == 200
        for endpoint in reports:
            assert api.get(endpoint, headers=headers(key)).status_code == 403
        assert api.post(path + "/policy", headers=headers(key), json=policy).status_code == 403
    for endpoint in reports:
        assert api.get(endpoint, headers=headers(ADMIN)).status_code == 200
        assert api.get(endpoint, headers=headers(ADMIN,"north")).status_code == 403
    assert api.get(path, headers=headers(ADMIN)).json()["policy"]["revision"] == 0
    assert api.post(path + "/policy", headers=headers(ADMIN), json=policy).status_code == 200
    assert api.get(path, headers=headers(ADMIN)).json()["policy"]["revision"] == 1


def test_installation_feed_is_not_shared(api, journey, monkeypatch, tmp_path):
    source = tmp_path / "offers.json"
    source.write_text(json.dumps([{"id": "campus-private", "title": "Стажировка",
                      "description": "Стажировка в центре", "url": "https://example.org/stage",
                      "kind": "internship", "roles": [], "skills": [],
                      "deadline": str(events.today() + timedelta(days=4))}]), encoding="utf-8")
    monkeypatch.setenv("PULSE_OPPORTUNITIES_PATH", str(source))
    for code in ("", "north", "south"):
        auth, _ = candidate(api, journey, code)
        offers = api.get(BASE + "/me", headers=auth).json()["offers"]
        assert ("campus-private" in {item["id"] for item in offers}) == (code == "")


def test_reject_ambiguous_malformed_or_duplicate_keys(api, monkeypatch):
    monkeypatch.setenv("PULSE_HR_PARTNERS", json.dumps({"conflict": {"name": "Резерв", "token": ADMIN}}))
    assert api.get(BASE + "/hr", headers=headers(ADMIN)).status_code == 403
    for invalid in ("[]", "not-json", '{"north": {}, "north": {}}',
                    json.dumps({"west": ADDITIONAL["north"], "north": ADDITIONAL["north"]})):
        monkeypatch.setenv("PULSE_HR_PARTNERS", invalid)
        response = api.get(BASE + "/partners")
        assert response.status_code == 503 and NORTH not in response.text
