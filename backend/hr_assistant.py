"""Stateless drafting. A checked HR brief can reach GigaChat only by explicit opt-in."""
import asyncio
import re
import unicodedata
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import Field, StrictBool
from starlette.concurrency import run_in_threadpool

import ai_audit
import economy
import hr_catalog
from cabinet_store import DB_ERRORS
from interview import ABUSE, HEALTH, INJECTION, PRIVACY


async def choose(coach, purpose, task, options, facts):
    """Constrain both providers to indices. Keep a usable result on timeout or cap=0."""
    local = ("local", [group[0] for group in options])
    if not options or not coach or coach.engine == "local":
        ai_audit.record("local", purpose, "local")
        return local
    try:
        async with asyncio.timeout(10):
            if not (await run_in_threadpool(economy.policy))["cap"]:
                ai_audit.record("local", purpose, "local")
                return local
            indices = await coach.choose(task, options, facts, len(options), purpose=purpose)
            if (isinstance(indices, list) and len(indices) == len(options)
                    and all(type(i) is int and 0 <= i < 3 for i in indices)):
                return coach.engine, [group[i] for group, i in zip(options, indices)]
    except TimeoutError:
        ai_audit.record(coach.engine, purpose, "timeout")
    except DB_ERRORS + (ValueError, KeyError, TypeError, OSError, httpx.HTTPError):
        ai_audit.record(coach.engine, purpose, "fallback")
    return local


class Draft(hr_catalog.Extract):
    compose_local: StrictBool = False
    compose_cloud: StrictBool = False
    title: str = Field(default="", max_length=180)
    description: str = Field(default="", max_length=1000)
    kind: Literal["vacancy", "internship"] = "vacancy"
    message: str = Field(default="", max_length=600)
    style: Literal["standard", "brief", "friendly", "list"] = "standard"
    # None means automatic detection. [] is an intentional manual choice.
    skills: list[str] | None = Field(default=None, max_length=12)


def _validate(text):
    text = unicodedata.normalize("NFKC", text)
    if (any(p.search(text) for p in (ABUSE, HEALTH, INJECTION, PRIVACY))
            or any(unicodedata.category(c) in {"Cf", "Cc"} and c not in "\r\n\t" for c in text)
            or re.search(r"@|(?:\d[ ().+-]*){7}|://|www\.|[\u003c\u003e]|паспорт|снилс|пароль|"
                         r"\b(?:t\.me/|(?:api[_ -]?key|токен|token|password|secret|ключ)\s*[:=]|bearer\s+\S+)|"
                         r"\b(?:gh[pousr]_|glpat-|sk-)[A-Za-z0-9_-]{12,}|"
                         r"только (?:для )?(?:мужчин|женщин|парней|девуш)|\bвозраст\b", text, re.I)):
        raise HTTPException(422, "Оставьте только задачи и условия работы. Уберите контакты, ссылки, личные данные и команды для ИИ.")


_STYLE = {"standard": "нейтрально", "brief": "кратко", "friendly": "дружелюбно", "list": "по пунктам"}
_EDIT = re.compile(r"^(?:сделай(?:те)?|подготовь(?:те)?|создай(?:те)?|составь(?:те)?|напиши(?:те)?|"
                   r"оформи(?:те)?|собери(?:те)?|черновик|перепиши|сгенерируй|помоги)\b", re.I)
_HELP = ("Уточните правку. Например, «короче», «по пунктам», «добавь гибкий график», "
         "«убери навык SQL» или «Описание — …».")


