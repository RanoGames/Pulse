"""Synthetic model replies, real HTTP middleware, budget and plan signing."""
import asyncio
import json
from types import SimpleNamespace
import pytest

import economy
import gigachat
import interview_ai
import main
import site_stats
from test_guest_access import api, start, MARKER, IP

PLAN = "/api/v1/plan"
OPT = {**MARKER,"X-Pulse-Steps":"10","X-Pulse-Interview-AI":"1"}
FORM = {"finish":True, "education":{"year":"1","area":"Личные заметки"},
        "answers":[{"id":"interest","text":"Мне нравится замечать, на каком экране человек растерялся",
                    "question":"не передавать вопрос"},
                   {"id":"trial","text":"Я бы переставил элементы так, чтобы заказ занимал два касания"}]}
GOOD = {"primary":16,"first":[1,2],"alternative":17,"second":[1]}


@pytest.fixture
def model(api,monkeypatch):
    start(api)
    monkeypatch.setenv("PULSE_CACHE_TTL","300")
    monkeypatch.setenv("PULSE_SESSION_TOKEN_LIMIT","8000")
    monkeypatch.setenv("GIGACHAT_SCOPE","GIGACHAT_API_PERS")
    monkeypatch.setattr(main.provider,"credentials","offline-test")
    state = SimpleNamespace(available=True,reply=json.dumps(GOOD),sent=[])
    async def allowed():
        return state.available

    async def fake(system,prompt,tokens,bill,*,schema):
        if not await bill.dispatch():
            gigachat.failure.set("quota")
            return None
        assert not await bill.dispatch()
        assert schema == interview_ai.SCHEMA and system == interview_ai.SYSTEM
        state.sent.append(prompt)
        if isinstance(state.reply,Exception):
            raise state.reply
        return state.reply
    monkeypatch.setattr(main.provider,"survey_available",allowed)
    monkeypatch.setattr(main.provider,"_generate",fake)
    return state


def submit(api,data=FORM,headers=OPT):
    response=api.post(PLAN,json=data,headers=headers)
    assert response.status_code==200, response.text[:150]
    body=response.json()
    assert body["signature"] and len(body["tracks"])==2
    return body


def test_analysis_changes_the_actual_signed_plan_and_survives_a_retry(api,model):
    before=submit(api,headers=MARKER)
    assert not model.sent and "interviewAI" not in before["portrait"]
    plan=submit(api)
    assert len(model.sent)==1
    assert "личные заметки" not in model.sent[0].lower()
    assert "не передавать" not in model.sent[0] and "растерялся" in model.sent[0]
    assert "растерялся" not in json.dumps(plan,ensure_ascii=False)
    assert [t["id"] for t in plan["tracks"]]==["16","17"]
    assert all(len(t["steps"])==10 for t in plan["tracks"])
    p=plan["portrait"]
    assert p["interviewAI"]["status"]=="used" and plan["engine"]=="gigachat"
    assert set(p["interviewAI"]["reasons"])=={"16","17"}
    assert p["directionFit"]["16"]>before["portrait"]["directionFit"].get("16",0)
    assert len(p["directionFit"])==36 and "minor" not in p
    assert submit(api)["portrait"]["directionFit"]==p["directionFit"]
    assert len(model.sent)==1 and site_stats._remaining(IP)==5
    request={"plan":plan,"track_id":"16","done":[]}
    assert api.post(PLAN+"/extend",headers=MARKER,json=request).status_code==200
    p["directionFit"]["16"]=103
    assert api.post(PLAN+"/extend",headers=MARKER,json=request).status_code==409


@pytest.mark.parametrize("data",[
    {**FORM,"minor":True},
    {**FORM,"education":{"year":"10 класс"}},
    {**FORM,"answers":[{"id":"interest","text":"Хочу рисовать, меня зовут Алёна"}]},
    {**FORM,"answers":[{"id":"interest","text":"Мне 16 лет и я делаю сайты"}]},
    {**FORM,"answers":[{"id":"interest","text":"Мой пример на https://example.com и ещё я рисую"}]},
    {**FORM,"answers":[{"id":"interest","text":"Мой адрес почты artist@example.com, делаю макеты"}]},
])
def test_private_profiles_do_not_call_provider(api,model,data):
    assert submit(api,data)["portrait"]["interviewAI"]["status"]=="private"
    assert not model.sent


