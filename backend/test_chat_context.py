"""Direction choices and the active conversation are the only context for /ask."""
import json

import pytest
from fastapi.testclient import TestClient

import main


api=TestClient(main.app)
prefix="/api/v1/plan"


@pytest.fixture
def paths(monkeypatch,tmp_path):
    monkeypatch.setattr(main.app.state.coach,"local","")
    monkeypatch.setattr(main.provider,"credentials","")
    monkeypatch.setattr(main.provider,"access_token","")
    monkeypatch.setenv("PULSE_CABINET_DB",str(tmp_path/"mentor.sqlite3"))
    monkeypatch.setenv("PULSE_ECONOMY_DB",str(tmp_path/"meter.sqlite3"))
    monkeypatch.delenv("PULSE_CABINET_POSTGRES",raising=False)
    monkeypatch.delenv("PULSE_OPPORTUNITIES_PATH",raising=False)
    original=api.post(prefix,json={"answers":[{"id":"interest","text":"Анализ данных, SQL и дизайн интерфейсов"}],
                                   "minor":False}).json()
    plan=api.post(prefix+"/add-direction",json={"plan":original,"track_id":original["tracks"][0]["id"],
                                               "direction_id":"14"}).json()["plan"]
    return plan


def ask(plan,ids,message="Какие направления я изучаю?",status=200,**opts):
    request={"plan":plan,"track_id":ids[0] if ids else "14","context_tracks":ids,"message":message,**opts}
    response=api.post(prefix+"/ask",json=request)
    assert response.status_code==status,response.text[:150]
    return response.json()


def mocked_model(monkeypatch):
    logs=[]
    async def record(system,prompt):
        logs.append(json.loads(prompt))
        return "Выбери один учебный проект. Объясни цель, свой вклад и результат проверки."
    monkeypatch.setattr(main.provider,"credentials","mock")
    monkeypatch.setattr(main.provider,"complete",record)
    return logs


def test_context_can_be_empty(paths,monkeypatch):
    for msg in ("Какие направления я изучаю?","Как попасть на собеседование?","Я хорошо знаю Python"):
        response=ask(paths,[],msg)
        assert all(t["title"] not in str(response) for t in paths["tracks"])
        assert not response["items"] and not response.get("signal") and not response["proposal"]
    assert "не выбраны" in ask(paths,[])["answer"]
    prompts=mocked_model(monkeypatch)
    msg="Подготовь пример ответа для моей профессии"
    ask(paths,[],msg,share_question=True)
    assert len(prompts)==1 and prompts[0]["текст вопроса"]==msg
    assert all(t["title"] not in str(prompts) for t in paths["tracks"])
    assert "роль" not in prompts[0] and "направления" not in prompts[0]


def test_only_selected_roles_are_used_locally_and_by_model(paths,monkeypatch):
    a,b,p=paths["tracks"]
    for msg in ("Какие направления я изучаю?","Почему мне подходит эта роль?","Сравни направления"):
        answer=ask(paths,["14"],msg)["answer"]
        assert p["title"] in answer
        assert all(x["title"] not in answer for x in (a,b))
        assert all(x not in answer for x in paths["portrait"]["signals"])
    prompts=mocked_model(monkeypatch)
    msg="Как подготовиться к собеседованию с Медным заводом?"
    history=[{"role":"user","text":"Был на встрече с Рубиновым заводом"}]
    ask(paths,["14"],msg,history=history)
    assert len(prompts)==1 and p["title"] in str(prompts)
    assert all(x["title"] not in str(prompts) for x in (a,b))
    assert "Медным" not in str(prompts) and "Рубиновым" not in str(prompts)
    ids=[p["id"],a["id"]]
    completed={p["id"]:[p["steps"][0]["id"]]}
    ask(paths,ids,msg,context_done=completed,history=history,share_question=True)
    assert prompts[-1]["текст вопроса"]==msg and "Рубиновым" not in str(prompts)
    assert b["title"] not in str(prompts)
    directions=prompts[-1]["направления"]
    assert [r["роль"] for r in directions]==[p["title"],a["title"]]
    assert directions[0]["ближайшая практика"]==[p["steps"][1]["skill"]]
    assert "artSeed" not in str(prompts) and "evidence" not in str(prompts)


def test_order_and_progress_and_no_lost_paths_after_proposal(paths):
    a,b,p=paths["tracks"]
    ids=[a["id"],p["id"]]
    completed={a["id"]:[s["id"] for s in a["steps"][:2]],"14":[p["steps"][0]["id"]]}
    for msg in ("Какие направления я изучаю?","Сравни направления","Что мне делать дальше?"):
        response=ask(paths,ids,msg,context_done=completed)
        answer=response["answer"]
        assert answer.index(a["title"])<answer.index(p["title"]) and b["title"] not in answer
        assert "2 из 3" in answer and "1 из 3" in answer
    assert [s["id"] for s in response["items"]]==[a["steps"][2]["id"],p["steps"][1]["id"]]
    answer=ask(paths,ids,"Что мне делать дальше по Python?",context_done=completed)
    assert answer["track_id"]=="14" and answer["items"][0]["id"]==p["steps"][1]["id"]
    update=ask(paths,["14"],"Два часа в неделю",context_done={"14":completed["14"]})["proposal"]["plan"]
    assert update["tracks"][:2]==paths["tracks"][:2]
    assert update["tracks"][-1]["hours"]==2
    assert ask(update,["14"])["track_id"]=="14"


def test_signature_and_progress_checked_before_model(paths,monkeypatch):
    first=paths["tracks"][0]["id"]
    step=paths["tracks"][-1]["steps"][0]["id"]
    calls=mocked_model(monkeypatch)
    ask(paths,["14","14"],status=422)
    ask(paths,["14","999"],status=422)
    ask(paths,["14"],track_id=first,status=422)
    ask(paths,[],done=[step],status=422)
    ask(paths,[],context_type="material",context_id=step,status=422)
    ask(paths,["14"],context_done={first:[]},status=422)
    ask(paths,["14"],context_done={"14":[step,step]},status=422)
    ask(paths,["14"],context_done={"14":[step]},done=[],status=422)
    ask(paths,[first,"14"],context_done={"14":["not-a-step"]},status=422)
    paths["tracks"][-1]["title"]="Подменённое название"
    ask(paths,[],status=409)
    ask(paths,["14"],status=409)
    assert not calls


def test_minor_protection_even_with_no_directions(paths,monkeypatch):
    child=api.post(prefix,json={"answers":[{"id":"interest","text":"Мне нравится дизайн"}],"minor":True}).json()
    calls=mocked_model(monkeypatch)
    ids=[t["id"] for t in child["tracks"]]
    for selected in (ids,[]):
        response=ask(child,selected,"Как подготовиться к собеседованию?",track_id=ids[0],share_question=True)
        assert response["engine"]=="local"
    assert not calls
