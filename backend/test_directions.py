"""Student-selected tracks stay in one signed plan and one cabinet journey."""
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient

import cabinet
import main
import methodology
import trajectory


api = TestClient(main.app)
prefix = "/api/v1/plan"


@pytest.fixture(autouse=True)
def offline(monkeypatch, tmp_path):
    monkeypatch.setattr(main.provider, "credentials", "")
    monkeypatch.setattr(main.provider, "access_token", "")
    monkeypatch.setattr(main.app.state.coach, "local", "")
    monkeypatch.delenv("PULSE_CABINET_POSTGRES", raising=False)
    monkeypatch.delenv("PULSE_OPPORTUNITIES_PATH", raising=False)
    monkeypatch.setenv("PULSE_CABINET_DB", str(tmp_path / "test.sqlite3"))
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "meter.sqlite3"))


def original(**options):
    response = api.post(prefix, json={"answers":[{"id":"interest","text":"Анализ данных, SQL и дизайн интерфейсов"}],
                                      **options})
    assert response.status_code == 200
    plan = response.json()
    assert len(plan["tracks"]) == 2
    assert "14" not in {t["id"] for t in plan["tracks"]}
    return plan


def submit(plan, path="/add-direction", status=200, **options):
    body = {"plan":plan, "track_id":plan["tracks"][0]["id"], "done":[], **options}
    response = api.post(prefix+path, json=body)
    assert response.status_code == status, response.text[:160]
    return response.json()


def test_extended_journey_keeps_ids_and_rejects_tampering():
    plan = original()
    initial = plan["tracks"][0]
    done = [step["id"] for step in initial["steps"]]
    upgraded = submit(plan, "/extend", done=done)["plan"]
    assert upgraded["stepLimit"] == 10 and upgraded["signature"] != plan["signature"]
    for previous, track in zip(plan["tracks"], upgraded["tracks"]):
        assert track["steps"][:3] == previous["steps"]
        assert len(track["steps"]) == 10
    assert submit(upgraded, "/extend", done=done)["plan"] == upgraded
    # Both original and extended signatures remain independently valid.
    submit(plan, "/extend", done=[upgraded["tracks"][0]["steps"][-1]["id"]], status=422)
    submit(upgraded, "/extend", done=done*2, status=422)
    forged = deepcopy(upgraded)
    forged["tracks"][0]["steps"][9]["title"] = "Подмена"
    submit(forged, "/extend", status=409)
    assert len(submit(upgraded, direction_id="14")["plan"]["tracks"][-1]["steps"]) == 10


@pytest.mark.parametrize("year", ["2", "10 класс"])
def test_extended_catalogue_roundtrip(year):
    plan = original(education={"year":year}, minor=year!="2")
    for record in api.get(prefix+"/directions").json()["directions"]:
        if not any(t["id"] == record["id"] for t in plan["tracks"]):
            plan = submit(plan, direction_id=record["id"])["plan"]
    plan = submit(plan, "/extend")["plan"]
    marks = {}
    for track in plan["tracks"]:
        ids = [step["id"] for step in track["steps"]]
        assert len(ids) == len(set(ids)) == 10, track["id"]
        assert not set(ids).intersection(s["id"] for s in track["continuation"])
        for step in track["steps"]:
            card = trajectory.catalog_item(step["id"])
            assert step["description"] and step["skill"]
            assert all(card[k] == step[k] for k in ("title", "kind", "url", "source"))
        marks[track["id"]] = ids
    assert len(marks) == 36
    journey = cabinet.Journey(plan=plan, selected=next(iter(marks)), started=list(marks), done=marks)
    assert cabinet.validate(journey)["done"] == marks


def test_extended_catalogue_withdrawn_rows(monkeypatch):
    from study_steps import PATHS
    plan = original()
    track = plan["tracks"][0]
    before = deepcopy(track["steps"])
    for row in PATHS[int(track["id"])]:
        monkeypatch.delitem(trajectory.CATALOG, f"dev-{row}")
    trajectory.extend_track(track)
    assert track["steps"] == before


def test_fit_covers_catalog_and_is_independent_of_enrolment():
    plan = original()
    scores = plan["portrait"]["directionFit"]
    catalog = api.get(prefix + "/directions").json()["directions"]
    assert set(scores) == {row["id"] for row in catalog}
    assert all(type(v) is int and 0 <= v <= 100 for v in scores.values())
    assert scores["3"] > scores["14"]
    assert scores["16"] > scores["18"]
    assert original()["portrait"]["directionFit"] == scores
    with_tests = original(tests={"logic":10, "numeric":12})["portrait"]["directionFit"]
    assert with_tests["3"] > scores["3"] and with_tests["16"] == scores["16"]
    added = submit(plan, direction_id="14")["plan"]
    assert added["portrait"]["directionFit"] == scores
    new = submit(added, "/adjust", correction="Хочу создавать сервисы на Python")["proposal"]["plan"]
    assert new["tracks"] == added["tracks"]
    assert new["portrait"]["directionFit"]["14"] > scores["14"]
    assert new["portrait"]["directionFit"]["16"] == scores["16"]
    plan["portrait"]["directionFit"]["14"] = 100
    submit(plan, direction_id="14", status=409)


