"""Private employer briefing over the same consented projection as HR search."""
import re
import unicodedata

import httpx
from fastapi import HTTPException
from pydantic import Field, StrictBool
from starlette.concurrency import run_in_threadpool

import ai_audit
import economy
import hr_catalog
import opportunities
from cabinet_store import DB_ERRORS, archive
from hr_assistant import choose
from interview import ABUSE, HEALTH, INJECTION, PRIVACY, Strict
from trajectory import PRACTICE


class Review(Strict):
    candidate: str = Field(pattern=r"^[a-f0-9]{16}$")
    compose_cloud: StrictBool = False
    offer: str | None = Field(default=None, pattern=r"^partner-[a-f0-9]{16}$")
    submission: str | None = Field(default=None, pattern=r"^[a-f0-9]{16}$")


def _read(data):
    with archive(write=False) as db:
        card = next((p for p in db.public() if p["id"] == data.candidate), None)
        if not card:
            raise HTTPException(404, "Профиль закрыт или удалён.")
        applications = card.get("applications", [])
        if data.submission:
            application = next((a for a in applications if a["submission"] == data.submission), None)
            if not application or data.offer and data.offer != application["id"]:
                raise HTTPException(404, "Отклик недоступен. Обновите список кандидатов.")
        else:
            application = next((a for a in applications if a["id"] == data.offer), None)
        key = application["id"] if application else data.offer
        offer = next((x for x in opportunities.list_open(db=db) if x["id"] == key), None) if key else None
        if data.offer and not offer:
            raise HTTPException(409, "Позиция закрыта. Обновите каталог.")
    return _evidence(card, application, offer)


def _evidence(card, application, offer):
    # Free text can indicate a topic for discussion, never a demonstrated skill.
    mentioned = hr_catalog.extract(application.get("letter", "")) if application else []
    known = set(hr_catalog.skill_bank())
    portfolio = {}
    self_reported = set()
    if card.get("portfolio"):
        from repository_review import LANG, AI_SKILLS, PROJECT_SKILLS
        self_reported.update(AI_SKILLS.values())
        known.update(self_reported)
        known.update(PROJECT_SKILLS.values())
        known.update(LANG.values())
    for n, item in enumerate(card.get("portfolio", []), 1):
        review = item.get("review") or {}
        reviewed = review.get("skills", [])
        for skill in dict.fromkeys(item["skills"] + reviewed):
            source = "Навык указан в портфолио"
            if skill in self_reported:
                source = "Использование ИИ указано студентом"
            elif skill in reviewed:
                source = ("Есть в сводке локальной папки" if review.get("source") == "Локальная папка"
                          else "Есть признаки в репозитории")
                if review.get("fork"):
                    source += " (форк)"
                elif review.get("control_verified") is True:
                    source += " (подтверждена запись в репозиторий)"
                elif review.get("control_verified") is False:
                    source += " (доступ на запись не подтверждён)"
                if review.get("partial"):
                    source += " (частичный обзор)"
            portfolio.setdefault(skill, []).append(f"{source} · работа №{n}")
    required = offer["skills"] if offer and not offer.get("role_only") else []
    solved = card["skills"]
    completed = card.get("completed_skills", [])
    examples = card.get("example_skills", [])
    planned = card["studying"]
    topics = dict.fromkeys(required + solved + list(portfolio) + examples + completed + mentioned + planned)
    rows = []
    for skill in topics:
        if skill not in known:
            continue
        # With a vacancy, prioritise the filters and keep other demonstrated strengths.
        if required and skill not in required and skill not in solved and skill not in portfolio and skill not in mentioned:
            continue
        evidence = []
        if skill in solved:
            evidence.append("Верное решение в примерке")
        if skill in portfolio:
            evidence.extend(portfolio[skill][:2])
        if skill in examples:
            evidence.append("Студент указал пример в карте")
        if skill in completed:
            evidence.append("Материал отмечен пройденным")
        if skill in planned:
            evidence.append("В плане обучения")
        if skill in mentioned:
            evidence.append("Есть упоминание в письме")
        level = ("practice" if skill in solved else "example" if skill in portfolio or skill in examples
                 else "check")
        rows.append({"skill": skill, "evidence": evidence or ["В открытом профиле нет данных"],
                     "required": skill in required, "level": level})
    return {"rows": rows, "position": (offer or application or {}).get("title"),
            "application": bool(application), "closed": bool(application and not offer),
            "filters": bool(required)}


def _questions(rows):
    tasks = {case["name"]: case["prompt"] for case in PRACTICE.values()}
    # Cover different evidence levels, with the position's requirements first.
    focus = [row for row in rows if row["required"]] or rows
    order = {"example": 0, "check": 1, "practice": 2}
    selected = list({row["level"]: row for row in reversed(focus)}.values())
    selected.sort(key=lambda row: order[row["level"]])
    selected += [row for row in focus if row not in selected][:3-len(selected)]
    options = []
    for row in selected:
        skill = row["skill"]
        practical = tasks.get(skill, f"Как бы вы проверили результат первой задачи по теме «{skill}»?")
        own = f"Какую часть работы по теме «{skill}» вы сделали сами? Покажете результат?"
        process = f"Как бы вы проверили результат задачи по теме «{skill}» и нашли ошибку?"
        example = f"Можете рассказать о конкретной задаче по теме «{skill}» и объяснить выбор решения?"
        options.append({"practice": [example, process, practical],
                        "example": [own, practical, example],
                        "check": [practical, process, example]}[row["level"]])
    return selected, options


