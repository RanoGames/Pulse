"""Real transports over synthetic OAuth and completion responses. No cloud requests."""
import asyncio
import json
import ssl
import time
from types import SimpleNamespace
import uuid

import httpx
import pytest
from starlette.datastructures import State

import ai_audit
import cabinet_store
from coach import Coach
import economy
import gigachat
import main
import public_git
from test_advantages import api
from test_cabinet import ADMIN, call, create, isolated, journey, save


DRAFT = "cabinet/hr/catalog/draft"
REVIEW = "cabinet/hr/review"
OPTED = {"compose_cloud": True, "message":
         "Нам нужен Python-разработчик. Писать API для городских маршрутов и тесты на Python. Гибкий график."}
COPY = {"title": "Разработчик Python", "description":
        "Разрабатывайте API для городских маршрутов на Python. Покрывайте код тестами. Гибкий график."}


@pytest.fixture
def cloud(api, monkeypatch, tmp_path):
    monkeypatch.setattr(cabinet_store, "HOME", tmp_path)
    monkeypatch.setenv("GIGACHAT_CREDENTIALS", "synthetic-project")
    monkeypatch.setenv("GIGACHAT_SCOPE", "GIGACHAT_API_PERS")
    monkeypatch.setenv("GIGACHAT_MODEL", "GigaChat-3-Pro")
    monkeypatch.setenv("PULSE_SESSION_TOKEN_LIMIT", "8000")
    monkeypatch.delenv("GIGACHAT_CA_BUNDLE", raising=False)
    monkeypatch.delenv("GIGACHAT_LOCAL_ADDRESS", raising=False)
    state = SimpleNamespace(used=[], oauth=0, status=200, answer=COPY, finish="stop", active=0, peak=0)
    provider = gigachat.GigaChat()
    monkeypatch.setattr(main.app, "state", State({"coach": Coach(provider)}))
    state.coach = main.app.state.coach
    cls = httpx.AsyncClient

    async def transport(req):
        if str(req.url) == gigachat.OAUTH:
            state.oauth += 1
            assert req.headers["authorization"] == "Basic synthetic-project"
            assert req.content == b"scope=GIGACHAT_API_PERS"
            assert uuid.UUID(req.headers["RqUID"]).version == 4
            return httpx.Response(200, json={"access_token":"synthetic-response", "expires_at":int(time.time()+1200)*1000})
        assert req.method == "POST" and str(req.url) == "https://api.giga.chat/v1/chat/completions"
        assert req.headers["authorization"] == "Bearer synthetic-response"
        packet = json.loads(req.content)
        state.used.append(packet)
        state.active += 1
        state.peak = max(state.peak,state.active)
        await asyncio.sleep(.01)
        state.active -= 1
        if state.status != 200:
            return httpx.Response(state.status, json={"message": "synthetic-internal-error"})
        obj = state.answer(json.loads(packet["messages"][1]["content"])) if callable(state.answer) else state.answer
        raw = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False)
        return httpx.Response(200,json={"usage":{"total_tokens":123},
                                       "choices":[{"message":{"content":raw},"finish_reason":state.finish}]})

    def client(**kw):
        if "transport" in kw:  # in-process cabinet client
            return cls(**kw)
        assert kw["verify"] and kw["trust_env"] is False
        return cls(transport=httpx.MockTransport(transport),**kw)

    monkeypatch.setattr(httpx, "AsyncClient", client)
    return state


