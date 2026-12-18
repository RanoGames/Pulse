"""Only disposable databases and synthetic visitor addresses."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import time
from types import SimpleNamespace
import secrets

import httpx
import pytest

import economy
import main
import server_load
import site_stats as site
from test_cabinet import ADMIN, call, create, isolated
from test_student_auth import FORM, bearer


EDITOR = secrets.token_urlsafe(32)
IP = "192.0.2.7"
PROXY = "172.20.0.1"


@pytest.fixture(autouse=True)
def config(monkeypatch, tmp_path):
    monkeypatch.setenv("PULSE_ECONOMY_DB",str(tmp_path/"meter.db"))
    monkeypatch.setenv("PULSE_METHOD_TOKEN",EDITOR)
    monkeypatch.setenv("PULSE_TRUSTED_PROXY",PROXY)
    monkeypatch.delenv("PULSE_HR_PARTNERS",raising=False)
    monkeypatch.setattr(main.provider,"credentials","")
    monkeypatch.setattr(main.provider,"access_token","")
    monkeypatch.setattr(main.app.state.coach,"local","")


def req(path, payload=None, key="", ip=IP, headers=None, status=200, *, raw=False):
    async def send():
        transport=httpx.ASGITransport(app=main.app,client=(ip,40001))
        async with httpx.AsyncClient(base_url="https://test",transport=transport) as client:
            return await client.request("POST" if payload is not None else "GET",path,json=payload,
                                        headers={**(bearer(key) if key else {}),**(headers or {})})
    result=asyncio.run(send())
    assert result.status_code==status, (path,result.status_code,result.text[:100])
    if status==200 and path.startswith("/api/v1/method"):
        assert "no-store" in result.headers["cache-control"]
    return result.json() if status==200 and not raw else result


def test_sign_in_required_before_workflow():
    guest=create()
    for path in ["/api/interview","/api/v1/interview","/api/v1/plan","/api/v1/plan/ask","/api/v1/plan/rehearse"]:
        req(path,{},status=401)
        req(path,{},guest,status=401)
    req("/api/v1/plan/directions",status=401)
    req("/api/interview",{},headers={"X-Pulse-Demo-Student":"not-valid"},status=403)
    token=call("/register",data=FORM)["token"]
    assert req("/api/interview",{"minor":False,"answers":[]},token)["question"]
    assert req("/api/v1/plan/directions",key=token)["directions"]
    call("/guardian",token,{"minor":True,"agree":True})
    call("/guardian",token,{"agree":False})
    req("/api/v1/interview",{},token,status=403)
    call("/logout",token,{})
    req("/api/v1/interview",{},token,status=401)


def test_quota_is_atomic_and_permanent():
    start=Barrier(12)
    def enter(i):
        start.wait(timeout=10)
        return site._reserve(IP)

    with ThreadPoolExecutor(max_workers=12) as pool:
        results=list(pool.map(enter,range(12)))
    assert sorted(results)==[-1]*7+list(range(5))
    economy.reset_caches()
    assert site._remaining(IP)==0 and site._remaining("192.0.2.8")==5
    with site._store() as db:
        site._prune(db,int(time.time())+86400*365)
    assert site._reserve(IP)==-1
    assert site.report(1)["ai_requests"]==5
    assert site.report(1)["ai_blocked"]==8


def test_git_reviews_preserve_chat_allowance_even_at_zero(monkeypatch):
    import public_git
    key=call("/register",data=FORM)["token"]
    profile="https://github.com/alice"
    url=profile+"/map"
    base="/api/v1/cabinet/repositories"
    monkeypatch.setattr(public_git,"list_projects",lambda link:[{"url":url,"name":"map"}])
    req(base+"/projects",dict(url=profile,remember=True),key)
    samples=[{"language":"Python","code":f"def double_{i}(x):\n    return x * 2"} for i in range(6)]
    def inspect(link, **opts):
        assert link==url
        return {"files":["map.py"],"code_samples":samples if opts.get("include_code") else []}
    monkeypatch.setattr(public_git,"inspect_project",inspect)
    batches=[]
    async def generate(purpose,instruction,facts,fields):
        assert purpose=="git_review"
        async with economy.Charge("test",100,cloud=True) as bill:
            assert bill and await bill.dispatch()
            batches.append(len(facts.get("code_samples",[])))
        answer=dict(assessment="В проекте есть исходники Python.",
                    next="Сравни результат с ожидаемым значением.",
                    question="Какую часть проекта ты написал самостоятельно?")
        if "second" in fields:
            assert set(facts["code_samples"])=={"first","second"}
            answer["first"]=answer.pop("assessment")
            answer["second"]="Проверь, как работает умножение для нуля."
        return answer
    monkeypatch.setattr(main.app.state,"repository_coach",
                        SimpleNamespace(engine="gigachat",compose_cloud=generate),raising=False)
    data=dict(url=url,title="Карта",contribution="Построил маршруты с пересадками",
              ai="none",use_model=True,compose_cloud=True)
    for remaining in (5,0):
        if remaining==0:
            for _ in range(5):
                site._reserve(IP)
        batches.clear()
        for code in (False,True):
            res=req(base+"/review",dict(data,include_code=code,project_scope=code),key,raw=True)
            assert "x-pulse-ai-remaining" not in res.headers
            review=res.json()["item"]["review"]
            assert review["generated"] and review["points"]==0 and not review["control_verified"]
            if code:
                assert review["code_samples_used"]==6
            assert req("/api/v1/ai/allowance",key=key)["remaining"]==remaining
        assert batches==[0,2,2,2]
    assert site.report(1)["ai_requests"]==5 and site.report(1)["ai_blocked"]==0
    assert site._reserve(IP)==-1


def test_http_denies_sixth_action_for_every_account(monkeypatch):
    first=call("/register",data=FORM)["token"]
    other=call("/register",data={**FORM,"login":"Сосед"})["token"]
    transmitted=[]
    async def model(*args,**kwargs):
        if await site.admit_ai():
            transmitted.append(True)
        return {"answer":"ok","engine":"local","items":[]}
    import mentor
    monkeypatch.setattr(mentor,"_answer",model)
    plan=req("/api/v1/plan",{"minor":False,"answers":[{"id":"interest","text":"Мне нравится Python"}]},first)
    payload=dict(plan=plan,track_id=plan["tracks"][0]["id"],done=[],message="Как начать карьеру?")
    for _ in range(5):
        req("/api/v1/plan/ask",payload,first)
    fake={"X-Forwarded-For":"203.0.113.11","X-Real-IP":"203.0.113.12"}
    assert req("/api/v1/ai/allowance",key=other,headers=fake)["remaining"]==0
    denied=req("/api/v1/plan/ask",payload,other,headers=fake,status=429)
    assert denied.json()["detail"]==site.EXHAUSTED
    assert denied.headers["x-pulse-ai-remaining"]=="0"
    assert len(transmitted)==5
    assert req("/api/interview",{"answers":[]},other)["question"]
    req("/api/v1/plan/ask",payload,other,ip="198.51.100.1")
    assert len(transmitted)==6


def test_visits_and_ip_trust(monkeypatch):
    url="/api/v1/method/visits"
    req(url,status=401)
    req(url,key=ADMIN,status=403)
    req(url,key=call("/register",data=FORM)["token"],status=403)
    req(url+"?days=365",key=EDITOR,status=422)
    path="/api/v1/visits"
    payload=dict(id="a"*32,seconds=0)
    fake={"X-Forwarded-For":"192.0.2.22"}
    req(path,payload,headers=fake,status=204)
    req(path,dict(payload,seconds=10000),headers=fake,status=204)
    req(path,dict(payload,seconds=1),headers=fake,status=204)
    req(path,dict(payload,seconds=0),headers=fake,status=204)
    req(path,payload,ip=PROXY,headers={"X-Forwarded-For":"::ffff:192.0.2.31","User-Agent":"iPhone"},status=204)
    req(path,payload,ip=PROXY,headers={"X-Forwarded-For":IP+", 192.0.2.1"},status=503)
    req(path,payload,ip=PROXY,status=503)
    req(path,dict(payload,login="secret"),status=422)
    req(path,payload,headers={"Sec-Fetch-Site":"cross-site"},status=403)
    report=req(url+"?days=7",key=EDITOR)
    assert report["unique_ips"]==report["visits"]==2
    assert sum(r["visits"] for r in report["daily"])==2 and len(report["daily"])==7
    assert {row["ip"]:row["seconds"] for row in report["recent"]}=={IP:1,"192.0.2.31":0}
    assert next(r for r in report["recent"] if r["ip"]!=IP)["device"]=="mobile"
    assert "secret" not in str(report) and "a"*32 not in str(report)
    with site._store() as db:
        site._prune(db,int(time.time())+31*86400)
    assert req(url,key=EDITOR)["recent"]==[]


def test_new_tabs_share_limits_but_existing_visits_continue(monkeypatch):
    now = site._midnight(site._day(time.time())) + 3600
    monkeypatch.setattr(site, "time", SimpleNamespace(time=lambda: now))
    monkeypatch.setattr(site, "VISITS_PER_5_MINUTES", 3)
    monkeypatch.setattr(site, "VISITS_PER_HOUR", 5)

    def pulse(i, seconds=0, ip=IP):
        req("/api/v1/visits", {"id": f"{i:032x}", "seconds": seconds}, ip=ip, status=204,
            headers={"X-Forwarded-For": f"192.0.2.{i+1}", "User-Agent": f"Browser {i}"})

    for i in range(4):
        pulse(i)
    pulse(3, ip="192.0.2.8")
    now += 30
    pulse(0, 30)
    report = site.report(1)
    assert (report["visits"], report["unique_ips"]) == (4, 2)
    assert sum(r["seconds"] for r in report["recent"]) == 30
    now += 269
    pulse(3)
    assert site.report(1)["visits"] == 4
    now += 1
    pulse(3)
    pulse(4)
    pulse(5)
    assert site.report(1)["visits"] == 6
    now += 300
    pulse(5)
    assert site.report(1)["visits"] == 6
    now += 3000
    pulse(5)
    assert site.report(1)["visits"] == 7


def test_visit_duration_cannot_bank_idle_time_or_accumulate_rounding(monkeypatch):
    base = site._midnight(site._day(time.time())) + 3600
    now = base
    monkeypatch.setattr(site, "time", SimpleNamespace(time=lambda: now))

    def pulse(offset, seconds):
        nonlocal now
        now = base + offset
        req("/api/v1/visits", {"id": "a"*32, "seconds": seconds}, status=204)
        return site.report(1)["recent"][0]["seconds"]

    assert pulse(0, 10_000) == 0
    assert pulse(30, 30) == 30
    assert pulse(300, 30) == 30  # Tab was hidden.
    assert pulse(301, 240) == 30  # Plausible since arrival, impossible since the previous pulse.
    assert pulse(331, 60) == 60
    for seconds in (61, 62, 1, 62):
        assert pulse(331, seconds) == 60
    assert pulse(330, 61) == 60
    assert pulse(333, 64) == 62
    assert pulse(363, 92) == 92


def test_parallel_new_visits_cannot_exceed_address_limit(monkeypatch):
    monkeypatch.setattr(site, "VISITS_PER_5_MINUTES", 3)
    start = Barrier(8)

    def enter(i):
        start.wait(timeout=10)
        req("/api/v1/visits", {"id": f"{i:032x}", "seconds": 0}, status=204)

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(enter, range(8)))
    assert site.report(1)["visits"] == 3


def test_existing_visit_table_gets_index_without_reset():
    now = int(time.time())
    with economy.tx() as db:
        for statement in site.SCHEMA:
            if "pulse_site_ip_began" not in statement:
                db.execute(statement)
        db.execute("INSERT INTO pulse_site_visits VALUES (?,?,?,?,?,?)", ("old", IP, "other", now, now, 7))
    with site._store() as db:
        assert [row["name"] for row in db.execute("PRAGMA index_info(pulse_site_ip_began)")] == ["ip", "began"]
    assert site.report(7)["avg_seconds"] == 7


def test_load_measurements_and_drilldown(tmp_path,monkeypatch):
    url="/api/v1/method/load"
    req(url,status=401)
    req(url,key=ADMIN,status=403)
    req(url+"?minutes=300",key=EDITOR,status=422)
    (tmp_path/"stat").write_text("cpu  100 0 0 300 0 0 0 0 0 0")
    (tmp_path/"meminfo").write_text("MemTotal: 8388608 kB\nMemAvailable: 3145728 kB")
    tick,_=server_load._resources(None,tmp_path)
    (tmp_path/"stat").write_text("cpu  125 0 0 375 0 0 0 0 0 0")
    _,resources=server_load._resources(tick,tmp_path)
    assert resources==(25.0,5,8)
    traffic=server_load.Traffic()
    now=int(time.time())
    minute=now//60*60
    req("/api/v1/visits",dict(id="b"*32,seconds=0),status=204)
    monkeypatch.setattr(server_load,"time",SimpleNamespace(time=lambda:now))
    traffic.record("GET","/api/health",200,2,False)
    traffic.record("POST","/api/v1/visits",204,2,False)
    traffic.record("POST","/api/v1/plan/ask",200,.2,True)
    traffic.record("GET","/api/v1/cabinet/game",503,.1,False)
    asyncio.run(traffic.flush(now,resources))
    asyncio.run(traffic.flush(now,(35.0,5,8)))
    first=req(url,key=EDITOR)["rows"][-1]
    assert first==dict(at=minute,cpu=30,ram=62.5,ram_gb=5,total_gb=8,requests=2,actions=1,
                       errors=1,avg_ms=150,peak_ms=200,ai=1,active=1,visits=1)
    assert req(url+"?end="+str(minute+1800),key=EDITOR)["rows"]==[first]
    assert req(url+"?minutes=1440",key=EDITOR)["step"]==900
    assert req(url+"?minutes=10080",key=EDITOR)["step"]==3600
    assert "ip" not in str(first)