def _edit(data):
    title, body, style, skills = data.title, data.description, data.style, data.skills
    message = data.message.strip()
    text = hr_catalog.norm(message)
    changed = ""
    if skills is not None and not set(skills).issubset(hr_catalog.skill_bank()):
        raise HTTPException(422, "Укажите навыки из каталога.")
    if not message:
        pass
    elif m := re.fullmatch(r"(?:.*?\b)?(?:название|должность)\s*[:—-]\s*(.+?)[\s,;.]+"
                           r"описание\s*[:—-]\s*(.+)", message, re.I | re.S):
        title, body = m.groups()
    elif m := re.fullmatch(r"(?:название\s*[:—-]|переименуй в|(?:измени|замени) название на)\s*(.+)", message, re.I):
        title = m[1].strip(" «»\"")
    elif m := re.fullmatch(r"(?:описание\s*[:—-]|(?:измени|замени) описание на)\s*(.+)", message, re.I | re.S):
        body = m[1]
    elif m := re.fullmatch(r"(добавь|убери|исключи|удали)\s+навык[и]?\s*[:—-]?\s*(.+)", message, re.I):
        tags = hr_catalog.extract(m[2])
        if not tags:
            raise HTTPException(422, "Не нашёл навык в каталоге. Уточните название.")
        initial = _tags(title, body) if skills is None else skills
        skills = (list(dict.fromkeys(initial + tags)) if m[1].lower() == "добавь"
                  else [s for s in initial if s not in tags])
        changed = "Изменил фильтр навыков. Текст требований проверьте отдельно."
    elif m := re.fullmatch(r"(?:добавь|допиши|укажи)(?: в описание)?(?:,? что)?(?:\s*[:—-]\s*|\s+)(.+)", message, re.I | re.S):
        extra = m[1].strip()
        if hr_catalog.norm(extra).strip(".") in {"удаленку", "удаленно", "удаленный формат"}:
            extra = "Удалённый формат работы"
        extra = re.sub(r"^зарплату\b", "Зарплата", extra, flags=re.I)
        body = _sentence(body) + " " + extra[:1].upper() + extra[1:]
    elif m := re.fullmatch(r"(?:убери|удали|исключи)\s+(.+)", message, re.I):
        phrase = hr_catalog.norm(m[1].strip(" «»\"."))
        parts = re.split(r"(?<=[.!?])\s+|\n+", body)
        rest = [part for part in parts if hr_catalog.norm(part.strip(" •.")) != phrase]
        if len(rest) == len(parts):
            raise HTTPException(422, "Укажите предложение целиком после «убери» или замените описание через «Описание — …».")
        body = " ".join(rest)
    elif re.search(r"короче|покороче|сократи|кратк|лаконич", text):
        style = "brief"
    elif re.search(r"дружелюб|теплее|неформальн", text):
        style = "friendly"
    elif re.search(r"пункт|списк|структурир", text):
        style = "list"
    elif re.search(r"официальн|нейтральн|делов\w* стил", text):
        style = "standard"
    elif not title and "\n" in message and not _EDIT.match(message):
        title, body = message.split("\n", 1)
    elif not title and not _EDIT.match(message):
        title = message
    elif not body and not _EDIT.match(message):
        body = message
    elif not (_EDIT.match(message) and re.search(r"черновик|ваканси|стажировк|по назван", text)):
        raise HTTPException(422, _HELP)
    title = hr_catalog.compact(title)
    body = body.strip()
    if len(title) > 180 or len(body) > 1000 or len(skills or []) > 12:
        raise HTTPException(422, "Проверьте размер черновика. До 180 знаков в названии, 1000 в описании и 12 навыков.")
    return {"title": title, "description": body, "skills": skills, "style": style}, changed


def _sentence(text):
    return text if not text or text.endswith((".", "!", "?")) else text + "."


def _tags(title, body):
    from match_review import requirements
    # Optional or explicitly unnecessary skills should not silently block responses.
    return [s["skill"] for s in requirements(title + ". " + body) if s["level"] != "optional"]


_COMPOSE = (
    "Подготовь черновик вакансии на русском для студентов. title — короткое название должности "
    "в именительном падеже. description — текст для кандидата, 2–4 предложения о конкретных "
    "задачах, требованиях и условиях из заявки. Если есть правка, отредактируй предыдущий текст. "
    "Сохрани названия технологий, числа, отрицания и необязательность навыков. Копируй числа "
    "цифрами без изменений, не добавляй аббревиатур. Не добавляй "
    "новых технологий, требований, работодателей, условий, сроков, денег или контактов. "
    "Если сведений мало, оставь короткий текст. Пропускай неизвестные условия без фраз про заявку "
    "или уточнение деталей. Не повторяй заголовок. Не пиши пояснений, нумерации или Markdown. Для списка используй •."
)
_INTRO = re.compile(r"^(?:(?:нам|в команду)\s+)?(?:нуж(?:ен|на|ны)|требуется|ищем|ищу)\s+|"
                    r"^(?:составь|подготовь|создай|напиши|сделай)(?:те)?\s+"
                    r"(?:черновик\s+)?(?:ваканси[юи]|стажировк[уи])\s*(?:на\s+)?[—:-]?\s*", re.I)