@pytest.mark.parametrize("reply",[
    "not-json", "{}", json.dumps({**GOOD,"primary":998}),
    json.dumps({**GOOD,"primary":True}),json.dumps({**GOOD,"second":[99]}),
    json.dumps({**GOOD,"alternative":16}),json.dumps({**GOOD,"title":"Выдуманный курс"}),
    '{"primary":1,"primary":16,"first":[1],"alternative":17,"second":[2]}',TimeoutError(),
])
def test_bad_replies_and_timeouts_keep_local_plan(api,model,reply):
    model.reply=reply
    result=submit(api)
    assert result["portrait"]["interviewAI"]["status"]=="unavailable"
    assert result["engine"]=="local" and len(model.sent)==1
    assert site_stats._remaining(IP)==5


def test_one_supported_role_and_explicit_abstention(api,model):
    model.reply=json.dumps({**GOOD,"alternative":0,"second":[0]})
    plan=submit(api)
    assert plan["engine"]=="gigachat" and plan["tracks"][0]["id"]=="16"
    assert list(plan["portrait"]["interviewAI"]["reasons"])==["16"]


def test_long_dictations_keep_all_questions_inside_the_budget(api,model):
    assert set(interview_ai.ACTIVITY)==set(interview_ai.BY_ID)
    answers=[{"id":key,"text":"Проверяю варианты экрана заказа и обсуждаю удобство с командой. "*5}
             for key in interview_ai.LABELS]
    plan=submit(api,{**FORM,"answers":answers})
    assert plan["portrait"]["interviewAI"]["status"]=="used"
    values=json.loads(model.sent[0])["ответы"]
    assert len(values)==len(answers) and all(60<=len(value)<=270 for _,value in values.values())


def test_rejected_role_cannot_override_answer(api,model):
    data={**FORM,"answers":[*FORM["answers"],{"id":"clarify","text":"Не хочу дизайн"}]}
    plan=submit(api,data)
    assert "16" not in json.loads(model.sent[0])["профессии"]
    portrait=plan["portrait"]
    assert "16" in portrait["excludedRoles"] and portrait["interviewAI"]["status"]=="unavailable"
    # With no other positive signals the local matcher deliberately returns {}.
    assert not portrait["directionFit"] or portrait["directionFit"]["16"]==0
    assert all(t["id"]!="16" for t in plan["tracks"])


def test_separate_interview_throttle_and_closed_cloud(api,model,monkeypatch):
    model.available=False
    assert submit(api)["portrait"]["interviewAI"]["status"]=="unavailable"
    assert not model.sent
    model.available=True
    monkeypatch.setattr(site_stats,"INTERVIEWS_PER_HOUR",1)
    monkeypatch.setenv("PULSE_CACHE_TTL","0")
    assert submit(api)["portrait"]["interviewAI"]["status"]=="used"
    assert submit(api)["portrait"]["interviewAI"]["status"]=="limit"
    assert len(model.sent)==1 and site_stats._remaining(IP)==5


def test_identity_determined_by_server_for_registered_minor(api,model):
    data={"login":"TestLocal","password":"only-test-pass","minor":True,"guardian":True,"consent":True}
    token=api.post("/api/v1/cabinet/register",json=data).json()["token"]
    result=submit(api,headers={"Authorization":"Bearer "+token,"X-Pulse-Interview-AI":"1"})
    assert result["portrait"]["interviewAI"]["status"]=="private"
    assert not model.sent


def test_unrecognized_or_paid_package_disables_generation(monkeypatch):
    provider=gigachat.GigaChat()
    provider.credentials=""
    provider.access_token="test-only"
    monkeypatch.setenv("GIGACHAT_SCOPE","GIGACHAT_API_PERS")
    class Response:
        status_code=403
        def json(self):
            return {"balance":[{"usage":"GigaChat","value":12_000}]}
    class Client:
        async def __aenter__(self):return self
        async def __aexit__(self,*args):pass
        async def get(self,*args,**kwargs):return Response()
    monkeypatch.setattr(gigachat,"_client",Client)
    assert not asyncio.run(provider.survey_available())
    Response.status_code=200
    assert not asyncio.run(provider.survey_available())
    monkeypatch.setenv("GIGACHAT_SCOPE","GIGACHAT_API_CORP")
    assert not asyncio.run(provider.survey_available())
