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
    name=api(prefix+"/challenge",me,{"url":url})["file"]
    monkeypatch.setattr(public_git, "inspect_project", lambda s,**kw:{**sample,"control_files":[name]})
    draft=api(prefix+"/review",me,{**payload,"control_file":name})
    review=draft["item"]["review"]
    assert review["languages"]=={"Python":3,"SQL":1}
    assert review["complexity"]=="Модульный" and review["points"]==4
    assert "+2 за структуру" in review["score_reason"]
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
    assert shared["review"]["control_verified"] is True and name not in str(shared)
    assert "points" not in shared["review"] and "example" in shared["url"]
    api(prefix+"/disconnect",me,{"url":body["url"]})
    assert api(prefix,me)==[] and employer()[0]==shared
    edited={k:item[k] for k in ("kind","when","url","summary","skills","id")}
    entry=api("cabinet/portfolio",me,{**edited,"title":"Переименованный проект","revision":2})["items"][0]
    assert not employer() and "review" not in entry


def test_model_input_and_no_trust_in_forks(api,monkeypatch):
    me=create()
    monkeypatch.setattr(public_git,"list_projects",lambda s:[{"name":"team","url":url}])
    api(prefix+"/projects",me,{"url":url.rsplit("/",1)[0],"remember":True})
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
    assert project["review"]["points"]==0 and project["url"]==""
    for patch in ({"ai":"none"},{"assistance":""},{"local":{**local,"filenames":["x.py"]}},
                  {"local":{**local,"languages":{"My private project":1}}},{"url":url},{"contribution":"test@example.com"}):
        api(prefix+"/review",me,{**body,**patch},422)
    api(prefix+"/review",None,body,401)
    api(prefix+"/review",ADMIN,body,401)
    api(prefix+"/review",me,{**payload,"url":"https://localhost/example/repo"},422)


@pytest.mark.parametrize("host", ["github.com","gitlab.com","gitverse.ru"])
def test_linked_source_required_for_each_case_and_host(api,monkeypatch,host):
    user,other=create(),create()
    sent=[]
    profile="https://"+host+"/Example"
    project=profile+"/Team"
    def public(value):
        sent.append(value)
        return [{"url":project,"fork":False}]
    def inspect(value):
        sent.append(value)
        return sample
    monkeypatch.setattr(public_git,"list_projects",public)
    monkeypatch.setattr(public_git,"inspect_project",inspect)
    api(prefix+"/projects",user,{"url":profile},403)
    api(prefix+"/projects",user,{"url":project},403)
    api(prefix+"/review",user,{**payload,"url":project},403)
    assert not sent
    api(prefix+"/projects",user,{"url":profile,"remember":True})
    for bad in [profile+"x/Team",profile.replace(host,"github.com" if host!="github.com" else "gitlab.com")+"/Team"]:
        api(prefix+"/review",user,{**payload,"url":bad},403)
        api(prefix+"/projects",user,{"url":bad},403)
    api(prefix+"/review",other,{**payload,"url":project},403)
    assert sent==[profile]
    api(prefix+"/projects",user,{"url":project.lower()+".git"})
    ticket=api(prefix+"/review",user,{**payload,"url":project.lower()})
    assert sent==[profile,project.lower(),project.lower()]
    api(prefix+"/disconnect",user,{"url":profile})
    api(prefix+"/save",user,ticket,409)
    api(prefix+"/projects",user,{"url":profile,"remember":True})
    api(prefix+"/save",user,ticket,409)
    assert sent==[profile,project.lower(),project.lower(),profile]


