"""Non-scoring unit tests of the local speech/text fallback."""
import pytest

from catalogue import BY_ID
from free_text import analyse


# Include activities described without naming the job. No student data.
ACTIVITIES = {
    1: "люблю подбирать тарифы покупателям",
    2: "свожу отчёты и считаю формулами",
    3: "ищу зависимости в показателях",
    4: "собираю записи из нескольких разных источников",
    5: "учу нейронку предсказывать спрос",
    6: "выкатываю обновления на сервер",
    7: "рулю командой и распределяю задачки",
    8: "ищу новых сотрудников",
    9: "мне нравится писать на джаве",
    10: "делаю лендинги",
    11: "на бирже покупаю акции",
    12: "мне нравится следить за трафиком",
    13: "интересна оценка защищенности приложений, ищу уязвимости",
    14: "собираю ботов для телеги",
    15: "мне нравится ломать приложения и искать где что не работает",
    16: "делаю чтобы кнопочки на экране располагались удобно",
    17: "хочу выяснять что нужно заказчику",
    18: "рисую обложки друзьям",
    19: "слежу за доступностью сервисов",
    20: "решаю кому можно читать базу",
    21: "хочу защищать аккаунты от мошенников",
    22: "расследую атаки",
    23: "отвечаю на жалобы",
    24: "пишу заметки для журнала",
    25: "оцениваю платежеспособность",
    26: "раскручиваю бренды",
    27: "пишу под андроид",
    28: "пишу под айфон",
    29: "интересно сколько выдержит сервер",
    30: "защищаю права в суде",
    31: "пишу прошивки",
    32: "учу комп отличать котиков от собак",
    33: "собираю машинки с мотором",
    34: "вручную нажимаю кнопки",
    35: "описываю взаимодействие сервисов",
    36: "люблю считать деньги и следить за тратами",
}


@pytest.mark.parametrize("role", sorted(BY_ID))
def test_catalogue_activities_have_concrete_evidence(role):
    matches, axes = analyse(ACTIVITIES[role])
    assert list(matches) == [role]
    assert 0 < matches[role] <= 1
    assert not axes


@pytest.mark.parametrize(("text", "axis"), [
    ("Мне нравятся головоломки", "logic"),
    ("Люблю заботиться о других", "communication"),
    ("Я объясняю друзьям сложное простыми словами", "communication"),
    ("Люблю возиться с железом", "code"),
    ("Нравится фантазировать", "product"),
    ("Нравится раскладывать всё по полочкам", "system"),
])
def test_general_preferences_do_not_invent_a_job(text, axis):
    assert analyse(text) == ({}, {axis})


@pytest.mark.parametrize("text", [
    "", "да", "Пока не знаю", "без понятия", "Нет опыта", "э э э, ну…",
    "выбрать профессию", "Просто хочу хорошо зарабатывать", "Есть вопрос",
    "Ищу работу", "всё нормально", "только начинаю", "работа в команде",
    "не работает", "люблю котиков и собак", "учу кота отличать собак",
    "играю на компе", "у меня айфон", "новые ботинки", "я думаю головой",
    "слово " * 120, "👀 ??? 123", "бот бот бот", "прочее",
])
def test_insufficient_evidence_is_empty(text):
    assert analyse(text) == ({}, set())


def test_spoken_terms_and_repetition_do_not_multiply_evidence():
    assert analyse("Собираю ботов для телеги!") == analyse("собираю БОТОВ для ТГ " * 3)
    assert analyse("хочу научить компьютер различать кошек и собак")[0].keys() == {32}
    assert analyse("ДЕЛАЮ приложения для айфонов")[0].keys() == {28}
    assert analyse("Ищу где что не работает")[0].keys() == {15}


def test_only_independent_role_evidence_is_returned():
    one, _ = analyse("собираю ботов для телеги")
    both, _ = analyse("Собираю ботов для телеги и рисую обложки")
    assert set(both) == {14, 18}
    assert both[14] < one[14]
    assert list(both.values()) == sorted(both.values(), reverse=True)
    text = "пишу ботов, рисую обложки, распределяю задачи"
    three, _ = analyse(text)
    assert len(three) == 2 and three.keys() <= {14, 18, 7}
    assert three == analyse(text)[0]


def test_distinct_general_interests_survive_together():
    assert analyse("сочиняю стихи и решаю головоломки") == ({}, {"logic", "product"})


def test_free_text_flows_into_role_order_and_interest_estimates():
    from calibration import make_profile, direction_fit
    from interview import Answer, Interview, rank
    for role, text in ACTIVITIES.items():
        req = Interview(answers=[Answer(id="interest", text=text)])
        assert rank(req)[0][0] == role
        assert direction_fit(make_profile(req))[str(role)] > 0
    for text in ("Не знаю", "Не хочу собирать ботов для телеги"):
        req = Interview(answers=[Answer(id="interest", text=text)])
        assert not direction_fit(make_profile(req))