def test_optional_transport_binding_verifies_server_and_stays_local(monkeypatch):
    seen=[]
    def transport(**kwargs):
        seen.append(kwargs)
        return httpx.MockTransport(lambda req: httpx.Response(401))
    monkeypatch.setattr(httpx,"AsyncHTTPTransport",transport)
    monkeypatch.setenv("GIGACHAT_LOCAL_ADDRESS","192.0.2.24")
    async def probe():
        async with gigachat._client() as client:
            assert not client.follow_redirects
            assert (await client.get("https://api.giga.chat/v1/models")).status_code==401
    asyncio.run(probe())
    [binding]=seen
    assert binding["local_address"]=="192.0.2.24" and binding["trust_env"] is False
    assert binding["verify"].check_hostname and binding["verify"].verify_mode==ssl.CERT_REQUIRED
    for bad in ("not-a-host", "0.0.0.0", "127.0.0.1", "::1"):
        monkeypatch.setenv("GIGACHAT_LOCAL_ADDRESS",bad)
        with pytest.raises(ValueError):
            gigachat._client()
    assert len(seen)==1


def test_opt_in_and_explicit_refusal(api, cloud):
    api(DRAFT, create(), OPTED, 403)
    regular = {"title":COPY["title"], "description":COPY["description"]}
    assert api(DRAFT, ADMIN, {**regular,"compose_cloud":False})["engine"] == "local"
    api(DRAFT, ADMIN, {**OPTED, "compose_cloud":"yes"},422)
    assert not cloud.used and not cloud.oauth
    cloud.answer = "11"
    previous = api(DRAFT, ADMIN, regular)
    assert previous["engine"] == "gigachat" and not previous["generated"]
    assert "городских" not in str(cloud.used) and "response_format" not in cloud.used[0]
    cloud.answer = COPY
    result = api(DRAFT, ADMIN, OPTED)
    assert result["generated"] and result["engine"] == "gigachat" and result["draft"]["description"] == COPY["description"]
    assert cloud.oauth == 1 and len(cloud.used) == 2
    latest = cloud.used[-1]
    assert latest["model"] == "GigaChat-2" and 100 < latest["max_tokens"] <= 800
    fmt = latest["response_format"]
    assert fmt["type"]=="json_schema" and fmt["strict"] is True
    assert fmt["schema"]["required"]==["title","description"] and not fmt["schema"]["additionalProperties"]
    data=json.loads(latest["messages"][1]["content"])
    assert "городских" in data["описание"] and set(data)=={"тип","название","описание","стиль"}
    assert ADMIN not in str(latest) and "synthetic-project" not in str(latest)
    assert api("cabinet/hr/catalog",ADMIN)["items"]==[]
    usage=economy.report(7)
    assert usage["later_cloud"]==246 and usage["after_map_calls"]==2
    assert usage["cloud_tokens"]==0  # must not inflate interview charges
    assert "городских" not in str(ai_audit.totals())


def test_no_contacts_or_personal_names(api, cloud):
    for text in ("Писать dev@example.org", "Иван Петров возглавляет проект", "Телефон: 12345",
                 "Адрес: город", "Напишите в vk.com/example", "API_KEY=notreal"):
        api(DRAFT,ADMIN,{**OPTED,"message":OPTED["message"]+" "+text},422)
    assert not cloud.used and not cloud.oauth


@pytest.mark.parametrize("reason", ["fields","json","duplicate","link","salary","budget","scope","timeout","length",401,429])
def test_bad_result_falls_back_locally(api, cloud, reason, monkeypatch):
    if reason=="fields":
        cloud.answer={**COPY,"unwanted":"true"}
    elif reason=="json":
        cloud.answer="raw text"
    elif reason=="duplicate":
        cloud.answer='{"title":"x",'+json.dumps(COPY)[1:]
    elif reason=="link":
        cloud.answer={**COPY,"description":"https://example.org"}
    elif reason=="salary":
        cloud.answer={**COPY,"description":"Оплата 60000 рублей в месяц."}
    elif reason=="budget":
        monkeypatch.setenv("PULSE_SESSION_TOKEN_LIMIT","10")
    elif reason=="scope":
        monkeypatch.setenv("GIGACHAT_SCOPE","GIGACHAT_API_CORP")
    elif reason=="timeout":
        def timeout(_):
            raise httpx.ReadTimeout("unknown")
        cloud.answer=timeout
    elif reason=="length":
        cloud.finish="length"
    else:
        cloud.status=reason
    result=api(DRAFT,ADMIN,OPTED)
    assert not result["generated"] and result["engine"]=="local"
    assert len(cloud.used)==(0 if reason in ("scope","budget") else 1)
    assert "synthetic-internal" not in str(result) and "60000" not in str(result)


