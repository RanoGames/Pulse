"""Signed maps, self-reported steps and recorded answers on an isolated account."""
from copy import deepcopy
from datetime import timedelta

import pytest

import main
import skill_lab
import streaks
from test_cabinet import call, isolated, save
from test_student_auth import FORM, api, bearer


@pytest.fixture
def student(api, monkeypatch):
    monkeypatch.setattr(main.provider, "credentials", "")
    monkeypatch.setattr(main.provider, "access_token", "")
    monkeypatch.setattr(main.app.state.coach, "local", "")
    monkeypatch.setenv("PULSE_TELEGRAM_ENABLED", "1")
    key = call("/register", data=FORM)["token"]
    api.headers.update(bearer(key))
    result = api.post("/api/v1/plan", json={"answers":[{"id":"interest","text":"Анализ данных и SQL"}]})
    assert result.status_code == 200
    plan = result.json()
    return key, {"plan":plan, "track_id":plan["tracks"][0]["id"]}


def test_plan_consumers_check_signed_evidence_and_done(api, student):
    _, payload = student
    track = payload["plan"]["tracks"][0]
    changed = deepcopy(payload)
    changed["plan"]["tracks"][0]["skills"][0]["status"] = "Подмена"
    step = track["steps"][0]["id"]
    for path, options in {
        "plan/extend": {}, "plan/add-direction": {"direction_id":"14"},
        "plan/ask": {"message":"Что делать дальше?"},
        "plan/adjust": {"hours":2}, "plan/interpret": {"position":0, "message":"Первый"},
        "plan/feed": {}, "plan/jobs": {}, "plan/vacancy": {"text":"SQL"},
        "plan/admission": {}, "plan/rehearse": {"position":0},
        "plan/clarify": {"skill":track["skills"][0]["name"], "level":"focus"},
        "exports/map.pdf": {}, "exports/map.pptx": {}, "exports/resume.pdf": {},
        "exports/next.ics": {}, "exports/calendar-links": {},
        "telegram/code": {}, "skills/lab": {},
    }.items():
        url = "/api/v1/" + path
        denied = api.post(url, json={**changed, **options})
        assert denied.status_code == 409 and "Карта устарела" in denied.json()["detail"], path
        duplicate = api.post(url, json={**payload, **options, "done":[step, step]})
        assert duplicate.status_code == 422 and "шаги" in duplicate.json()["detail"], path


def test_invalid_progress_never_reaches_ranking(api, student):
    key, payload = student
    role = payload["track_id"]
    step = payload["plan"]["tracks"][0]["steps"][0]["id"]
    journey = {"plan":payload["plan"], "selected":role, "done":{role:[step]}}
    save(key, journey)
    url = "/api/v1/cabinet/leaderboard"
    mine = api.post(url, json={"enabled":True}).json()["mine"]
    assert mine["score"] == 0
    for ids in ([step, step], [step, "unknown"]):
        save(key, {**journey, "done":{role:ids}}, version=1, code=422)
    for field, value in (("skills", []), ("lab", {"score":6, "total":6})):
        altered = deepcopy(journey)
        altered["plan"]["tracks"][0][field] = value
        save(key, altered, version=1, code=409)
    assert call("/me", key)["version"] == 1
    assert api.get(url).json()["mine"] == mine


def test_recorded_answers_cannot_be_replaced_by_a_different_local_choice(api, student):
    key, payload = student
    role = payload["track_id"]
    choices = payload["plan"]["tracks"][0]["scene"][0]["choices"]
    correct = next(i for i, choice in enumerate(choices) if choice["correct"])
    wrong = next(i for i, choice in enumerate(choices) if not choice["correct"])
    result = api.post("/api/v1/plan/adjust", json={**payload, "played":[wrong]})
    assert result.status_code == 200
    plan = result.json()["proposal"]["plan"]
    assert plan["tracks"][0]["attempt"] == [wrong]
    journey = {"plan":plan, "selected":role}
    save(key, {**journey, "played":{role:[correct]}}, code=409)
    body = {"plan":plan, "track_id":role}
    assert api.post("/api/v1/plan/jobs", json={**body, "played":{role:[correct]}}).status_code == 409
    assert api.post("/api/v1/exports/resume.pdf", json={**body, "played":[correct]}).status_code == 409
    # Importing just a signed map and saving a new draft answer both remain supported.
    save(key, journey)
    save(key, {**journey, "played":{role:[wrong, 0]}}, version=1)


def calendar(api):
    log = api.get("/api/v1/cabinet/streak")
    assert log.status_code == 200
    return log.json()["days"]


def test_lab_credits_only_a_fresh_correct_response(api, student, monkeypatch):
    _, payload = student
    path = "/api/v1/skills/lab"
    prompt = api.post(path, json=payload).json()["next"]
    good = skill_lab.exercises(payload["plan"]["tracks"][0])[0][1]
    choice = prompt["options"].index(good)
    correct = {**payload, "action":"answer", "answer":choice}
    assert api.post(path, json={**correct, "days":["2020-01-01"]}).status_code == 422
    assert api.post(path, json={**correct, "selected":[0]}).status_code == 409
    assert api.post(path, json={**correct, "answer":1-choice}).status_code == 200
    # Anonymous clients can still practise, but no account gets the credit.
    anonymous = api.post(path, json=correct, headers={"Authorization":""}).json()
    restored = {**payload, "action":"show", "selected":anonymous["selected"], "proof":anonymous["proof"]}
    assert api.post(path, json=restored).status_code == 200
    assert api.post(path, json=correct, headers={"X-Pulse-Practice":"demo"}).status_code == 200
    assert calendar(api) == []
    now = streaks.today()
    monkeypatch.setattr(streaks, "today", lambda:now)
    assert api.post(path, json=correct).status_code == 200
    assert api.post(path, json=correct).status_code == 200
    assert calendar(api) == [now.isoformat()]
    tomorrow = now + timedelta(days=1)
    monkeypatch.setattr(streaks, "today", lambda:tomorrow)
    assert api.post(path, json=restored).status_code == 200
    assert calendar(api) == [now.isoformat()]
    assert api.post(path, json=correct).status_code == 200
    assert calendar(api) == [now.isoformat()]


def test_full_interview_response_required_to_credit_practice(api, student):
    _, payload = student
    path = "/api/v1/plan/rehearse"
    body = {**payload, "position":0}
    assert api.post(path, json=body).status_code == 200
    incomplete = api.post(path, json={**body, "answer":"В учебном проекте я люблю синюю морковь"})
    assert incomplete.json()["feedback"]["missing"]
    assert calendar(api) == []
    complete = {**body, "answer":"Я собрал отчёт для учебного проекта и сократил время на 20 процентов."}
    assert not api.post(path, json=complete).json()["feedback"]["missing"]
    assert len(calendar(api)) == 1


def test_quick_quiz_needs_a_correct_answer_to_credit_practice(api, student):
    _, payload = student
    path = "/api/v1/plan/adjust"
    assert api.post(path, json={**payload, "hours":2}).status_code == 200
    wrong = api.post(path, json={**payload, "soft":[0,1,0]})
    assert not any(row["correct"] for row in wrong.json()["feedback"])
    assert calendar(api) == []
    right = api.post(path, json={**payload, "soft":[0,1,1]})
    assert sum(row["correct"] for row in right.json()["feedback"]) == 1
    assert len(calendar(api)) == 1
