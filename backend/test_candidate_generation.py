"""Synthetic, anonymous HR generation. No model server or external service."""
import pytest

import cabinet_store
import economy
import hr_review
from test_cabinet import ADMIN, APP, call, create, isolated, journey, save
from test_hr_assistant import REVIEW, temporary_workspace
from test_hr_live import publish


class Local:
    engine = "qwen"
    local = "http://127.0.0.1"

    def __init__(self):
        self.payload = []

    async def compose(self, purpose, instruction, facts, fields):
        self.payload.append((purpose, instruction, facts, fields))
        topic = facts["тема обзора"]
        return {"overview": f"Обсудите задачу по теме «{topic}». Уточните, как проверить результат.",
                **{k: f"Как бы вы проверили граничный случай в задаче по теме «{v}»?"
                   for k, v in facts["вопросы"].items()}}


def _candidate(journey):
    who = create()
    save(who, journey)
    return who, call("/preferences", who, {"share": True})["id"]


def test_generated_brief_and_questions_only_use_controlled_facts(journey):
    model = APP.state.coach = Local()
    t = journey["plan"]["tracks"][0]
    scene = t["scene"][0]
    journey["played"] = {t["id"]: [next(i for i, v in enumerate(scene["choices"]) if v["correct"])]}
    key, candidate = _candidate(journey)
    offer = publish(title="Тайное название", skills=[scene["skill"], "Java"], accept_partial=True)
    call("/applications", key, {"action": "apply", "id": offer["id"], "letter": "Учебный пример на Java."})
    [a] = call("/hr", ADMIN)["candidates"][0]["applications"]
    ref = {"candidate": candidate, "submission": a["submission"]}
    report = call(REVIEW, ADMIN, ref)
    assert report["engine"] == "qwen" and report["generated"]
    assert "Обсудите задачу" in report["overview"] and "верное решение" in report["overview"]
    assert len(report["questions"]) == 2
    assert all(q["skill"] in q["text"] for q in report["questions"])
    [(purpose, instruction, facts, fields)] = model.payload
    assert purpose == "hr_review" and set(fields) == {"overview", "q1", "q2"}
    assert set(facts["требования"]) == {scene["skill"], "Java"}
    assert "Верное решение" in facts["данные"][scene["skill"]]
    assert "упоминание в письме" in facts["данные"]["Java"]
    assert all(text not in str(model.payload) for text in
               (a["submission"], candidate, offer["id"], offer["title"], offer["url"], key, ADMIN,
                "Учебный пример", "axes", "progress"))
    assert "Обсудите задачу" not in str(call("/me", key))


def test_project_details_or_contacts_do_not_enter_prompt():
    data = {"portfolio": [{"title": "Скрытый текст", "skills": ["Хакатон в Туле", "SQL"],
                           "url": "https://example.org/", "summary": "Описание проекта",
                           "review": {"source": "GitHub", "skills": ["Python", "Агентная разработка"],
                                      "fork": True, "partial": True}}],
            "skills": [], "studying": ["SQL"], "id": "test@example.org"}
    rows = hr_review._evidence(data, None, None)["rows"]
    selected, _ = hr_review._questions(rows)
    facts = hr_review._brief_facts(rows, selected)
    assert set(facts["данные"]) == {"SQL", "Python", "Агентная разработка"}
    assert "форк" in facts["данные"]["Python"] and "частичный" in facts["данные"]["Python"]
    assert "указано студентом" in facts["данные"]["Агентная разработка"]
    assert all(term not in str(facts) for term in ("Скрытый", "example.org", "Описание", "Хакатон", "Туле"))