def _brief(data):
    """Split a single conversational message without losing the original requirements."""
    message = data.message.strip()
    if not data.title and not data.description and message and not re.search(r"название\s*[:—-]", message, re.I):
        text = _INTRO.sub("", message)
        parts = re.split(r"[\n:;]|[.!?](?=\s)|\s+[—–]\s+|,\s*|"
                         r"\s+(?=(?:для|чтобы|будет|который|нужно|задачи|должен|писать|работать|делать|разрабатывать)\b)",
                         text, maxsplit=1, flags=re.I)
        if len(parts) == 2 and 3 <= len(parts[0]) <= 180 and len(parts[1].strip()) >= 8:
            title = parts[0].strip()
            return data.model_copy(update={"title": title[:1].upper()+title[1:],
                                           "description": parts[1].strip(), "message": ""})
    return data


# Reject common unsupported promises even when written in words. The draft
# remains editable and is never published by the generator.
_TERMS = (
    r"удален|дистанцион|из дома", r"гибк", r"гибрид", r"офис", r"неполн|частичн",
    r"полный день|полная занятость", r"зарплат|оклад|оплат|оплач|рубл|тысяч|₽|доллар",
    r"неоплач|без оплаты", r"наставни|ментор", r"стипенди|преми|бонус", r"дмс|страхов",
    r"по выходным|по будням|по вечерам|сменн", r"совмещ", r"релокаци|переезд",
    r"без опыта|опыт не (?:нуж|треб)", r"трудоустро|оформлен|тк рф", r"испытател",
    r"недел|месяц|ежеднев|почасов", r"дедлайн|срок заявок|до конца",
    r"компани[яию]\s+[«\"]?[а-яa-z]+|(?:ооо|пао|зао|ао)\b",
)


def _grounded(text, original):
    try:
        _validate(text)
    except HTTPException:
        return False
    result, source = map(hr_catalog.norm, (text, original))
    if any(re.search(term, result) and not re.search(term, source) for term in _TERMS):
        return False
    # New named technologies, invented company names, links or dates.
    literals = r"[a-z][a-z0-9+#]*"
    if set(re.findall(literals, result)) - set(re.findall(literals, source)):
        return False
    # Keep explicit amounts and dates. Normalise spaces in amounts such as 50 000.
    def numbers(value):
        return sorted(re.findall(r"\d+", re.sub(r"(?<=\d) +(?=\d{3}\b)", "", value)))
    if numbers(result) != numbers(source):
        return False
    if re.search(r"\b\w+\.(?:ru|com|net|org|io)\b|[\[\]{}]", result):
        return False
    for name in re.findall(r"(?<=[а-яёa-z0-9]) +[«\"]?([А-ЯЁ][а-яё]{2,})", text):
        if hr_catalog.norm(name) not in source:
            return False
    return True


def _validate_cloud_text(text):
    """Block common names, contacts and credentials before the explicit cloud path."""
    text = unicodedata.normalize("NFKC", text)
    if re.search(r"(?i:\b(?:контакт(?:ное лицо|ы)?|рекрутер|связаться|телефон|адрес|почта|e-?mail|фио|"
                 r"телеграм|telegram|whatsapp|вконтакте|skype|куратор)\s*[:=—-]\s*\S|"
                 r"\b[\w-]+\.(?:ru|рф|com|net|org|io|me|biz|dev|pro|app|su|by|kz|рус)\b|"
                 r"\b(?:пароль|secret|токен|token|password|api[_ -]?key)\b\s+\S{5,})|"
                 r"\b[А-ЯЁ][а-яё]{2,}[ \t]+[А-ЯЁ][а-яё]{2,}\b", text):
        raise HTTPException(422,"Уберите из текста имена людей, контакты, ссылки и ключи перед отправкой в GigaChat.")


async def _compose(coach, source, kind, tags, revision, *, cloud):
    title, body = source["title"], source["description"]
    facts = {"тип": kind, "название": title, "описание": body, "стиль": _STYLE[source["style"]]}
    if revision:
        facts["правка"] = revision
    try:
        if not (await run_in_threadpool(economy.policy))["cap"]:
            return None
        write = coach.compose_cloud if cloud else coach.compose
        result = await write("hr_draft", _COMPOSE, facts, {"title": 180, "description": 1000})
    except DB_ERRORS + (TimeoutError, ValueError, KeyError, TypeError, OSError, httpx.HTTPError):
        ai_audit.record(coach.engine, "hr_draft", "fallback")
        return None
    if result is None:
        return None
    if not isinstance(result, dict) or not all(isinstance(result.get(k), str) for k in ("title", "description")):
        ai_audit.record(coach.engine, "hr_draft", "unsafe")
        return None
    name = hr_catalog.compact(result["title"])
    description = result["description"].strip()
    original = "\n".join((title, body, revision))
    if (not 3 <= len(name) <= 180 or len(hr_catalog.compact(description)) < 8 or len(description) > 1000
            or not _grounded(name + "\n" + description, original)):
        ai_audit.record(coach.engine, "hr_draft", "unsafe")
        return None
    ai_audit.record(coach.engine, "hr_draft", "used")
    # Do not infer new mandatory filters from the model's paraphrase on the next turn.
    copy = {"title": name, "description": description, "skills": tags}
    return {"source": {**source, **copy}, "engine": coach.engine, "generated": True,
            "draft": copy, "reply": "Составил черновик по вашему описанию. Проверьте условия и навыки перед публикацией."}


