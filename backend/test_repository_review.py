"""Only synthetic provider fixtures. No credentials, source downloads or model calls."""
import json
import pytest
import public_git
import main
import economy
from test_advantages import api
from test_cabinet import isolated, create, journey, save, call, ADMIN

prefix="cabinet/repositories"
url="https://github.com/example/team"
payload={"url":url,"title":"Карта поездок","contribution":"Добавил маршрут и тесты на пересадки",
         "ai":"agent","assistance":"Агент написал тесты. Я проверил крайние случаи.","use_model":False}
sample={"files":["app/main.py","app/db.py","tests/test_map.py","app/data/read.sql","README.md",
                 ".github/workflows/test.yml","pyproject.toml","node_modules/app/main.js",".env","openapi.yaml"],
        "readme":"untrusted text from repository","truncated":False,"fork":False}


def test_project_flow(api,journey,monkeypatch):
    me,other=create(),create()
    save(me,journey)
    monkeypatch.setattr(public_git,"list_projects",lambda s:[{"name":"team","url":url}])
    monkeypatch.setattr(public_git,"inspect_project",lambda s:sample)
    body={"url":url.rsplit("/",1)[0],"remember":True}
    result=api(prefix+"/projects",me,body)
    assert result["projects"][0]["url"]==url
    assert api(prefix,me)[0]["url"]==body["url"] and api(prefix,other)==[]
    draft=api(prefix+"/review",me,payload)
    review=draft["item"]["review"]
    assert review["languages"]=={"Python":3,"SQL":1}
    assert review["complexity"]=="Модульный" and review["points"]==5
    assert "Агентная разработка" in review["skills"]
    assert "untrusted" not in str(draft) and "main.py" not in str(draft)
    assert api("cabinet/portfolio",me)["items"]==[]
    api(prefix+"/save",other,draft,409)
    api(prefix+"/save",me,{**draft,"item":{**draft["item"],"verified":True}},409)
    accepted=api(prefix+"/save",me,draft)
    api(prefix+"/save",me,draft,409)
    item=accepted["items"][0]
    assert not item["shared"] and not item.get("verified")
    call("/preferences",me,{"share":True})
    def employer():
        return call("/hr",ADMIN)["candidates"][0]["portfolio"]
    assert not employer()
    api("cabinet/portfolio/change",me,{"id":item["id"],"revision":1,"action":"share"})
    shared=employer()[0]
    assert shared["review"]["source"]=="GitHub" and "assistance" not in shared["review"]
    assert "points" not in shared["review"] and "example" in shared["url"]
    api(prefix+"/disconnect",me,{"url":body["url"]})
    assert api(prefix,me)==[] and employer()[0]==shared
    edited={k:item[k] for k in ("kind","when","url","summary","skills","id")}
    entry=api("cabinet/portfolio",me,{**edited,"title":"Переименованный проект","revision":2})["items"][0]
    assert not employer() and "review" not in entry


def test_model_input_and_no_trust_in_forks(api,monkeypatch):
    me=create()
    monkeypatch.setattr(public_git,"inspect_project",lambda s:{**sample,"fork":True})
    sent=[]
    async def choose(task,choices,facts,count,purpose):
        sent.append(json.dumps([task,choices,facts],ensure_ascii=False))
        assert count==4 and purpose=="git_review"
        return [1,2,2,0]
    monkeypatch.setattr(main.app.state.coach,"choose",choose)
    monkeypatch.setattr(main.app.state.coach,"local","http://127.0.0.1:1")
    monkeypatch.setattr(economy,"policy",lambda:{"cap":100})
    report=api(prefix+"/review",me,{**payload,"use_model":True})["item"]["review"]
    assert report["points"]==0 and report["engine"]=="qwen" and "API" in report["assessment"]
    assert len(sent)==1
    for private in [url,"untrusted","main.py",payload["title"],payload["contribution"],payload["assistance"]]:
        assert private not in sent[0]
    monkeypatch.setattr(economy,"policy",lambda:{"cap":0})
    assert api(prefix+"/review",me,{**payload,"use_model":True})["item"]["review"]["engine"]=="rules"
    assert len(sent)==1


def test_local_aggregate(api,monkeypatch):
    me=create()
    def no_fetch(*args):
        pytest.fail("unexpected network")
    monkeypatch.setattr(public_git,"inspect_project",no_fetch)
    local={"languages":{"JavaScript":2},"flags":["docs","deps"],"modules":1}
    body={**payload,"local":local,"url":"","ai":"coding"}
    project=api(prefix+"/review",me,body)["item"]
    assert project["review"]["source"]=="Локальная папка" and "Вайбкодинг" in project["review"]["skills"]
    assert project["review"]["points"]==3 and project["url"]==""
    for patch in ({"ai":"none"},{"assistance":""},{"local":{**local,"filenames":["x.py"]}},
                  {"local":{**local,"languages":{"My private project":1}}},{"url":url},{"contribution":"test@example.com"}):
        api(prefix+"/review",me,{**body,**patch},422)
    api(prefix+"/review",None,body,401)
    api(prefix+"/review",ADMIN,body,401)
    api(prefix+"/review",me,{**payload,"url":"https://localhost/example/repo"},422)