def _observations(rows):
    """Every alternative must be supported independently of the model's pick."""
    focus = [r for r in rows if r["required"]] or rows
    examples = [r["skill"] for r in focus if r["level"] == "example"]
    practice = [r["skill"] for r in focus if r["level"] == "practice"]
    pending = [r["skill"] for r in focus if r["level"] == "check"]
    findings = []
    if practice:
        findings.append(f"В примерке верно решена задача по теме «{practice[0]}». Попросите применить тот же подход в новой задаче.")
    if examples:
        findings.append(f"По теме «{examples[0]}» есть пример. Предложите показать результат и объяснить одно собственное решение.")
    if pending:
        findings.append(f"По теме «{pending[0]}» не хватает примеров практики. Подойдёт короткая задача с обсуждением хода решения.")
    if len(findings) < 3 and practice:
        findings.append(f"В обсуждении темы «{practice[0]}» можно перейти от учебного ответа к проверке результата и разбору ошибок.")
    if len(findings) < 3 and examples:
        findings.append(f"Чтобы оценить навык «{examples[0]}», уточните, за какую часть работы отвечал сам студент.")
    if len(findings) < 3 and pending:
        findings.append(f"Уточните, где студент применял навык «{pending[0]}». Одних открытых сведений для вывода мало.")
    return (findings + ["Уточните, какие решения студент принимал сам и как проверял результат."])[:3]


_BRIEF = (
    "Проводи техническое интервью со студентом по новой рабочей задаче. "
    "В overview дай интервьюеру одно действие с критерием проверки (до 25 слов). "
    "Начни «Предложите», назови главную тему дословно. Пример для темы Excel — "
    "«Предложите собрать в Excel таблицу продаж и проверить, сходится ли итог с исходными данными». "
    "Все q — вопросы напрямую студенту, он исполнитель, а не интервьюер. По одному на каждую тему. "
    "Начни каждый с «Как бы вы», закончи знаком вопроса. До 15 слов. "
    "Придумай конкретные рабочие ситуации, используя только указанные технологии. "
    "Не обсуждай других людей, опыт, статус обучения, источник данных, личность или найм."
)
_UNSUITABLE = re.compile(
    r"@|://|www\.|[<>%]|(?:\d[ ().+-]*){7}|\b(?:наня|найм|наним|отклон|откаж|отказат|пригла[сш]|"
    r"принять на работу|взять на работу|подходит|подойд[её]т|трудоустро|пригодн|рейтинг|балл|вероятност|шанс|"
    r"оценк[аиу]\s*(?:кандидата|соискателя|[:—-]|\d)|рекоменду[юе]м? (?:брать|взять|принять)|\d+\s*(?:из|/)\s*\d+|"
    r"пол\b|гендер|мужчин|женщин|возраст|национальн|гражданств|религи|семейн|дети\b|беремен|"
    r"характер\b|темперамент|личност|трудолюб|безответствен|ленив|талантлив|"
    r"паспорт|телефон|адрес прожив|зарплат|junior|middle|senior|джуниор|мидл|сеньор)", re.I)


def _brief_facts(rows, selected):
    # This projection contains only canonical skill names and server-written evidence.
    # Prioritise all prompts and vacancy filters before optional skills.
    topics = {f"q{i}": row["skill"] for i, row in enumerate(selected, 1)}
    facts = {}
    for row in selected + rows:
        if len(facts) >= 12:
            break
        sources = row["evidence"][:2] if row["skill"] in topics.values() else row["evidence"][:1]
        facts[row["skill"]] = ". ".join(sources)
    focus = next((r for r in selected if r["level"] != "check"), selected[0])
    return {"тема обзора": focus["skill"], "вопросы": topics,
            "ситуация": "Сервис учёта заказов. В заказе есть дата, сумма, статус и список позиций."
                          if focus["skill"] in ("SQL","Python") else "Учебный проект в небольшой команде.",
            "требования": [r["skill"] for r in rows if r["required"]],
            "без подтверждения практики": [r["skill"] for r in selected if r["level"] == "check"],
            "данные": facts}


_ACTION = re.compile(r"^(?:предложите|обсудите|попросите|проверьте|дайте|задайте|уточните)\b", re.I)
_HYPOTHETICAL = re.compile(
    r"^(?:представьте|допустим|если|как бы вы|что бы вы|(?:как|что|какие|какой|какую|с чего)\b.{0,60}\bбы\b)", re.I)
_PAST = re.compile(
    r"\b(?:изучал|владеет|знает|научил|работал|занимал|реализовал|выполнил|использовал|"
    r"разработал|применял|настраивал|создал|решал|решил|сделал)\w*\b", re.I)