def test_fit_reacts_once_to_practice_and_ignores_the_order_of_tracks():
    plan = original()
    initial = plan["portrait"]["directionFit"]
    first = plan["tracks"][0]
    correct = [next(i for i, choice in enumerate(q["choices"]) if choice["correct"]) for q in first["scene"]]
    tested = submit(plan, "/adjust", played=correct)["proposal"]["plan"]
    updated = tested["portrait"]["directionFit"]
    assert updated[first["id"]] > initial[first["id"]]
    repeated = submit(tested, "/adjust", played=correct, hours=2)["proposal"]["plan"]
    assert repeated["portrait"]["directionFit"] == updated
    for one, two in (("9","14"), ("14","9")):
        added = submit(tested, direction_id=one)["plan"]
        added = submit(added, direction_id=two)["plan"]
        assert added["portrait"]["directionFit"] == updated


def test_fit_uses_only_available_evidence_and_respects_exclusions():
    unknown = api.post(prefix, json={"answers":[{"id":"interest","text":"Пока не знаю"}]}).json()
    assert unknown["portrait"]["directionFit"] == {}
    plan = original()
    removed = submit(plan, "/adjust", dismiss="product", keep_directions=True)["proposal"]["plan"]
    assert removed["portrait"]["directionFit"]["16"] == 0
    assert removed["portrait"]["directionFit"]["3"] == plan["portrait"]["directionFit"]["3"]
    rejected = submit(plan, "/adjust", correction="Не хочу Python, хочу изучать Java")["proposal"]["plan"]
    assert rejected["portrait"]["directionFit"]["14"] == 0
    assert rejected["portrait"]["directionFit"]["9"] > 0


def test_fit_from_old_signed_portrait_uses_its_saved_axes():
    from routes import sign
    plan = original()
    plan.pop("signature")
    plan["portrait"].pop("directionFit")
    plan["portrait"].pop("roleSignals")
    plan["signature"] = sign(plan)
    restored = submit(plan, direction_id="14")["plan"]
    fit = restored["portrait"]["directionFit"]
    assert len(fit) == 36
    assert fit["3"] > fit["30"]


def test_choose_python_and_keep_previous_work():
    plan = original(tests={"logic":8,"numeric":9})
    first = plan["tracks"][0]
    done = [first["steps"][0]["id"]]
    plan = submit(plan, "/adjust", done=done, hours=2)["proposal"]["plan"]
    response = api.get(prefix+"/directions")
    assert response.status_code == 200
    found = next(t for t in response.json()["directions"] if t["id"] == "14")
    assert found["title"] == "Разработчик Python" and "Python" in found["skills"]
    new = submit(plan, done=done, direction_id="14")["plan"]
    assert new["tracks"][:-1] == plan["tracks"]
    assert new["portrait"] == plan["portrait"]
    assert new["signature"] != plan["signature"] and new["version"] == plan["version"] + 1
    added = new["tracks"][-1]
    assert added["added"] and added["title"] == found["title"]
    assert {s["name"] for s in added["skills"]} == set(found["skills"])
    assert len(added["steps"]) == 3
    for step in added["steps"] + added["continuation"]:
        entry = trajectory.catalog_item(step["id"])
        assert all(entry[k] == step[k] for k in ("kind","title","url"))
    revised = submit(new, "/adjust", track_id="14", confirm="code")["proposal"]
    assert revised["track_id"] == "14" and revised["plan"]["tracks"] == new["tracks"]
    assert submit(new, "/ask", message="Почему мне подходит третье направление?")["track_id"] == "14"
    updated = submit(new, "/adjust", track_id="14", hours=3)["proposal"]["plan"]
    assert updated["tracks"][-1]["hours"] == 3
    assert updated["tracks"][0]["hours"] == 2


def test_no_forged_plans_or_duplicates():
    plan = original()
    submit(plan, status=409, direction_id=plan["tracks"][1]["id"])
    submit(plan, status=422, direction_id="99")
    submit(plan, status=422, direction_id="14", done=["fake-step"])
    submit(plan, status=422, direction_id="14", minor=False)
    forged = deepcopy(plan)
    forged["portrait"]["minor"] = True
    submit(forged, status=409, direction_id="14")
    bad = submit(plan, direction_id="14")["plan"]
    bad["tracks"][-1]["title"] = "Недостоверная роль"
    submit(bad, "/feed", status=409, track_id="14")


