"""Independent sessions must converge even if an old browser replays its save."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import streaks
from cabinet_store import archive
from game_progress import TASKS, record_practice
from student_auth import resolve
from test_cabinet import BASE, call, create, isolated, journey, save
from test_student_auth import PAIR, FORM, SEED, api, bearer


EMPTY = dict(planet_seed=SEED, cities={}, practice={}, journals={}, map_version=0, verified={}, scenes={})
FIRST = dict(planet_seed=SEED, track="16", id=1, answers=["4", "1"])
PYTHON = dict(planet_seed=SEED, track="14", id=1, answers=['print("Аврора")'])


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
    assert game(api, phone) == EMPTY
    # Previously synced private data is retained. The old POST protocol cannot add to it.
    owner = resolve(key)
    old = {"cities": {"14": 6, "16": 1}, "practice": {"14": ["quiz-0"]},
           "journals": {"16": {"0": "Два\nслова"}}}
    with archive() as db:
        user = db.one(owner)
        user["game"] = old
        db.put(owner, user)
    assert game(api, phone) == {**EMPTY, **old}
    game(api, key, {**old, "planet_seed": SEED}, 422)
    save(phone, journey)
    call("/preferences", phone, {"share": True})
    second = {**FIRST, "id": 2, "answers": TASKS["16"][1]["answers"]}
    merged = game(api, phone, second)
    assert merged["map_version"] == 1 and merged["cities"] == {"14": 6, "16": 2}
    assert merged["journals"] == {"16": {"0": "Два\nслова", "1": TASKS["16"][1]["note"]}}
    assert merged["practice"] == old["practice"]
    assert game(api, key, FIRST) == game(api, phone) == merged
    assert "game" not in call("/me", key)
    with archive(write=False) as db:
        card, = db.public()
        assert "game" not in card and "слова" not in str(card)
        assert db.one(owner)["game"]["journals"] == old["journals"]
    other = call("/register", data={**FORM, "login":"Сосед", "planet_seed":SEED})["token"]
    assert game(api, other) == EMPTY
    game(api, other, second, 409)
    call("/logout", key, {})
    game(api, key, code=401)
    assert game(api, phone) == merged


def test_no_source_or_free_text_in_saved_account_or_responses(api):
    key = register()
    owner = resolve(key)
    assert game(api, key, PYTHON)["journals"] == {}
    game(api, key, {**FIRST, "track": "1", "answers": TASKS["1"][0]["answers"][::-1]})
    response = "СКОЛЬКО музыкантов? Привезёте  своё пианино?"
    second = {**FIRST, "track": "1", "id": 2, "answers": [response]}
    for bad in ("сколько музыкантов", "сколькомузыкантовпривезутпианино", response + "а"*700):
        assert bad not in str(game(api, key, {**second, "answers": [bad]}, 422))
    result = game(api, key, second)
    assert result["cities"] == {"14": 1, "1": 2}
    assert result["journals"] == {"1": {"0": TASKS["1"][0]["note"]}}
    with archive(write=False) as db:
        user = db.one(owner)
        assert user["game"] == {"cities": result["cities"]}
        for text in (response, PYTHON["answers"][0]):
            assert text not in str(user) and text not in str(result)


def test_simultaneous_devices(api):
    tokens = [register(), call("/login", data=PAIR)["token"]]
    start = Barrier(2)

    def send(i):
        start.wait(timeout=10)
        game(api, tokens[i], FIRST)
        if i:
            game(api, tokens[i], PYTHON)

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(send, range(2)))
    assert game(api, tokens[0]) == {**EMPTY, "cities": {"16": 1, "14": 1},
                                    "journals": {"16": {"0": TASKS["16"][0]["note"]}}}


def test_only_new_valid_mission_credits_server_calendar(api, monkeypatch):
    key = register()
    phone = call("/login", data=PAIR)["token"]

    def calendar():
        return api.get(BASE+"/streak", headers=bearer(phone)).json()

    forged = {"planet_seed": SEED, "cities": {"16": 1}, "practice": {"14": ["quiz-0"]},
              "journals": {}, "active": {"kind": "city", "track": "16", "id": 1}}
    game(api, key, forged, 422)
    second = {**PYTHON, "id": 2, "answers": ["power = 100\nprint(power)"]}
    game(api, key, second, 409)
    game(api, key, {**FIRST, "answers": ["1", "4"]}, 422)
    game(api, key, {**PYTHON, "answers": ['print("Авроа")']}, 422)
    assert game(api, phone) == EMPTY
    assert not calendar()["earned"]
    game(api, key, PYTHON)
    game(api, key, FIRST)
    assert calendar()["earned"] and calendar()["length"] == 1
    tomorrow = streaks.today() + timedelta(days=1)
    monkeypatch.setattr(streaks, "today", lambda: tomorrow)
    game(api, phone, PYTHON)
    game(api, phone, FIRST)
    game(api, phone, {**second, "journals": {"16": {"1": "не пройдено"}}}, 422)
    assert not calendar()["earned"]
    game(api, phone, second)
    assert calendar()["earned"] and calendar()["length"] == 2


def test_practice_only_from_server_grader(api):
    key = register()
    owner = resolve(key)
    game(api, key, {**FIRST, "practice": {"14": ["quiz-0"]}}, 422)
    with archive() as db:
        user = db.one(owner)
        for track, task in (("37", "lab-2"), ("1", "interview-6"), ("1", "quiz-3")):
            assert not record_practice(user, track, task)
        assert record_practice(user, "14", "quiz-0")
        assert not record_practice(user, "14", "quiz-0")
        assert record_practice(user, "14", "lab-5")
        assert record_practice(user, "14", "interview-3")
        db.put(owner, user)
    assert game(api, key, FIRST)["practice"] == {"14": ["interview-3", "lab-5", "quiz-0"]}


def test_access_and_limits(api, monkeypatch):
    game(api, "", code=401)
    game(api, create(), code=403)
    key = register()
    for patch in ({"track": "37"}, {"track": 16}, {"id": True}, {"id": 11}, {"id": 0},
                  {"cities": {"16": 1}}, {"score": 1000}, {"verified": {}}, {"scenes": {}},
                  {"answers": []}, {"answers": [4, 1]}, {"answers": ["4", "1", "1"]},
                  {"answers": ["1"]*37}, {"answers": ["а"*1501]}, {"answers": ["а"*800]*2}):
        game(api, key, {**FIRST, **patch}, 422)
    game(api, key, {**FIRST, "planet_seed":"a"*32}, 409)
    assert game(api, key) == EMPTY
    call("/guardian", key, {"minor":True,"agree":True})
    call("/guardian", key, {"agree":False})
    game(api, key, code=403)
    game(api, key, FIRST, 403)
    monkeypatch.setenv("PULSE_CABINET_PARTNER", "campus-b")
    game(api, key, code=401)
