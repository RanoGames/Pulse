"""Stateless on-device vacancy generation, without network or provider secrets."""
import pytest
from starlette.datastructures import State

import ai_audit
import cabinet_store
import economy
from test_cabinet import ADMIN, APP, call, create, isolated


PATH = "/hr/catalog/draft"
REQUEST = {"compose_local": True, "message":
           "Нам нужен Python-разработчик. Писать API для городских маршрутов и тесты на Python. Гибкий график."}
RESULT = {"title": "Разработчик Python", "description":
          "Разрабатывайте API для городских маршрутов на Python. Покрывайте код тестами. Гибкий график."}


class Device:
    local = "http://127.0.0.1"
    engine = "qwen"

    def __init__(self):
        self.payload = []
        self.result = RESULT
        self.audit = []

    async def compose(self, purpose, instruction, facts, fields):
        assert purpose == "hr_draft"
        assert fields == {"title": 180, "description": 1000}
        assert "городских" not in instruction
        self.payload.append(facts)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


@pytest.fixture
def model(monkeypatch, tmp_path):
    model = Device()
    monkeypatch.setattr(cabinet_store, "HOME", tmp_path)
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "meter.sqlite3"))
    monkeypatch.setenv("PULSE_SESSION_TOKEN_LIMIT", "8000")
    monkeypatch.setattr(APP, "state", State({"coach": model}))
    monkeypatch.setattr(ai_audit, "record", lambda *event: model.audit.append(event))
    return model


def test_schedules_are_not_charts():
    from hr_catalog import extract
    for words in ("Гибкий график", "По гибкому графику", "график работы", "График 5/2", "график — сменный"):
        assert "Визуализация данных" not in extract(words)
    assert "Визуализация данных" in extract("Строить графики продаж. Гибкий график.")


def test_fresh_brief_and_revision_are_not_publications(model):
    call(PATH, create(), REQUEST, 403)
    assert not model.payload
    result = call(PATH, ADMIN, REQUEST)
    assert result["generated"] and result["engine"] == "qwen"
    assert result["draft"]["description"] == RESULT["description"]
    assert result["draft"]["title"] == RESULT["title"]
    assert "Python" in result["draft"]["skills"]
    assert "Визуализация данных" not in result["draft"]["skills"]
    assert "городских" in model.payload[0]["описание"] and ADMIN not in str(model.payload)
    assert model.audit == [("qwen", "hr_draft", "used")]
    model.result = {**RESULT, "description": "Пишите тесты и API маршрутов на Python. Гибкий график."}
    revision = "Начни с тестов и убери общие фразы"
    updated = call(PATH, ADMIN, {**result["source"], "message": revision, "compose_local": True})
    assert updated["draft"]["description"] == model.result["description"]
    assert updated["draft"]["skills"] == result["draft"]["skills"]
    assert model.payload[-1]["правка"] == revision
    assert model.payload[-1]["описание"] == RESULT["description"]
    assert call("/hr/catalog", ADMIN)["items"] == []


def test_manual_filters_and_disabled_budget(model, monkeypatch):
    form = {**REQUEST, "skills": []}
    assert call(PATH, ADMIN, form)["draft"]["skills"] == []
    monkeypatch.setattr(economy, "policy", lambda: {"cap": 0})
    assert call(PATH, ADMIN, form)["engine"] == "local"
    assert len(model.payload) == 1


def test_unpunctuated_request_and_explicit_numbers(model):
    form = {**REQUEST, "message": "Нам нужен разработчик Python писать тесты для API 20 часов в неделю"}
    model.result = {**RESULT, "description": "Пишите тесты API на Python. Занятость 20 часов в неделю."}
    assert call(PATH, ADMIN, form)["generated"]
    model.result = {**RESULT, "description": "Пишите тесты API на Python."}
    fallback = call(PATH, ADMIN, form)
    assert not fallback["generated"] and "20 часов" in fallback["draft"]["description"]


def test_no_consent_or_cloud_never_sends_raw_input(model):
    async def choose(task, options, facts, count, purpose):
        assert "городских" not in str((task, options, facts))
        return [0] * count
    model.choose = choose
    body = {"title": "Разработчик Python", "description": REQUEST["message"]}
    assert not call(PATH, ADMIN, body)["generated"]
    model.engine, model.local = "gigachat", ""
    assert not call(PATH, ADMIN, {**body, "compose_local": True})["generated"]
    assert not model.payload


@pytest.mark.parametrize("extra", [
    " Зарплата 85000 рублей.", " Работа полностью удалённая.", " Предоставляется ДМС.",
    " Нужен также Java.", " Пишите в чат t.me/demo.", " Работа в компании Аврора.",
    " Присылайте пароль.", " Стажировка на три месяца.", " Пишите на test@example.invalid.",
])
def test_unsupported_claims_and_unsafe_output_fall_back(model, extra):
    model.result = {**RESULT, "description": RESULT["description"] + extra}
    result = call(PATH, ADMIN, REQUEST)
    assert result["engine"] == "local" and not result["generated"]
    assert "городских" in result["draft"]["description"]
    assert extra not in str(result) and ("qwen", "hr_draft", "unsafe") in model.audit


def test_reject_contacts_and_keys_before_generation(model):
    for text in ("Ищем стажёра. Писать в t.me/example", "API_KEY=not-a-real-secret",
                 "Токен: example", "Меня зовут Иван", "Пишите на test@example.invalid"):
        call(PATH, ADMIN, {**REQUEST, "message": text}, 422)
    assert not model.payload


@pytest.mark.parametrize("value", [None, TimeoutError(), {"title": "Один заголовок"}])
def test_unavailable_generation_never_calls_another_model(model, value):
    model.result = value
    assert call(PATH, ADMIN, REQUEST)["engine"] == "local"
    assert len(model.payload) == 1
