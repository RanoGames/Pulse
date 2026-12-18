"""Login, session revocation and atomic conversion of anonymous student cabinets."""
from concurrent.futures import ThreadPoolExecutor
import json
from threading import Barrier

from fastapi.testclient import TestClient
import pytest

import cabinet
import cabinet_store
from cabinet_store import archive
import main
import student_auth
from test_cabinet import ADMIN, BASE, call, create, isolated, journey, save


PAIR = {"login":"Студент_77", "password":" учебный пароль "}
FORM = {**PAIR,"consent":True}
SEED = "da"*16


def bearer(token):
    return {"Authorization":"Bearer "+token}


@pytest.fixture
def api(monkeypatch, tmp_path):
    monkeypatch.setattr(cabinet_store,"HOME",tmp_path)
    monkeypatch.setenv("PULSE_ECONOMY_DB",str(tmp_path/"meter.sqlite"))
    monkeypatch.delenv("PULSE_HR_PARTNERS",raising=False)
    with TestClient(main.app) as client:
        yield client


def test_automatic_save_stops_when_visibility_changes_on_another_device(api, journey):
    key = call("/register",data=FORM)["token"]
    second = call("/login",data=PAIR)["token"]
    save(key,journey)
    call("/preferences",second,{"share":True})
    call("/versions",key,{"journey":journey,"version":1,"automatic":True},code=409)
    assert save(key,journey,version=1)["share"]


def test_registration_and_sign_in_preserve_password_verbatim(api):
    first = call("/register",data=FORM)
    assert first["state"]["login"]==PAIR["login"] and first["state"]["version"]==0
    assert first["token"].startswith("ps1.")
    assert call("/me",first["token"])==first["state"]
    call("/register",data={**FORM,"login":PAIR["login"].upper()},code=409)
    denied = call("/login",data={**PAIR,"password":PAIR["password"].strip()},code=401)
    assert call("/login",data={**PAIR,"login":"Другой"},code=401)==denied
    second = call("/login",data={**PAIR,"login":PAIR["login"].lower()})
    assert first["token"]!=second["token"] and first["state"]==second["state"]
    assert call("/logout",first["token"],method="POST")=={"logged_out":True}
    call("/me",first["token"],code=401)
    assert call("/me",second["token"])==first["state"]
    call("/hr",second["token"],code=403)
    assert api.get(BASE+"/portfolio",headers=bearer(first["token"])).status_code==401
    with archive() as db:
        db.execute("UPDATE pulse_student_sessions SET expires=0")
    call("/me",second["token"],code=401)


@pytest.mark.parametrize("changes",[
    {"login":"АБ"}, {"login":"x"*33}, {"login":" space"}, {"login":"user@mail"},
    {"login":"user/other"}, {"login":25}, {"password":"    abc"}, {"password":" "*20},
    {"password":4}, {"password":"c"*129}, {"email":"anyone@example.org"}, {"consent":1},
])
def test_bad_input_never_echoes_credentials(api, changes):
    body = {**FORM,**changes}
    response = api.post(BASE+"/register",json=body)
    assert response.status_code==422
    assert PAIR["login"] not in response.text and PAIR["password"] not in response.text
    assert "input" not in response.text
    assert "password" not in repr(cabinet.Registration(**FORM))


def test_anonymous_migration_retains_versions_and_invalidates_old_key(api, journey):
    guest = call("/create",data={"consent":True,"planet_seed":SEED})["token"]
    track = journey["plan"]["tracks"][0]
    journey["done"] = {track["id"]: [track["steps"][0]["id"]]}
    # A saved tick alone no longer earns a day. Retain a genuinely earned one.
    choices = track["scene"][0]["choices"]
    journey["played"] = {track["id"]: [next(i for i, choice in enumerate(choices) if choice["correct"])]}
    save(guest,journey)
    published = call("/preferences",guest,{"share":True})
    before = call("/hr",ADMIN)
    calendar = {"planet_seed":SEED,"days":["2025-01-02"],"steps":["1/dev-1234"]}
    confirmed = api.post(BASE+"/streak",headers=bearer(guest),json=calendar).json()
    assert confirmed["earned"] and confirmed["length"] == 1
    registered = call("/register",guest,{**FORM,"planet_seed":"a"*32})
    assert registered["state"]=={**published,"login":PAIR["login"]}
    assert call("/hr",ADMIN)==before
    assert PAIR["login"] not in json.dumps(before,ensure_ascii=False)
    call("/me",guest,code=401)
    call("/me",guest,method="DELETE",code=401)
    call("/register",guest,{**FORM,"login":"Замена"},code=401)
    call("/register",registered["token"],{**FORM,"login":"Замена"},code=409)
    call("/login",data={**PAIR,"login":"Замена"},code=401)
    assert api.post(BASE+"/streak",headers=bearer(guest),json=calendar).status_code==401
    restored = call("/login",data=PAIR)
    assert call("/versions/1",restored["token"])==journey
    sync = api.post(BASE+"/streak",headers=bearer(restored["token"]),json={**calendar,"days":[]})
    assert sync.json()["days"] == confirmed["days"]
    assert call("/me",restored["token"])["login"]==PAIR["login"]


