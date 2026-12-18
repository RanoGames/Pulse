"""Only fresh, server-graded evidence can affect the published score."""
from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor

import cabinet_store
import step_checks
import student_auth
from test_cabinet import BASE, call, isolated, journey, save
from test_leaderboard import board, progress, register
from test_student_auth import api, bearer


URL = BASE + "/step-checks"


def setup_student(journey, name="TestLearner"):
    key = register(name, planet_seed="dd"*16)
    save(key, progress(journey, 1))
    track = journey["plan"]["tracks"][0]
    return key, dict(track=track["id"], step=track["steps"][0]["id"], signature=journey["plan"]["signature"])


def issue(api, key, journey, data):
    response = api.post(URL+"/start", headers=bearer(key), json=data)
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    body = response.json()
    assert set(body) == {"challenge", "questions"}
    track = journey["plan"]["tracks"][0]
    bank = step_checks.question_bank(track, track["steps"][0])
    answers = []
    assert len(body["questions"]) == 3
    for q, (prompt, options) in zip(body["questions"], bank, strict=True):
        assert set(q) == {"prompt", "options"} and q["prompt"] == prompt
        assert sorted(q["options"]) == sorted(options)
        answers.append(q["options"].index(options[0]))
    return dict(**data, challenge=body["challenge"], answers=answers)


def test_one_confirmed_material_across_devices_and_maps(api, journey):
    key, data = setup_student(journey)
    assert board(api, key, enabled=True)["mine"]["score"] == 0
    assert api.get(BASE+"/streak", headers=bearer(key)).json()["length"] == 0
    assert api.get(URL, params={"track":data["track"]}, headers=bearer(key)).json() == {
        "verified": {}, "available": [data["step"]]}
    packet = issue(api, key, journey, data)
    assert "check_attempts" not in call("/me", key)
    old = deepcopy(packet)
    old["answers"][0] = (old["answers"][0] + 1) % 4
    assert not api.post(URL+"/answer", headers=bearer(key), json=old).json()["passed"]
    assert api.post(URL+"/answer", headers=bearer(key), json=packet).status_code == 409
    assert board(api, key)["mine"]["score"] == 0
    packet = issue(api, key, journey, data)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: api.post(URL+"/answer", headers=bearer(key), json=packet), range(2)))
    assert sorted(r.status_code for r in results) == [200, 409]
    assert next(r for r in results if r.status_code == 200).json()["passed"]
    assert api.post(URL+"/start", headers=bearer(key), json=data).status_code == 409
    assert board(api, key)["mine"]["score"] == 1
    assert api.get(BASE+"/streak", headers=bearer(key)).json()["length"] == 1
    assert api.get(BASE+"/game", headers=bearer(key)).json()["verified"] == {data["track"]: [data["step"]]}
    save(key, journey, version=1)
    assert board(api, key)["mine"]["score"] == 1
    assert api.get(URL, params={"track":data["track"]}, headers=bearer(key)).json() == {
        "verified": {data["step"]: "quiz"}, "available": []}


def test_binding_and_limits(api, journey, monkeypatch):
    key, data = setup_student(journey)
    other, _ = setup_student(journey, "OtherLearner")
    assert api.get(URL, params={"track":data["track"]}).status_code == 401
    assert api.post(URL+"/start", headers=bearer(key), json=dict(data, score=1)).status_code == 422
    assert api.post(URL+"/start", headers=bearer(key), json=dict(data, signature="old")).status_code == 409
    packet = issue(api, key, journey, data)
    def submit(who, body):
        return api.post(URL+"/answer", headers=bearer(who), json=body)
    assert submit(other, packet).status_code == 409
    assert submit(key, dict(packet, answers=[True, False, True])).status_code == 422
    monkeypatch.setattr(step_checks, "TTL", -1)
    expired = issue(api, key, journey, data)
    assert submit(key, expired).status_code == 409
    assert submit(key, packet).status_code == 409
    monkeypatch.setattr(step_checks, "TTL", 60)
    for _ in range(3):
        packet = issue(api, key, journey, data)
        packet["answers"][1] = -1
        assert not submit(key, packet).json()["passed"]
    assert api.post(URL+"/start", headers=bearer(key), json=data).status_code == 429
    assert board(api, key, enabled=True)["mine"]["score"] == 0
    stale = issue(api, other, journey, data)
    save(other, journey, version=1)
    assert submit(other, stale).status_code == 409


def test_rebuild_legacy_score_and_keep_partner_evidence(api, journey):
    key, data = setup_student(journey)
    owner = student_auth.resolve(key)
    board(api, key, enabled=True)
    with cabinet_store.archive() as db:
        user = db.one(owner)
        user["progress_sources"] = {data["step"]: "partner"}
        db.put(owner, user)
        db.execute("UPDATE pulse_ranking SET score=11,completed=11")
        db.execute("UPDATE pulse_ranking_versions SET version=1")
    assert board(api, key)["mine"]["score"] == 1
    assert board(api, key, data["track"])["mine"]["completed"] == 1
    save(key, dict(journey, selected=journey["plan"]["tracks"][1]["id"]), version=1)
    assert board(api, key)["mine"]["score"] == 1


def test_bank_consistency(journey):
    for case in step_checks.PRACTICE.values():
        assert sum(c["correct"] for c in case["choices"]) == 1
    for role in step_checks.ROLE:
        track = {**journey["plan"]["tracks"][0], "id":str(role)}
        for row, (skill, task) in step_checks.EXERCISES.items():
            step = dict(id=f"dev-{row}", title=skill, skill=skill, description=task)
            bank = step_checks.question_bank(track, step)
            assert len(bank) == 3
            for prompt, options in bank:
                assert prompt and len(options) == len(set(options)) >= 2