@pytest.mark.parametrize("bad", [
    "У кандидата отличные навыки Python, нанимайте.",
    "Этот специалист по Python подходит для работы.",
    "Этот человек знает Python на 80%.",
    "Результат по Python — 9 из 10.",
    "Есть большой опыт в Python и JavaScript.",
    "Спросите про возраст при обсуждении Python.",
    "Отправьте задачу по Python на abc@example.org.",
    "Обсудите результаты на собеседовании.",
    "<script>Python</script>",
])
def test_unacceptable_answers_are_rejected(bad):
    text = {"overview": bad, "q1": "Как бы вы проверили обработку ошибок в Python?"}
    assert hr_review._checked_answers(text, {"overview": 440, "q1": 160}, ["Python"]) is None


def test_plan_only_topic_is_not_an_example_or_claim_about_experience():
    rows = hr_review._evidence({"skills": [], "studying": ["Веб-фреймворки"],
                               "portfolio": [{"skills": [], "review": {"source": "Локальная папка",
                                                                        "skills": ["Python", "SQL"]}}]},
                               None, None)["rows"]
    selected, _ = hr_review._questions(rows)
    facts = hr_review._brief_facts(rows, selected)
    assert facts["тема обзора"] == "Python"
    assert facts["без подтверждения практики"] == ["Веб-фреймворки"]
    assert "№1" in facts["данные"]["Python"] and facts["данные"]["Веб-фреймворки"] == "В плане обучения"
    fields = {"overview": 440, "q1": 160}
    reply = {"overview": "Предложите проверить результат задачи №1 на Python.",
             "q1": "Как бы вы настроили веб-фреймворк для тестов?"}
    assert "№1" in hr_review._checked_answers(reply, fields, ["Python"])[0]
    for bad in [{"overview": "Кандидат изучал Python, веб-фреймворки и SQL в рамках учебного проекта."},
                {"overview": "Предложите задачу на Python. Студент изучал веб-фреймворки."},
                {"q1": "Как вы настраивали фреймворк в учебном проекте?"},
                {"q1": "Как бы вы проверили, что кандидат нашёл верное решение в примере с данными?"},
                {"q1": "Как бы вы описали свой прошлый опыт настройки фреймворка?"}]:
        assert hr_review._checked_answers({**reply, **bad}, fields, ["Python"]) is None


@pytest.mark.parametrize("failure", [None, {}, {"overview": "Текст без вопросов"}, TimeoutError()])
def test_fallback_does_not_claim_model_or_trigger_a_second_request(journey, failure):
    class Broken(Local):
        async def compose(self, *args):
            self.payload.append(args)
            if isinstance(failure, BaseException):
                raise failure
            return failure

    model = APP.state.coach = Broken()
    _, candidate = _candidate(journey)
    report = call(REVIEW, ADMIN, {"candidate": candidate})
    assert report["engine"] == "local" and not report["generated"]
    assert report["questions"] and len(model.payload) == 1


def test_budget_or_revoked_profile_blocks_model(journey, monkeypatch):
    model = APP.state.coach = Local()
    key, candidate = _candidate(journey)
    ref = {"candidate": candidate}
    with monkeypatch.context() as patch:
        patch.setattr(economy, "policy", lambda: {"cap": 0})
        assert not call(REVIEW, ADMIN, ref)["generated"]
    call("/preferences", key, {"share": False})
    call(REVIEW, ADMIN, ref, 404)
    assert not model.payload


@pytest.mark.parametrize("hide_profile", [True, False])
def test_recheck_privacy_after_generation(journey, hide_profile):
    key, candidate = _candidate(journey)
    offer = publish(skills=["SQL"], accept_partial=True)
    call("/applications", key, {"action": "apply", "id": offer["id"]})
    [item] = call("/hr", ADMIN)["candidates"][0]["applications"]

    class Revoke(Local):
        async def compose(self, *args):
            with cabinet_store.archive() as db:
                owner = cabinet_store.owner_id(key)
                state = db.one(owner)
                if hide_profile:
                    state["share"] = False
                else:
                    state["applications"][0]["status"] = "cancelled"
                db.put(owner, state)
            return await super().compose(*args)

    model = APP.state.coach = Revoke()
    call(REVIEW, ADMIN, {"candidate": candidate, "submission": item["submission"]}, 404)
    assert len(model.payload) == 1