def test_account_removal_revokes_sessions_and_frees_login(api):
    registration = call("/register",data=FORM)
    token = call("/login",data=PAIR)["token"]
    call("/me",token,method="DELETE")
    for key in [registration["token"],token]:
        call("/me",key,code=401)
    call("/login",data=PAIR,code=401)
    with archive(write=False) as db:
        for table in ["pulse_student_sessions","pulse_student_logins"]:
            assert not db.execute("SELECT 1 FROM "+table).fetchone()
    new = call("/register",data={**FORM,"password":"Другой пароль"})
    assert new["state"]["id"]!=registration["state"]["id"]
    call("/login",data=PAIR,code=401)


def test_secrets_and_session_limit(api,monkeypatch):
    monkeypatch.setattr(student_auth,"MAX_SESSIONS",2)
    first = call("/register",data=FORM)
    call("/register",data={**FORM,"login":"Стажёр"})
    for _ in range(2):
        second = call("/login",data=PAIR)
    call("/me",first["token"],code=401)
    call("/me",second["token"])
    with archive(write=False) as db:
        records = db.execute("SELECT password_record FROM pulse_student_logins").fetchall()
        assert len(records)==2 and len({row[0].split(":")[1] for row in records})==2
        for table in ["pulse_accounts","pulse_profiles","pulse_student_sessions","pulse_student_logins","pulse_auth_limits"]:
            rows = str(db.execute("SELECT * FROM "+table).fetchall())
            assert first["token"] not in rows and second["token"] not in rows and PAIR["password"] not in rows
            if table!="pulse_accounts":
                assert PAIR["login"] not in rows


def test_no_takeover_on_bad_bearer_or_duplicate_login(api):
    call("/register",data=FORM)
    account = create()
    call("/register",account,FORM,code=409)
    assert "login" not in call("/me",account)
    call("/register","unknown",{**FORM,"login":"Новичок"},code=401)
    assert api.post(BASE+"/register",headers=[("Authorization","Bearer "+account)]*2,json=FORM).status_code==401
    call("/logout",account,method="POST",code=401)
    call("/me",account)


@pytest.mark.parametrize("same_guest",[False,True])
def test_concurrent_claim_is_atomic(api,same_guest):
    key = create() if same_guest else None
    gate = Barrier(2)
    def attempt(number):
        name = "логин_"+str(number if same_guest else 1)
        gate.wait(timeout=10)
        return api.post(BASE+"/register",headers=bearer(key) if key else {},json={**FORM,"login":name})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt,range(2)))
    assert sorted(row.status_code for row in results)==[200,401 if same_guest else 409]
    with archive(write=False) as db:
        for table in ["pulse_accounts","pulse_profiles","pulse_student_logins","pulse_student_sessions"]:
            assert db.execute("SELECT count(*) FROM "+table).fetchone()==(1,)


def test_guardian_required_and_rechecked_after_signin(api, journey):
    call("/register",data={**FORM,"consent":False},code=403)
    call("/register",data={**FORM,"minor":True},code=403)
    key = call("/register",data=FORM)["token"]
    changed = call("/guardian",key,{"minor":True,"agree":True})
    assert changed["minor"] and changed["guardian"]
    save(key,journey)
    locked = call("/guardian",key,{"agree":False})
    again = call("/login",data=PAIR)
    assert call("/me",again["token"])==locked==again["state"]=={
        "locked":True,"minor":True,"guardian":False,"login":PAIR["login"]}
    call("/versions/1",again["token"],code=403)
    assert call("/guardian",again["token"],{"agree":True})["version"]==1
    adult = call("/register",data={**FORM,"login":"Другой"})["token"]
    save(adult,journey)
    call("/guardian",adult,{"minor":True,"agree":True},code=409)


def test_different_partners_and_demo(api,monkeypatch,tmp_path):
    monkeypatch.setenv("PULSE_HR_PARTNERS",json.dumps({
        "studio":{"name":"Учебная компания","token":"placeholder-for-studio-hr-only"}}))
    partner = {"X-Pulse-Partner":"studio"}
    home = call("/register",data=FORM)
    assert api.post(BASE+"/login",headers=partner,json=PAIR).status_code==401
    other = api.post(BASE+"/register",headers=partner,json=FORM).json()
    assert home["state"]["id"]!=other["state"]["id"]
    assert api.get(BASE+"/me",headers={**partner,**bearer(home["token"])}).status_code==401
    call("/me",other["token"],code=401)
    assert api.post(BASE+"/login",headers=partner,json=PAIR).json()["state"]==other["state"]
    secret = "demo-fixture-token-not-used-for-auth"
    (tmp_path/"hr-test.txt").write_text(secret,encoding="ascii")
    demo = {"X-Pulse-Demo-Student":cabinet_store.issue_demo_pass(secret)}
    for path, body in [("/register",FORM),("/login",PAIR)]:
        assert api.post(BASE+path,headers=demo,json=body).status_code==403


def test_failed_attempts_are_committed_and_throttled(api,monkeypatch):
    monkeypatch.setattr(student_auth,"MAX_ATTEMPTS",2)
    call("/register",data=FORM)
    for name in [PAIR["login"],PAIR["login"].lower()]:
        call("/login",data={"login":name,"password":"Неверный пароль"},code=401)
    blocked = api.post(BASE+"/login",json=PAIR)
    assert blocked.status_code==429 and int(blocked.headers["retry-after"])>0
    with archive() as db:
        db.execute("UPDATE pulse_auth_limits SET expires=0")
    assert call("/login",data=PAIR)["state"]["login"]==PAIR["login"]