def test_revocation_during_inspection_or_save_never_creates_work(api,monkeypatch):
    user=create()
    profile={"url":url.rsplit("/",1)[0],"remember":True}
    def unplug():
        api(prefix+"/disconnect",user,{"url":profile["url"]})
    def inspect(_):
        unplug()
        return sample
    def check(_):
        unplug()
        return [{"url":url,"fork":False}]
    monkeypatch.setattr(public_git,"list_projects",lambda _:[{"url":url,"fork":False}])
    api(prefix+"/projects",user,profile)
    monkeypatch.setattr(public_git,"inspect_project",inspect)
    api(prefix+"/review",user,payload,409)
    api(prefix+"/projects",user,profile)
    monkeypatch.setattr(public_git,"inspect_project",lambda _:sample)
    ticket=api(prefix+"/review",user,payload)
    monkeypatch.setattr(public_git,"list_projects",check)
    api(prefix+"/save",user,ticket,409)
    assert api("cabinet/portfolio",user)["items"]==[]


def test_empty_profile_cannot_replace_link_and_changed_project_cannot_be_saved(api,monkeypatch):
    user=create()
    profile={"url":url.rsplit("/",1)[0],"remember":True}
    monkeypatch.setattr(public_git,"list_projects",lambda _:[{"url":url,"fork":False}])
    api(prefix+"/projects",user,profile)
    monkeypatch.setattr(public_git,"list_projects",lambda _:[])
    api(prefix+"/projects",user,{**profile,"url":"https://github.com/missing"},404)
    assert api(prefix,user)[0]["url"]==profile["url"]
    monkeypatch.setattr(public_git,"inspect_project",lambda _:sample)
    ticket=api(prefix+"/review",user,payload)
    api(prefix+"/save",user,ticket,409)
    monkeypatch.setattr(public_git,"list_projects",lambda _:[{"url":url,"fork":True}])
    api(prefix+"/save",user,ticket,409)
    assert not api("cabinet/portfolio",user)["items"]


def test_score_is_bounded_and_explainable():
    from repository_review import Assessment,Inventory,findings
    def score(count,folders,flags,partial=False,fork=False):
        stats=Inventory(languages={"Python":count} if count else {},modules=folders,flags=flags,truncated=partial)
        return findings(Assessment(**payload),stats,"GitHub",fork,control_verified=not fork)["points"]
    full=["docs","deps","test","ci","db","api"]
    assert [score(1,1,[]),score(4,2,[]),score(10,4,["db","api"])]==[1,2,3]
    assert score(10,3,full)==5 and score(10,3,full,True)==2
    assert score(10,3,full,fork=True)==0 and score(0,0,full)==0
    assert score(1,1,["docs","test"])==1
    assert score(1,1,["docs","deps"])==2 and score(1,1,["test","ci"])==2


def test_unverified_legacy_points_normalized_without_mutating_archive():
    from portfolio import result
    from cabinet_store import public_work
    work={"url":url,"skills":["Python"],"review":{"source":"GitHub","points":5,"skills":["Python"]}}
    [copy]=result({"portfolio":[work],"share":True})["items"]
    assert copy["review"]["points"]==0 and work["review"]["points"]==5
    assert "review" not in public_work(work)
    assert "review" not in public_work(copy)