def test_one_stream_and_limited_purpose(cloud):
    cloud.answer={"assessment":"Предложите проверить инструкцию в README."}
    async def run():
        def generate(purpose="git_review"):
            return cloud.coach.compose_cloud(purpose,"Обзор",{"языки":["Python"]},{"assessment":400})
        assert await generate("steps") is None
        return await asyncio.gather(generate(), generate())
    assert asyncio.run(run())==[cloud.answer]*2
    assert cloud.peak==1 and len(cloud.used)==2 and cloud.oauth==1


def test_linked_project_through_real_transport(api, cloud, monkeypatch):
    profile="https://github.com/example"
    url=profile+"/synthetic-project"
    monkeypatch.setattr(public_git, "list_projects", lambda _: [{"name":"synthetic-project", "url":url}])
    monkeypatch.setattr(public_git, "inspect_project", lambda _: {
        "files":["src/private-name.py", "tests/test_alpha.py", "requirements.txt", "README.md"],
        "readme":"Скрытый текст документации", "fork":False, "truncated":False})
    key=create()
    root="cabinet/repositories/"
    api(root+"projects",key,{"url":profile,"remember":True})
    cloud.answer={"assessment":"Есть исходники Python и тесты. Проверьте порядок запуска.",
                  "next":"Запусти тест на пустых данных и проверь сообщение об ошибке.",
                  "question":"Как ты выбрал граничные примеры для теста?"}
    job={"url":url,"title":"Закрытое название","contribution":"Проверил обработку пустых данных",
         "ai":"agent","assistance":"Агент написал тесты. Я проверил крайние случаи.",
         "use_model":True,"compose_cloud":True}
    packet=api(root+"review",key,job)
    review=packet["item"]["review"]
    assert review["generated"] and review["engine"]=="gigachat" and review["assessment"]==cloud.answer["assessment"]
    assert len(cloud.used)==1 and "Python" in str(cloud.used)
    assert all(value not in str(cloud.used) for value in (url,key,job["title"],job["contribution"],
            job["assistance"],"Скрытый текст","private-name.py"))
    assert economy.report(7)["later_cloud"]==123


def test_review_consent_and_revocation(api, cloud, journey):
    key=create()
    save(key,journey)
    who=call("/preferences",key,{"share":True})
    base={"candidate":who["id"],"compose_cloud":True}
    api(REVIEW,key,base,403)
    assert api(REVIEW,ADMIN,{**base,"compose_cloud":False})["engine"]=="local"
    assert not cloud.used
    def report(data):
        topic=data["тема обзора"]
        return {"overview":f"Обсудите новую задачу по теме «{topic}».",
                **{k:f"Как бы вы проверили граничный случай в задаче по теме «{v}»?"
                   for k,v in data["вопросы"].items()}}
    cloud.answer=report
    result=api(REVIEW,ADMIN,base)
    assert result["engine"]=="gigachat" and result["generated"]
    assert len(cloud.used)==1 and result["questions"]
    assert all(value not in str(cloud.used) for value in (key,who["id"],ADMIN,"axes","progress","https://"))
    def revoke(data):
        with cabinet_store.archive() as db:
            owner=cabinet_store.owner_id(key)
            state=db.one(owner)
            db.put(owner,{**state,"share":False})
        return report(data)
    cloud.answer=revoke
    api(REVIEW,ADMIN,base,404)
    api(REVIEW,ADMIN,base,404)
    assert len(cloud.used)==2
