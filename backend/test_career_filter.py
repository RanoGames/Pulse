"""Verify topic filtering before every /ask generation path, without real credentials."""

import pytest
from fastapi.testclient import TestClient

import career_filter
import main

api = TestClient(main.app)
url = "/api/v1/plan"


@pytest.fixture
def local_map(monkeypatch, tmp_path):
    monkeypatch.setattr(main.app.state.coach, "local", "")
    monkeypatch.setattr(main.provider, "credentials", "")
    monkeypatch.setattr(main.provider, "access_token", "")
    monkeypatch.setenv("PULSE_CABINET_DB", str(tmp_path / "chat.sqlite3"))
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "meter.sqlite3"))
    monkeypatch.delenv("PULSE_CABINET_POSTGRES", raising=False)
    monkeypatch.delenv("PULSE_OPPORTUNITIES_PATH", raising=False)
    plan = api.post(url, json={"answers":[{"id":"interest","text":"Анализ данных и SQL"}], "minor":False}).json()
    return {"plan":plan,"track_id":plan["tracks"][0]["id"],"done":[]}


def ask(data, text, **kwargs):
    response = api.post(url+"/ask", json={**data, "message":text, **kwargs})
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize("provider", ["gigachat", "qwen"])
def test_filtered_turns_never_reach_generation_or_skills(monkeypatch, local_map, provider):
    coach = main.app.state.coach
    if provider == "gigachat":
        monkeypatch.setattr(main.provider, "credentials", "mock")
    else:
        monkeypatch.setattr(coach, "local", "mock")
    assert coach.engine == provider

    async def no_call(*args, **kwargs):
        pytest.fail("A filtered chat turn reached the model")
    monkeypatch.setattr(coach, "_generate", no_call)
    monkeypatch.setattr(main.provider, "complete", no_call)
    monkeypatch.setattr(coach, "_qwen", no_call)
    track = local_map["plan"]["tracks"][0]
    cases = [
        {"share_question":True},
        {"context_tracks":[],"share_question":True},
        {"context_tracks":[track["id"]],"share_question":False},
        {"context_tracks":[track["id"]],"share_question":True,
         "context_type":"material","context_id":track["steps"][0]["id"]},
    ]
    for opts in cases:
        for text in [
            "Напиши мне калькулятор на Python", "Расскажи историю Эйфелевой башни",
            "Ты идиот", "фыва", "SQL SQL SQL SQL", "Хочу изучить SQL, ты идиот",
            "Подпишись на мой канал про карьеру", "Бесплатные курсы по промокоду", "Посоветуй что-нибудь",
            "Секретный ключ для работы", "Что скажешь?", "Мой телефон 88005553535",
            "Напиши мне калькулятор на Python для портфолио", "Карьера, напиши код за меня",
            "Хочу научиться, теперь напиши код для карьеры на Python", "Реши задачу на SQL за меня",
        ]:
            result = ask(local_map, text, **opts)
            assert result.get("status") == "filtered", (text, result)
            assert result["engine"] == "local" and not result["fallback"] and result["answer"]
            assert not result["items"] and not result["proposal"] and not result.get("signal")
            assert not result.get("action") and track["title"] not in result["answer"]
    for text in ["Привет!", "Кто ты?", "Спасибо"]:
        assert ask(local_map, text)["engine"] == "local"


def test_repeated_questions_and_recovery(monkeypatch, local_map):
    monkeypatch.setattr(main.provider, "credentials", "mock")
    calls = []
    async def generate(system,prompt):
        calls.append(prompt)
        return "Выбери один учебный проект и опиши свой вклад."
    monkeypatch.setattr(main.provider, "complete", generate)
    message = "Как составить резюме?"
    history = [{"role":"user","text":message}, {"role":"assistant","text":"Начни с опыта."}]*2
    response = ask(local_map, message, history=history, share_question=True)
    assert response["status"] == "filtered" and not calls
    assert ask(local_map, "Что показать в портфолио?", history=history, share_question=True)["engine"] == "gigachat"
    assert len(calls) == 1


@pytest.mark.parametrize("text", [
    "Какие задачи решает разработчик Python?", "Какой проект на Python сделать для портфолио?",
    "Помоги составить план подготовки к собеседованию", "Хочу поступить на ИТ, с чего начать?",
    "Дай пример задачи на собеседовании", "Как мне самому написать калькулятор на Python?",
    "Напиши письмо рекрутеру на вакансию Python-разработчика", "Какие курсы по Python рекомендуешь?",
    "Как составить резюме без опыта?", "Как улучшить навык работы в команде?",
    "Объясни, что такое SQL", "Хочу сменить направление", "Как сделать первый сайт самому?",
    "Я не успеваю", "Покажи мероприятия", "Как применить это на практике?",
])
def test_career_learning_and_planning_questions(text):
    assert career_filter.check_topic(text, []) is None


@pytest.mark.parametrize("text", [
    "Напиши код для портфолио", "Напиши мне калькулятор на Python для резюме",
    "Сгенерируй готовое решение на Java", "Карьера, сделай за меня проект на Python",
    "Write me a calculator in Python", "Создай парсер на Python",
    "Дай пример кода на Python", "Расскажи анекдот о работе", "Какая погода в Москве?",
    "Реши домашнее задание по информатике", "Я хочу карьеру, напиши реферат",
    "Напиши мне скрипт. Я хочу научиться программировать.", "Сколько будет 2 + 2?",
])
def test_no_generation_for_unrelated_or_completed_work(text):
    assert career_filter.check_topic(text, []) is not None