def test_archived_and_methodology(monkeypatch):
    plan = original()
    rule = {"first":"Git", "note":"Проверь первый коммит", "archived":False}
    monkeypatch.setattr(methodology, "read_optional", lambda:{**methodology.DEFAULT,
                        "version":3,"paths":{"14":rule}})
    added = submit(plan, direction_id="14")["plan"]["tracks"][-1]
    assert added["methodVersion"] == 3 and added["mentorNote"] == rule["note"]
    assert added["steps"][0]["skill"] == "Git"
    rule["archived"] = True
    assert "14" not in {t["id"] for t in api.get(prefix+"/directions").json()["directions"]}
    submit(plan, status=422, direction_id="14")


def test_school_and_cabinet_limits():
    plan = original(education={"year":"10 класс"}, minor=True)
    catalog = api.get(prefix+"/directions?school=true").json()
    available = [r for r in catalog["directions"] if r["id"] not in {t["id"] for t in plan["tracks"]}]
    assert catalog["limit"] == len(catalog["directions"]) == 36
    for record in available:
        plan = submit(plan, direction_id=record["id"])["plan"]
        added = plan["tracks"][-1]
        assert added["school_area"] and added["school"]
        assert set(record["skills"]) == {s["name"] for s in added["skills"]}
        assert plan["portrait"]["minor"] and plan["portrait"]["grade"] == "10 класс"
    all_done = {t["id"]:[s["id"] for s in t["steps"]] for t in plan["tracks"]}
    j = cabinet.Journey(plan=plan, selected=plan["tracks"][2]["id"], started=list(all_done), done=all_done,
                        played={t["id"]:[0,1] for t in plan["tracks"]})
    assert cabinet.validate(j)["done"] == all_done
    submit(plan, "/jobs", started=j.started, played=j.played, all_done=all_done, done=all_done[j.started[0]])
    submit(plan, status=409, direction_id="99")


def test_full_map_and_long_comparisons_round_trip():
    plan = original(minor=False)
    for record in api.get(prefix+"/directions").json()["directions"]:
        if not any(t["id"] == record["id"] for t in plan["tracks"]):
            plan = submit(plan, direction_id=record["id"])["plan"]
    started = [t["id"] for t in plan["tracks"]]
    assert len(set(started)) == 36
    done = {t["id"]:[t["steps"][0]["id"]] for t in plan["tracks"]}
    j = cabinet.Journey(plan=plan, selected=started[0], started=started, done=done).model_dump(exclude_none=True)
    root = "/api/v1/cabinet"
    token = api.post(root+"/create", json={"consent":True}).json()["token"]
    auth = {"Authorization":"Bearer "+token}
    assert api.post(root+"/versions", headers=auth, json={"version":0,"journey":j}).status_code == 200
    assert api.get(root+"/versions/1", headers=auth).json() == j

    path = root+"/conversations"
    question = "Сравни направления"
    for n in (12, 20, 36):
        ids = started[:n]
        result = submit(plan, "/ask", message=question, context_tracks=ids, done=done[ids[0]],
                        context_done={i:done[i] for i in ids})
        answer = result["answer"]
        assert all(t["title"] in answer for t in plan["tracks"][:n])
        assert answer.count("1 из 3") == n
        messages = [{"role":"user","text":question}, {"role":"assistant","text":answer}]
        body = {"version":1,"track":ids[0],"consent":True,"context_tracks":ids,"messages":messages}
        saved = api.post(path, headers=auth, json=body)
        assert saved.status_code == 200
        restored = api.get(path+"/"+saved.json()["id"], headers=auth).json()
        assert restored["context_tracks"] == ids
        assert restored["messages"][1]["text"] == answer

    assert len(answer) > 1800
    for change in ({"context_tracks":ids[:2]}, {"context_tracks":ids+["99"]},
                   {"messages":[{"role":"user","text":"А"*1801}, messages[1]]},
                   {"messages":[messages[0], {"role":"assistant","text":"А"*4097}]},
                   {"messages":[messages[0], {"role":"assistant","text":answer+" Мой телефон 88005553535"}]}):
        assert api.post(path, headers=auth, json={**body,**change}).status_code == 422


def test_revise_interests_preserves_selected_routes():
    plan = original()
    proposal = submit(plan, "/adjust", keep_directions=True, correction="Хочу писать код на Python")["proposal"]
    assert proposal["plan"]["tracks"] == plan["tracks"]
    assert proposal["plan"]["portrait"]["axes"] != plan["portrait"]["axes"]
    moved = submit(plan, "/ask", message="Хочу перейти на Python")["proposal"]
    assert moved["track_id"] == "14"
    assert moved["plan"]["tracks"][:-1] == plan["tracks"]
    assert moved["plan"]["tracks"][-1]["added"]
