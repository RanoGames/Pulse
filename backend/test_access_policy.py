"""Accessibility and minor defaults through the same HTTP interface as the UI."""
import pytest
from fastapi.testclient import TestClient

import main
from interview import redact
from portfolio import private_text


@pytest.fixture
def api(monkeypatch, tmp_path):
    monkeypatch.setenv("PULSE_CABINET_DB", str(tmp_path / "access.sqlite"))
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "metrics.sqlite"))
    monkeypatch.delenv("PULSE_CABINET_POSTGRES", raising=False)
    monkeypatch.delenv("PULSE_OPPORTUNITIES_PATH", raising=False)
    monkeypatch.setattr(main.app.state.coach, "local", "")
    monkeypatch.setattr(main.provider, "credentials", "test-only")
    monkeypatch.setattr(main.provider, "access_token", "")

    async def cloud(*args, **kwargs):
        pytest.fail("A minor's dialogue must stay local")

    monkeypatch.setattr(main.provider, "complete", cloud)
    monkeypatch.setattr(main.provider, "rewrite", cloud)
    with TestClient(main.app) as client:
        yield client


def test_minor_guest_gets_plain_dialogue_and_guardian_gate(api):
    profile = {"minor": True, "answers": []}
    for key, question, choice in [
        ("goal", "Что хочешь выбрать или найти?", "Подобрать стажировку"),
        ("interest", "Что тебе интересно делать?", "Анализ данных и SQL"),
        ("experience", "Что у тебя уже получается?", "Пишу запросы на SQL"),
        ("behavior", "Как ты объясняешь другим, что получилось?", "С помощью графика"),
    ]:
        response = api.post("/api/v1/interview", json=profile)
        assert response.status_code == 200
        data = response.json()
        assert data["mode"] == "local"
        assert data["question"]["id"] == key
        assert data["question"]["text"] == question
        profile["answers"].append({"id": key, "text": choice})

    plan = api.post("/api/v1/plan", json=profile).json()
    request = {"plan": plan, "track_id": plan["tracks"][0]["id"], "done": [],
               "message": "Как подготовиться к собеседованию?"}
    answer = api.post("/api/v1/plan/ask", json=request).json()
    assert answer["engine"] == "local"
    assert answer["answer"].startswith("Выбери один учебный проект.")
    account = {"minor": True, "consent": True}
    assert api.post("/api/v1/cabinet/create", json=account).status_code == 403
    account["guardian"] = True
    assert api.post("/api/v1/cabinet/create", json=account).status_code == 200


def test_simple_language_keeps_topic_specific_questions(api):
    headers = {"X-Pulse-Simple": "1"}
    for education, answers, word in [
        ({"year": "10 класс"}, [], "до поступления"),
        ({"year": "1 курс"}, [{"id": "goal", "text": "Я веду свой блог"}], "блог"),
    ]:
        body = {"minor": True, "education": education, "answers": answers}
        data = api.post("/api/v1/interview", json=body, headers=headers).json()
        assert word in data["question"]["text"].lower()


@pytest.mark.parametrize("detail", [
    "Я глухая", "Я слепая", "У меня слабое зрение", "Плохо слышу", "Я не слышу",
    "У меня нарушение слуха", "Я слабовидящий", "У меня ОВЗ",
])
def test_sensitive_details_cannot_enter_portfolio(detail):
    interest = "Изучаю компьютерное зрение"
    assert not private_text(interest)
    text = detail + ". " + interest
    assert private_text(text)
    assert detail not in redact(text)
    assert interest in redact(text)