@pytest.mark.parametrize("host", ["github.com", "gitlab.com", "gitverse.ru"])
def test_control_is_per_cabinet_project_and_single_use(api, monkeypatch, host):
    profile=f"https://{host}/example"
    project=profile+"/team"
    link={"url":profile,"remember":True}
    me, other=create(),create()
    markers=[]
    monkeypatch.setattr(public_git, "list_projects", lambda _:[{"url":project, "fork":False}])
    monkeypatch.setattr(public_git, "inspect_project", lambda _,**kw:{**sample,"control_files":markers})
    for user in [me,other]:
        api(prefix+"/projects",user,link)
    challenge=api(prefix+"/challenge",me,{"url":project})
    name=challenge["file"]
    assert not challenge["replaces"] and public_git.CONTROL_FILE.fullmatch(name)
    body={**payload,"url":project,"control_file":name}
    api(prefix+"/review",me,body,409)  # Missing from the remote tree, still retryable.
    markers.append(name)
    api(prefix+"/review",other,body,409)
    api(prefix+"/review",me,{**body,"url":profile+"/other"},409)
    api(prefix+"/review",me,{**body,"control_verified":True},422)
    second=api(prefix+"/challenge",other,{"url":project})["file"]
    api(prefix+"/review",other,{**body,"control_file":second},409)
    ticket=api(prefix+"/review",me,body)
    assert ticket["item"]["review"]["control_verified"] is True and name not in str(ticket)
    api(prefix+"/review",me,body,409)
    api(prefix+"/save",other,ticket,409)
    [item]=api(prefix+"/save",me,ticket)["items"]
    assert item["review"]["points"]==4 and name not in str(item)
    api(prefix+"/save",me,ticket,409)
    api("cabinet/portfolio/change",me,{"id":item["id"],"revision":1,"action":"delete"})
    api(prefix+"/save",me,ticket,409)  # Deletion cannot resurrect a spent ticket.


def test_upgrade_private_entry_without_duplicate_or_stale_overwrite(api, monkeypatch):
    me=create()
    markers=[]
    monkeypatch.setattr(public_git, "list_projects", lambda _:[{"url":url}])
    monkeypatch.setattr(public_git, "inspect_project", lambda _,**kw:{**sample,"control_files":markers})
    api(prefix+"/projects",me,{"url":url.rsplit("/",1)[0],"remember":True})
    original=api(prefix+"/review",me,payload)
    review=original["item"]["review"]
    assert review["points"]==0 and review["control_verified"] is False
    [item]=api(prefix+"/save",me,original)["items"]
    api(prefix+"/save",me,original,409)
    for rev in (2,3):
        challenge=api(prefix+"/challenge",me,{"url":url.upper()+".git/"})
        assert challenge["replaces"]
        markers.append(challenge["file"])
        ticket=api(prefix+"/review",me,{**payload,"control_file":markers[-1]})
        [updated]=api(prefix+"/save",me,ticket)["items"]
        assert updated["revision"]==rev and updated["id"]==item["id"] and not updated["shared"]
        assert updated["review"]["points"]==4
    challenge=api(prefix+"/challenge",me,{"url":url})
    markers.append(challenge["file"])
    ticket=api(prefix+"/review",me,{**payload,"control_file":markers[-1]})
    api("cabinet/portfolio/change",me,{"id":item["id"],"revision":3,"action":"hide"})
    api(prefix+"/save",me,ticket,409)


def test_fork_expiry_rotation_and_revocation(api, monkeypatch):
    import time
    from types import SimpleNamespace
    import repository_review
    me=create()
    link={"url":url.rsplit("/",1)[0],"remember":True}
    markers=[]
    monkeypatch.setattr(public_git, "list_projects", lambda _:[{"url":url}])
    monkeypatch.setattr(public_git, "inspect_project", lambda _,**kw:{**sample,"fork":True,"control_files":markers})
    def issue():
        challenge=api(prefix+"/challenge",me,{"url":url})
        markers.append(challenge["file"])
        return {**payload,"control_file":markers[-1]}
    api(prefix+"/challenge",me,{"url":url},403)
    api(prefix+"/projects",me,link)
    old=issue()
    api(prefix+"/review",me,old,422)
    monkeypatch.setattr(public_git, "inspect_project", lambda _,**kw:{**sample,"control_files":markers})
    fresh=issue()
    api(prefix+"/review",me,old,409)
    api(prefix+"/disconnect",me,{"url":link["url"]})
    api(prefix+"/projects",me,link)
    api(prefix+"/review",me,fresh,409)
    expired=issue()
    monkeypatch.setattr(repository_review, "time", SimpleNamespace(time=lambda:time.time()+901,monotonic=time.monotonic))
    api(prefix+"/review",me,expired,409)
    assert api("cabinet/portfolio",me)["items"]==[]
