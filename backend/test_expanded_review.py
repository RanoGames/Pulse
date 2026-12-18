"""Bounded public repository sampling, consent and per-batch attribution."""
import asyncio

import pytest

import public_git
import repository_review as rr
from test_public_git import remote, _META, blob, doc


def test_project_reader_requires_explicit_scope_and_diversifies(remote):
    calls, responses = remote
    paths = ["core/a.py", "core/b.py", "api/c.py", "worker/d.py", "tests/test_worker.py"]
    rows = [{**blob(name), "size":50, "sha":letter*40} for name,letter in zip(paths,"abcde")]
    responses.extend([_META, {"tree":rows}])
    for letter in "acdb":
        responses.append({**doc(f"def compute_{letter}(x):\n    return x * 2"), "sha":letter*40})
    result = public_git.inspect_project("github.com/alice/demo", include_code=True, project_scope=True)
    assert len(calls)==6 and result["sample"]["files"]==4
    assert [row["code"].split("(")[0] for row in result["code_samples"]] == [
        "def compute_a","def compute_c","def compute_d","def compute_b"]


def test_project_scope_never_implies_consent():
    with pytest.raises(ValueError):
        rr.Assessment(title="Карта", contribution="Собрал карту", ai="none", use_model=True,
                      url="https://github.com/alice/demo", compose_cloud=True, project_scope=True)


@pytest.mark.parametrize("stop_after", [1, 3])
def test_report_keeps_only_valid_groups(stop_after, monkeypatch):
    monkeypatch.setattr(rr.ai_audit,"record",lambda *args:None)
    sent=[]
    class Cloud:
        async def compose_cloud(self,purpose,instruction,facts,fields):
            assert purpose=="git_review" and len(facts["code_samples"])==2
            assert "alice" not in str(facts) and "private" not in str(facts)
            assert list(facts)==["code_samples"]
            assert list(facts["code_samples"])==["first","second"]
            assert list(fields)==["first","second","next","question"]
            sent.extend(facts["code_samples"].values())
            if len(sent)>stop_after*2:
                return None
            assert fields["second"]==195
            return {"first":"Сумма значений зависит от отбора элементов.",
                    "second":"При сложении исходный тип может измениться.",
                    "next":"Проверь, что пустой список даёт ноль.",
                    "question":"Как ты выбрал условие для отбора?"}

    fragments=[{"language":"Python","code":f"def calc_{i}(x):\n    return x + {i}"} for i in range(8)]
    raw={"files":["private/x.py"],"description":"alice","code_samples":[
        {"language":"Python","code":"def ask(x):\n    return fetch(x)"}, *fragments]}
    report={"complexity":"Компактный","readiness":"Нужна проверка","languages":{"Python":8},
            "signals":[],"fork":False,"partial":False,"points":1,"score_reason":"За структуру"}
    asyncio.run(rr._compose_cloud(Cloud(),raw,report,include_code=True,project_scope=True))
    assert report["code_selected"]==6 and report["code_samples_used"]==stop_after*2
    assert len(report["code_groups"])==stop_after and len(sent)==min(6,(stop_after+1)*2)
    assert report["points"]==1 and "calc_" not in str(report)
    assert "2. При сложении" in report["assessment"] and "second" not in report
    assert not rr._code_selection({**raw,"fork":True},expanded=True)


@pytest.mark.parametrize("second", [None, "", "Первый ответ повторяется.", "Сравни результат Math.max(0, total).",
                                    "Некорректный адрес example.org в ответе."])
def test_silent_or_duplicated_second_response_does_not_count(second, monkeypatch):
    monkeypatch.setattr(rr.ai_audit,"record",lambda *args:None)
    class Cloud:
        async def compose_cloud(self,*args):
            return {"first":"Первый ответ повторяется.", "second":second,
                    "next":"Проверь результат.", "question":"Как ты выбрал условие?"}
    assert asyncio.run(rr._cloud_answer(Cloud(),{},[{"code":"x"},{"code":"y"}])) is None