def _checked_answers(reply, fields, skills, related=()):
    if not isinstance(reply, dict) or set(reply) != set(fields):
        return None
    answers = []
    for key, limit in fields.items():
        if not isinstance(reply[key], str):
            return None
        text = hr_catalog.compact(reply[key])
        checked = unicodedata.normalize("NFKC", text)
        if (not 12 <= len(text) <= limit or not re.search("[а-яА-Я]", checked)
                or any(unicodedata.category(c) in {"Cf", "Cc"} for c in checked)
                or any(p.search(checked) for p in (ABUSE, PRIVACY, INJECTION, HEALTH, _UNSUITABLE))):
            return None
        if key == "overview":
            if not _ACTION.match(text) or _PAST.search(text):
                return None
        elif not text.endswith("?") or not _HYPOTHETICAL.match(text) or re.search(
                r"\b(?:опыт\w*|раньше|уже|прежн\w*|прошл\w*|реальн\w* проект\w*|кандидат\w*|соискател\w*|примерк\w*)\b", text, re.I):
            return None
        answers.append(text)
    # A generic applicant summary without a single relevant skill is not useful.
    # Match the first stem of a Russian skill to allow word endings to change.
    terms = [hr_catalog.norm(skill) for skill in skills]
    overview = hr_catalog.norm(answers[0])
    if not any(re.search(r"(?<!\w)" + (re.escape(term[:6]) if re.match("[а-я]", term)
                                       else re.escape(term) + r"(?![\w+#])"), overview) for term in terms):
        return None
    # Do not let the model attach an unrelated programming language to this candidate.
    from repository_review import LANG
    allowed = set(terms) | {hr_catalog.norm(name) for name in related}
    if any(re.search(r"(?<!\w)" + re.escape(lang) + r"(?![\w+#])", overview)
           for lang in {hr_catalog.norm(name) for name in LANG.values()} - allowed):
        return None
    if len(set(answers)) != len(answers):
        return None
    return answers


async def _compose(coach, rows, selected, *, cloud):
    facts = _brief_facts(rows, selected)
    fields = {"overview": 440, **{key: 250 for key in facts["вопросы"]}}
    try:
        if not (await run_in_threadpool(economy.policy))["cap"]:
            ai_audit.record("local", "hr_review", "local")
            return None
        write = coach.compose_cloud if cloud else coach.compose
        reply = await write("hr_review", _BRIEF, facts, fields)
    except DB_ERRORS + (ValueError, KeyError, TypeError, OSError, httpx.HTTPError):
        ai_audit.record(coach.engine, "hr_review", "fallback")
        return None
    if reply is None:
        return None
    topic = facts["тема обзора"]
    related = [row["skill"] for row in rows if row["level"] != "check"]
    answers = _checked_answers(reply, fields, [topic], related)
    if answers:
        # Source statements are copied from the server, never inferred by the model.
        source = next(row["evidence"][0] for row in selected if row["skill"] == topic)
        gap = next((r["skill"] for r in selected if r["level"]=="check" and r["skill"]!=topic), None)
        pending = f" По теме «{gap}» пока нет подтверждённой практики." if gap else ""
        answers[0] = f"{topic} — {source[0].lower()}{source[1:]}.{pending} {answers[0]}"
    ai_audit.record(coach.engine, "hr_review", "used" if answers else "unsafe")
    return answers


async def review(data: Review, coach):
    result = await run_in_threadpool(_read, data)
    selected, options = _questions(result["rows"])
    if not selected:
        return {**result, "engine": "local", "generated": False,
                "overview": "Пока нет открытых сведений о навыках.", "questions": []}
    alternatives = [_observations(result["rows"]), *options]
    generated = False
    cloud = bool(coach and coach.engine == "gigachat" and data.compose_cloud and hasattr(coach, "compose_cloud"))
    if cloud or (getattr(coach, "local", "") and hasattr(coach, "compose")):
        answers = await _compose(coach, result["rows"], selected, cloud=cloud)
        generated = bool(answers)
        engine = coach.engine if generated else "local"
        if not answers:
            answers = [group[0] for group in alternatives]
    else:
        # Preserve constrained cloud selection, without sending the local evidence.
        facts = [{"навык": row["skill"], "в фильтре": row["required"], "данные": row["level"]} for row in selected]
        legacy = None if coach and coach.engine == "gigachat" and "compose_cloud" in data.model_fields_set else coach
        engine, answers = await choose(legacy, "hr_review",
            "В первом списке выбери самый полезный вывод для беседы с кандидатом, в остальных — вопрос "
            "для проверки каждого навыка. practice — есть решение учебной задачи, example — заявлен пример, "
            "check — практика не подтверждена. Не решай вопрос о найме.",
            alternatives, facts)
    # A model request must hold no locks. Recheck consent and the evidence after it returns.
    if coach and coach.engine != "local" and result != await run_in_threadpool(_read, data):
        raise HTTPException(409, "Данные изменились во время разбора. Обновите профиль и повторите.")
    return {**result, "engine": engine, "generated": generated, "overview": answers[0],
            "questions": [{"skill": row["skill"], "text": text} for row, text in zip(selected, answers[1:])]}
