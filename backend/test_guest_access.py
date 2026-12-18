"""Exercise the real middleware with synthetic profiles and disposable stores."""
import json
import re
import time
from types import SimpleNamespace

from fastapi.testclient import TestClient
import pytest

import cabinet_store
import economy
import guest_access
import main
import site_stats as site


IP = "192.0.2.61"
START = "/api/v1/guest"
MARKER = {"X-Pulse-Guest": "1"}
DIRECTIONS = "/api/v1/plan/directions"


@pytest.fixture
def api(monkeypatch, tmp_path):
    monkeypatch.setattr(cabinet_store, "HOME", tmp_path)
    monkeypatch.setenv("PULSE_CABINET_DB", str(tmp_path / "cabinet.sqlite"))
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "economy.sqlite"))
    monkeypatch.setenv("PULSE_HR_TOKEN", "local-guest-test-only-organizer")
    monkeypatch.setenv("PULSE_METHOD_TOKEN", "local-guest-test-only-method")
    monkeypatch.setenv("PULSE_CABINET_PARTNER", "campus-a")
    for key in ("PULSE_CABINET_POSTGRES", "PULSE_PUBLIC_BASE_URL", "PULSE_TRUSTED_PROXY",
                "PULSE_OPPORTUNITIES_PATH", "PULSE_HR_PARTNERS"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setattr(main.app.state.coach, "local", "")
    monkeypatch.setattr(main.provider, "credentials", "")
    monkeypatch.setattr(main.provider, "access_token", "")
    client = TestClient(main.app, client=(IP, 41001))
    yield client
    client.close()


def start(api, **headers):
    response = api.post(START, headers={**MARKER, **headers}, json={})
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    assert response.json().keys() == {"id"}
    assert re.fullmatch("[a-f0-9]{16}", response.json()["id"])
    return response


def test_guest_cookie_only_renews_a_server_chosen_id(api, monkeypatch, tmp_path):
    for headers in ({}, {"X-Pulse-Guest": "0"}, {**MARKER, "Authorization": ""},
                    {**MARKER, "Authorization": "Bearer ps1.invalid"},
                    {**MARKER, "Sec-Fetch-Site": "cross-site"},
                    [("X-Pulse-Guest", "1"), ("X-Pulse-Guest", "1")]):
        denied = api.post(START, headers=headers, json={})
        assert denied.status_code == 403 and "set-cookie" not in denied.headers
    for body in ({"id": "a" * 16}, {"login": "member"}, {"consent": True}, {"minor": False}):
        assert api.post(START, headers=MARKER, json=body).status_code == 422
    assert not api.cookies
    first = start(api)
    cookie = first.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "secure" not in cookie
    assert "max-age=15552000" in cookie and "domain=" not in cookie
    now = int(time.time())
    monkeypatch.setattr(guest_access, "time", SimpleNamespace(time=lambda: now + 86400))
    renewed = start(api)
    assert renewed.json() == first.json() and renewed.headers["set-cookie"] != first.headers["set-cookie"]
    monkeypatch.setattr(guest_access, "time", SimpleNamespace(time=lambda: now + 86400 + guest_access.MAX_AGE))
    assert api.get(DIRECTIONS, headers=MARKER).status_code == 401
    assert start(api).json() != first.json()
    assert not (tmp_path / "cabinet.sqlite").exists()


def test_secure_cookie_in_production_and_behind_proxy(api, monkeypatch):
    for origin in ("https://testserver", "http://pulse.example"):
        response = api.post(origin + START, headers=MARKER, json={})
        assert response.headers["set-cookie"].startswith("__Host-")
        assert "; Secure" in response.headers["set-cookie"]
    assert api.get("https://testserver" + DIRECTIONS, headers=MARKER).status_code == 200
    assert api.get(DIRECTIONS, headers=MARKER).status_code == 401
    monkeypatch.setenv("PULSE_TRUSTED_PROXY", IP)
    assert "; Secure" in start(api).headers["set-cookie"]
    monkeypatch.delenv("PULSE_TRUSTED_PROXY")
    monkeypatch.setenv("PULSE_PUBLIC_BASE_URL", "https://pulse.example")
    assert "; Secure" in start(api).headers["set-cookie"]


def test_guest_signature_and_partner_scope(api, monkeypatch):
    monkeypatch.setenv("PULSE_HR_PARTNERS", json.dumps({
        "campus": {"name": "Кампус", "token": "local-campus-token-synthetic-only"},
    }))
    partner = {"X-Pulse-Partner": "campus"}
    first = start(api)
    name, ticket = next(iter(first.cookies.items()))
    assert api.get(DIRECTIONS, headers={**MARKER, **partner}).status_code == 401
    second = start(api, **partner)
    other, _ = next(iter(second.cookies.items()))
    assert name != other and first.json() != second.json()
    assert start(api).json() == first.json()
    assert start(api, **partner).json() == second.json()
    bad = ("0" if ticket[0] != "0" else "1") + ticket[1:]
    for headers in ({"Cookie": f"{name}={bad}"}, {**partner, "Cookie": f"{other}={ticket}"}):
        assert api.get(DIRECTIONS, headers={**MARKER, **headers}).status_code == 401


def test_cookie_not_ip_or_user_agent_selects_the_guest(api):
    browser = start(api)
    ticket = dict(browser.cookies)
    shared_ip = TestClient(main.app, client=(IP, 41002))
    changed_ip = TestClient(main.app, client=("198.51.100.84", 41003), cookies=ticket)
    try:
        assert start(shared_ip).json() != browser.json()
        assert start(changed_ip, **{"User-Agent": "Another browser version"}).json() == browser.json()
        assert changed_ip.get(DIRECTIONS, headers=MARKER).status_code == 200
    finally:
        shared_ip.close()
        changed_ip.close()


def test_guest_and_old_key_cannot_open_an_upgraded_account(api):
    guest = start(api)
    cabinet = "/api/v1/cabinet"
    previous = api.post(cabinet + "/create", json={"consent": True}).json()
    old = {"Authorization": "Bearer " + previous["token"]}
    assert api.get(cabinet + "/me", headers=old).json()["id"] == previous["state"]["id"]
    assert api.get(DIRECTIONS, headers={**old, **MARKER}).status_code == 401
    form = {"login": "Upgrade7", "password": "test-only-password", "consent": True}
    member = api.post(cabinet + "/register", headers=old, json=form).json()
    assert member["token"].startswith("ps1.") and member["state"]["id"] == previous["state"]["id"]
    signed = {"Authorization": "Bearer " + member["token"]}
    assert api.get(cabinet + "/me", headers=signed).json()["login"] == form["login"]
    assert api.get(cabinet + "/streak", headers=signed).json()["length"] == 0
    for path in ("/me", "/streak"):
        for headers in (MARKER, old, {**old, **MARKER}, {"Authorization": "Bearer " + guest.json()["id"]}):
            assert api.get(cabinet + path, headers=headers).status_code == 401
    assert start(api).json() == guest.json()


def test_guest_flow_signed_map_and_private_routes(api):
    assert api.get(DIRECTIONS, headers=MARKER).status_code == 401
    start(api)
    assert api.get(DIRECTIONS).status_code == 401
    assert api.get(DIRECTIONS, headers=MARKER).json()["directions"]
    assert api.get("/api/v1/plan/ask", headers=MARKER).status_code == 401
    assert api.post("/api/v1/plan/future-feature", headers=MARKER, json={}).status_code == 401
    for path in ("/api/interview", "/api/v1/interview"):
        assert api.post(path, headers=MARKER, json={"answers": []}).json()["question"]
    profile = {"answers": [{"id": "interest", "text": "Хочу изучать Python"}]}
    plan = api.post("/api/v1/plan", headers=MARKER, json=profile).json()
    data = {"plan": plan, "track_id": plan["tracks"][0]["id"], "done": []}
    for action, extra in (("extend", {}), ("rehearse", {"position": 0}),
                          ("ask", {"message": "С чего начать изучение Python?"})):
        assert api.post("/api/v1/plan/" + action, headers=MARKER, json={**data, **extra}).status_code == 200
    assert api.post("/api/v1/skills/lab", headers=MARKER, json=data).status_code == 200
    plan["signature"] = "invalid"
    assert api.post("/api/v1/plan/extend", headers=MARKER, json=data).status_code == 409
    for path in ("cabinet/me", "cabinet/hr", "cabinet/game", "cabinet/streak", "cabinet/leaderboard",
                 "cabinet/step-checks?track=14", "method/visits", "hr/economy"):
        assert api.get("/api/v1/" + path, headers=MARKER).status_code in (401, 403)


@pytest.mark.parametrize("activity", ["Собираю ботов для телеги", "собираю БОТОВ для ТГ!"])
def test_guest_free_answers_stay_local_and_drive_signed_fit(api, monkeypatch, activity):
    async def no_cloud(*args, **kwargs):
        pytest.fail("Unknown-age profile must not call the external model")

    start(api)
    monkeypatch.setattr(main.app.state.coach, "choose", no_cloud)
    data = {"answers": [{"id": "interest", "text": activity},
                        {"id": "experience", "text": "Не хочу рисовать обложки друзьям"}]}
    response = api.post("/api/v1/plan", headers=MARKER, json=data)
    assert response.status_code == 200
    plan = response.json()
    portrait = plan["portrait"]
    assert "minor" not in portrait and plan["engine"] == "local"
    assert plan["tracks"][0]["id"] == "14" and plan["signature"]
    assert len(portrait["directionFit"]) == 36
    assert 0 < portrait["directionFit"]["14"] <= 100
    assert portrait["directionFit"]["18"] == 0
    assert activity not in response.text and site._remaining(IP) == 5


def test_guest_does_not_replace_auth_or_spend_cloud_quota(api, monkeypatch):
    start(api)
    for token in ("", "Basic nope", "Bearer ps1.invalid", "Bearer legacy"):
        assert api.get(DIRECTIONS, headers={**MARKER, "Authorization": token}).status_code == 401
    original = economy.measure
    decisions = []

    async def probe(request, call_next):
        if request.url.path == DIRECTIONS:
            decisions.append((site.is_guest(), await site.admit_ai()))
        return await original(request, call_next)

    monkeypatch.setattr(economy, "measure", probe)
    assert api.get(DIRECTIONS, headers=MARKER).status_code == 200
    assert decisions == [(True, False)] and site._remaining(IP) == 5
    form = {"login": "Student7", "password": "test-only-password", "consent": True}
    token = api.post("/api/v1/cabinet/register", json=form).json()["token"]
    signed = {**MARKER, "Authorization": "Bearer " + token}
    assert api.post(START, headers=signed, json={}).status_code == 403
    assert api.get(DIRECTIONS, headers=signed).status_code == 200
    assert decisions[-1] == (False, True) and site._remaining(IP) == 4
    assert api.post("/api/v1/cabinet/logout", headers=signed, json={}).status_code == 200
    assert api.get(DIRECTIONS, headers=signed).status_code == 401
    assert api.get(DIRECTIONS, headers=MARKER).status_code == 200
    assert decisions[-1] == (True, False) and site._remaining(IP) == 4
    assert not site.is_guest()