async def draft(data: Draft, coach):
    content = "\n".join((data.title, data.description, data.message))
    _validate(content)
    cloud = bool(coach and coach.engine == "gigachat" and data.compose_cloud and hasattr(coach, "compose_cloud"))
    if cloud:
        _validate_cloud_text(content)
    can_write = cloud or bool(data.compose_local and getattr(coach, "local", "") and hasattr(coach, "compose"))
    revision = ""
    try:
        source, changed = _edit(_brief(data) if can_write or data.compose_cloud else data)
    except HTTPException as error:
        if not (can_write and error.detail == _HELP and data.title and data.description):
            raise
        revision = data.message.strip()
        source, changed = _edit(data.model_copy(update={"message": ""}))
    title, body, style = source["title"], source["description"], source["style"]
    if len(title) < 3 or len(hr_catalog.compact(body)) < 8:
        ask = ("Как называется позиция? Укажите от 3 до 180 знаков." if len(title) < 3
               else "Какие задачи предстоит решать? Напишите хотя бы одну. Условия и требования добавьте, если они уже известны.")
        return {"source": source, "draft": None, "reply": ask, "engine": "local", "generated": False}

    tags = _tags(title, body) if source["skills"] is None else source["skills"]
    kind = "Стажировка" if data.kind == "internship" else "Вакансия"
    if can_write:
        composed = await _compose(coach, source, kind, tags, revision, cloud=cloud)
        if composed:
            return composed
        if revision:
            raise HTTPException(422, "Не удалось безопасно внести правку. " + _HELP)
        # A failed composition must not trigger a second, misleading model call.
        coach = None
        changed = changed or "Модель не выдала проверяемый ответ. Собрал вариант по правилам."
    # Older clients omit the field and still use the fixed vocabulary. An explicit
    # refusal suppresses all requests to the cloud, including those choices.
    if coach and coach.engine=="gigachat" and "compose_cloud" in data.model_fields_set:
        coach = None
    options = [
        [kind + " «{title}».", "Открыта позиция «{title}».", "Приглашаем на позицию «{title}»."],
        ["В отклике расскажите, как вы решали похожую задачу.",
         "В отклике можно привести пример из учёбы или практики.",
         "В отклике расскажите, что вас заинтересовало в этой работе."],
    ]
    if style == "friendly":
        options[0] = ["Присоединяйтесь к нам на позицию «{title}»!", "Хотите попробовать себя на позиции «{title}»?",
                      "Будем рады вашему отклику на позицию «{title}»!"]
    if tags:
        options[1][0] = f"Если вы уже применяли навык «{tags[0]}», расскажите в отклике, какую задачу решили."
    if style == "brief":
        options = [["", kind + " «{title}». ", "Позиция «{title}». "]]
    engine, selected = await choose(coach, "hr_draft",
        "Помоги работодателю составить объявление для студентов. Выбери подходящие формулировки в указанном стиле.",
        options, {"тип": kind, "навыки": tags, "стиль": _STYLE[style]})
    clean = hr_catalog.compact(body)
    if style == "list":
        parts = re.split(r"(?:[\n;•]+|(?<=[.!?])\s+)", body)
        clean = "\n".join("• " + _sentence(hr_catalog.compact(p)) for p in parts if p.strip())
    if style == "brief":
        description = selected[0].format(title=title) + _sentence(clean)
    else:
        description = "\n\n".join((selected[0].format(title=title), _sentence(clean), selected[1]))
    if len(description) > 1000:
        # Never cut a qualification, condition or negation to fit the form.
        description, engine = body, "local"
        changed = "Описание близко к лимиту. Сохранил исходный текст полностью."
    return {"source": source, "engine": engine, "generated": False,
            "draft": {"title": title, "description": description, "skills": tags},
            "reply": changed or "Подготовил черновик. Проверьте текст и навыки для отбора."}
