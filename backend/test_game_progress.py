"""Independent sessions must converge even if an old browser replays its save."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import streaks
from cabinet_store import archive
from test_cabinet import BASE, call, create, isolated, journey, save
from test_student_auth import PAIR, FORM, SEED, api, bearer


EMPTY = dict(planet_seed=SEED, cities={}, practice={}, journals={})


def game(api, token, body=None, code=200):
    response = api.request("POST" if body is not None else "GET", BASE+"/game",
                           headers=bearer(token) if token else {}, json=body)
    assert response.status_code == code, response.text[:200]
    if code == 200:
        assert response.headers["cache-control"] == "no-store"
    return response.json()


def register():
    return call("/register", data={**FORM, "planet_seed": SEED})["token"]


def test_progress_is_private_and_survives_map_edits(api, journey):
    key = register()
    phone = call("/login", data=PAIR)["token"]
    assert game(api, phone) == {**EMPTY, "map_version": 0}
    first = {**EMPTY, "cities":{"14":6, "16":1}, "practice":{"14":["quiz-0"]},
             "journals":{"16":{"0":"Два\nслова"}}}
    assert game(api, key, first) == {**first, "map_version": 0}
    save(phone, journey)
    call("/preferences", phone, {"share": True})
    second = {**EMPTY, "cities":{"14":2, "16":2}, "practice":{"14":["lab-2","quiz-0","lab-2"]},
              "journals":{"16":{"0":"другой вариант", "1":"отчёт"}}}
    merged = {**EMPTY, "cities":{"14":6, "16":2}, "practice":{"14":["lab-2","quiz-0"]},
              "journals":{"16":{"0":"Два\nслова", "1":"отчёт"}}, "map_version":1}
    assert game(api, phone, second) == game(api, key, first) == game(api, phone) == merged
    assert "game" not in call("/me", key)
    with archive(write=False) as db:
        card, = db.public()
        assert "game" not in card and "отчёт" not in str(card)
    other = call("/register", data={**FORM, "login":"Сосед", "planet_seed":SEED})["token"]
    assert game(api, other) == {**EMPTY, "map_version": 0}
    call("/logout", key, {})
    game(api, key, code=401)
    assert game(api, phone) == merged


def test_simultaneous_devices(api):
    tokens = [register(), call("/login", data=PAIR)["token"]]
    start = Barrier(2)

    def send(i):
        start.wait(timeout=10)
        game(api, tokens[i], {**EMPTY, "cities":{"14":9+i}, "practice":{"36":[f"lab-{i}"]}})

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(send, range(2)))
    assert game(api, tokens[0]) == {**EMPTY, "map_version":0, "cities":{"14":10},
                                     "practice":{"36":["lab-0","lab-1"]}}


def test_only_new_single_live_mission_credits_server_calendar(api, monkeypatch):
    key = register()
    phone = call("/login", data=PAIR)["token"]
    def calendar():
        return api.get(BASE+"/streak", headers=bearer(phone)).json()
    game(api, key, {**EMPTY, "cities":{"16":1}, "practice":{"14":["quiz-0"]}})
    game(api, key, {**EMPTY, "cities":{"14":10}, "active":{"kind":"city","track":"14","id":10}})
    assert not calendar()["earned"]
    mission = {**EMPTY, "cities":{"16":2}, "active":{"kind":"city","track":"16","id":2}}
    assert "active" not in game(api, key, mission)
    assert calendar()["earned"] and calendar()["length"] == 1
    tomorrow = streaks.today() + timedelta(days=1)
    monkeypatch.setattr(streaks, "today", lambda: tomorrow)
    game(api, phone, mission)
    game(api, phone, {**mission, "cities":{"16":3}})
    assert not calendar()["earned"]
    game(api, phone, {**mission, "cities":{"16":4}, "active":{"kind":"city","track":"16","id":4},
                      "journals":{"16":{"4":"не пройдено"}}}, 422)
    assert not calendar()["earned"]
    game(api, phone, {**mission, "cities":{"16":4}, "active":{"kind":"city","track":"16","id":4}})
    assert calendar()["earned"] and calendar()["length"] == 2


def test_access_and_limits(api, monkeypatch):
    game(api, "", code=401)
    game(api, create(), code=403)
    key = register()
    for patch in ({"cities":{"37":1}}, {"cities":{"1":True}}, {"cities":{"14":11}},
                  {"practice":{"2":["quiz-3"]}}, {"practice":{"1":["lab-6"]}},
                  {"journals":{"16":{"2":"не пройдено"}}}, {"journals":{"14":{"0":"код"}}},
                  {"journals":{"16":{"0":"а"*901}}}, {"score":1000}):
        game(api, key, {**EMPTY, "cities":{"14":1, "16":1}, **patch}, 422)
    game(api, key, {**EMPTY, "planet_seed":"a"*32}, 409)
    assert game(api, key) == {**EMPTY, "map_version":0}
    call("/guardian", key, {"minor":True,"agree":True})
    call("/guardian", key, {"agree":False})
    game(api, key, code=403)
    game(api, key, EMPTY, 403)
    monkeypatch.setenv("PULSE_CABINET_PARTNER", "campus-b")
    game(api, key, code=401)
