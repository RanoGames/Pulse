"""Follow-up dialogue. All actions refer to a verified plan, no LLM output becomes a URL."""
import math
import re
import hashlib
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import Field, StrictBool, StrictInt
from starlette.concurrency import run_in_threadpool

import ai_audit
import career_filter
import events
import economy
import insight
import message_retry
import opportunities
import remediation
import trajectory
import calibration
from catalogue import BY_ID
from coach import priority
from gigachat import failure
from hallucination_guard import UNVERIFIED_SUFFIX
from interview import Answer, Interview, PRIVACY, Strict, normalize, rank, HEALTH, input_error
from routes import DIRECTION_LIMIT, Export, resolve, signed, build_snapshot, upcoming

router = APIRouter(prefix="/api/v1", tags=["mentor"])
FORMATS = {"people":"Польза для людей", "solo":"Самостоятельная работа", "mentor":"Обратная связь наставника",
           "practice":"Практика и портфолио", "time":"Совмещение с учёбой"}
FACULTY = {
    "data":"Анализ данных и прикладная математика", "people":"Управление и коммуникации",
    "service":"Сервис и работа с клиентами", "finance":"Экономика и финансы", "law":"Юриспруденция",
    "design":"Дизайн и визуальные коммуникации", "content":"Медиа и маркетинг",
    "security":"Информационная безопасность", "robot":"Робототехника и автоматизация",
    "dev":"Программная инженерия", "qa":"Тестирование программ", "systems":"Системный анализ",
}


def portrait(req, *, inferred=None):
    # A small set of explicit, correctable signals. Do not copy answers into a portable plan.
    known = {a.id: normalize(a.text) for a in req.answers}
    signals = []
    for key, pattern, title in [
        ("behavior", "объясн|отчет|пример|график|помог", "Объяснять идеи другим"),
        ("interest", "исслед|опрос|спрос|интервью", "Изучать запросы людей"),
        ("interest", "цифр|график|таблиц|данн", "Искать связи в данных"),
        ("interest", "рисов|дизайн|эскиз|прототип", "Создавать визуальные решения"),
        ("experience", "команд", "Опыт совместного проекта"),
    ]:
        if re.search(pattern, known.get(key,"")) and not re.search(r"\bне\b|нет опыта",known.get(key,"")):
            signals.append(title)
    if "values" in known and priority(req)!="practice":
        signals.append(FORMATS[priority(req)])
    grade = re.fullmatch(r"(?:[5-9]|10|11) класс",req.education.year)
    return {**calibration.make_profile(req,inferred=inferred),"signals": signals, "grade": grade.group() if grade else None,
            "tests":{k:int(v) if v.is_integer() else v for k,v in req.tests.model_dump(exclude_none=True).items()} if req.tests else {}}


class Turn(Strict):
    role: Literal["assistant","user"]
    text: str = Field(max_length=1800)


class Ask(Export):
    message: str = Field(min_length=1,max_length=700)
    history: list[Turn] = Field(default_factory=list,max_length=12)
    share_question: StrictBool = False
    client_message_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    context_type: Literal["material","event","offer"] | None = None
    context_id: str | None = Field(default=None, min_length=1, max_length=128)
    # Omitted by the original single-conversation client. [] is an explicit opt-out.
    context_tracks: list[str] | None = Field(default=None, max_length=DIRECTION_LIMIT)
    context_done: dict[str, list[str]] = Field(default_factory=dict, max_length=DIRECTION_LIMIT)


class Interpret(Export):
    position: StrictInt = Field(ge=0,le=2)
    message: str = Field(max_length=700)


_LABELS = (
    r"1|один|перв(?:ый|ая|ое|ую)|а|a",
    r"2|два|втор(?:ой|ая|ое|ую)|б|b",
    r"3|три|трет(?:ий|ья|ье|ью)|в|c",
)


def _scene_choice(message, options):
    """Compare only displayed strings, without access to scores or feedback."""
    def plain(text):
        return " ".join(re.findall(r"[а-яa-z0-9]+",normalize(text)))
    phrase=plain(message)
    for i,label in enumerate(_LABELS[:len(options)]):
        if re.fullmatch(r"(?:(?:я|бы|выберу|выбираю|выбрала?|мой|ответ|вариант|под|номером|номер) )*"
                        rf"(?:{label})(?: й)?(?: вариант| ответ)?",phrase):
            return i,"В ответе есть номер или буква варианта."
    for i,option in enumerate(options):
        if phrase==plain(option):
            return i,"Фраза совпала с текстом варианта."
    if re.search(r"\b(?:не|или|либо|кроме)\b",phrase):
        return None,"Уточни один вариант, например «второй»."
    def terms(text):
        return {word[:5] for word in trajectory._keywords(text) if len(word)>=4}
    query=terms(phrase)
    scores=sorted(((len(query & terms(text)),i) for i,text in enumerate(options)),reverse=True)
    best,index=scores[0]
    # A single shared word or a tie cannot discriminate between answers.
    if best>scores[1][0] and (best>=2 or (len(query)==1 and len(next(iter(query)))>=5)):
        return index,"По ключевым словам этот вариант ближе всего. Проверь выбор."
    return None,"Не удалось выбрать один ответ. Назови его номер или нажми на вариант."


@router.post("/plan/interpret")
def interpret(data:Interpret, request:Request):
    _,track,_=resolve(request,data)
    if data.position>=len(track["scene"]):
        raise HTTPException(422,"Проверь номер ситуации.")
    message=data.message.strip()
    if PRIVACY.search(message) or HEALTH.search(message):
        return {"choice":None,"reason":"Назови один вариант без личных сведений или выбери его на экране."}
    # A, Б and В are valid scene labels, even though A and В alone are
    # unfinished phrases in an ordinary interview.
    if issue:=input_error(message,"trial"):
        if not re.fullmatch(r"(?:(?:я|бы|выберу|выбираю|выбрала?|мой|ответ|вариант|под|номером|номер)\s+)*[абвabc][.!?]?",normalize(message)):
            return {"choice":None,"reason":issue}
    options=[c["text"] for c in track["scene"][data.position]["choices"]]
    choice,reason=_scene_choice(message,options)
    return {"choice":choice,"reason":reason}


def reply(t, text, items=(), proposal=None, *, engine="local",fallback=False,full=False):
    if not full and len(text)>520:
        text=text[:518].rsplit(" ",1)[0].rstrip(".,—")+"…"
    return {"track_id":t["id"], "answer":text, "items":list(items)[:3], "proposal":proposal,
            "engine":engine,"fallback":fallback,
            **({"fallback_reason":failure.get() or "unavailable"} if fallback else {})}


def change(snapshot, track, label):
    snapshot["version"]=snapshot.get("version",1)+1
    return {"label":label,"track_id":track["id"],"plan":signed(snapshot)}


def pace(t, done, hours, *, restart=True):
    """Time boxes for practice, never presented as a course's actual length."""
    t["hours"]=hours
    if restart or not t.get("practiceStart"):
        t["practiceStart"]=events.today().isoformat()
    start=date.fromisoformat(t["practiceStart"])
    for idx, step in enumerate(s for s in t["steps"] if s["id"] not in done):
        step["week"]=1+idx//hours
        step["due"]=(start+timedelta(days=7*step["week"]-1)).isoformat()
    for step in t["steps"]:
        if step["id"] in done:
            step.pop("week",None)
            step.pop("due",None)
    t["advice"]=f"До {hours} ч в неделю. На практику по каждому шагу отведём один час. Длительность материалов в каталоге не указана."
    if note:=remediation.summary(t):
        t["advice"]+=" "+note


_STEP_ROOTS = ("перв", "втор", "трет", "четверт", "пят", "шест", "седьм", "восьм", "девят", "десят")
_STEP_NUMBER = re.compile(
    r"\b(?:(" + "|".join(_STEP_ROOTS) + r")(?:ый|ой|ий|ого|ьего|ому|ьему|ом|ьем|ым|ьим)"
    r"|(\d{1,2})(?:-?(?:й|ый|ой|ий|го|му|м))?)\s+шаг(?:а|у|е|ом)?\b"
    r"|\bшаг(?:а|у|е|ом)?\s*№?\s*(\d{1,2})\b"
)


def target(message, tracks, default):
    if "шаг" in message and not re.search("рол|вариант|трек",message):
        return default
    for idx,rule in enumerate([r"\bперв\w* (?:рол|вариант|професси|направлен|трек)|\b1[уюяй]\b|(?:роль|вариант|трек) 1\b",
                               r"\bвтор\w* (?:рол|вариант|професси|направлен|трек)|\b2[уюяй]\b|(?:роль|вариант|трек) 2\b"]):
        if idx<len(tracks) and re.search(rule,message):
            return tracks[idx]
    for idx, root in enumerate(("трет", "четверт", "пят", "шест"), 2):
        if idx < len(tracks) and re.search(
            rf"\b{root}\w* (?:рол|вариант|професси|направлен|трек)|\b(?:роль|вариант|трек|направление) {idx+1}\b", message
        ):
            return tracks[idx]
    for track in tracks:
        if normalize(track["title"]) in message:
            return track
    return default


def references(t):
    return [s["name"] for s in t["skills"] if s["status"] in ("Есть пример","Решено на практике")]


def explain(t, portrait):
    support=references(t)
    check=[s["name"] for s in t["skills"] if s["name"] not in support]
    reasons=[]
    if support:
        reasons.append("В качестве опоры есть примеры по навыкам «"+"», «".join(support)+"».")
    if signals:=portrait.get("signals"):
        reasons.append("Твои ориентиры — "+", ".join(signals[:2]).lower()+".")
    if check:
        reasons.append("Ещё стоит проверить «"+check[0]+"».")
    return " ".join([t["title"]+".",t["why"],*reasons])


def role_overview(t, remaining):
    """Stay on the selected map, including its school-specific introduction."""
    skills=", ".join(s["name"] for s in t["skills"])
    role=BY_ID[int(t["id"])]
    intro=f"{t['title']}. Здесь важно {role.work}. Навыки для практики — {skills}."
    items=remaining or t.get("continuation") or t["steps"]
    if not items:
        intro+=" Материалов пока нет. Попробуй примерку роли."
    elif t.get("school_area"):
        intro+=" Проверь себя на школьном проекте."
    return reply(t,intro,items[:2])


_ROLE_CONTEXT=re.compile(r"\b(?:професси\w*|специальност\w*|направлени\w*|рол[ьиеяю]|трек\w*|"
                         r"мо(?:я|й|ю|ей|ем|его)|эт(?:ой|ом|у|ого|от|а|о)|выбранн\w*|(?:перв|втор)(?:ой|ому|ом|ую))\b")


def material_search(text, t, kind=None):
    clean=re.sub(r"\b(?:найди|покажи|хочу|подбери|только|про|мне|еще|курс\w*|материал\w*|стать\w*|видео|аудио|по|для|пожалуйста|нужен|есть|ли)\b"," ",_ROLE_CONTEXT.sub(" ",text))
    keywords=re.findall(r"[\w+#]{2,}",clean)
    query=" ".join(keywords)
    if not trajectory._keywords(query) and _ROLE_CONTEXT.search(text):
        return [s for s in (*t["steps"],*t.get("continuation",[])) if not kind or s["kind"]==kind][:3]
    published=opportunities.search_materials(query,track=t,kind=kind)
    results=trajectory.search_catalog(query,kind=kind,limit=3) if keywords else [
        s for s in t["steps"] if not kind or s["kind"]==kind]
    return (published+results)[:3]


# These are public, finite labels. Neither the user's wording nor a client-supplied
# assistant turn is trusted as context for a provider.
_QUESTIONS={
    "apply":("Как получить приглашение на собеседование?",r"попасть на (?:собесед|интервью)|приглас|позвал|позовут|получить оффер|привлечь вниман|добиться интервью|позвать"),
    "cover":("Что написать в отклике на вакансию?",r"сопроводител|в отклике|написать (?:в |для )?(?:hr|рекрутер|работодател)|откликнут|письмо|сообщение рекрутер"),
    "resume":("Как оформить резюме для этой роли?",r"резюме|\bcv\b"),
    "portfolio":("Какие работы показать в портфолио?",r"портфолио|какой (?:проект|кейс)|показать (?:работ|проект)|оформить кейс"),
    "interview":("Как подготовиться к собеседованию на эту роль?",r"собеседован|интервью|самопрезентац|спросят|рассказать о себе"),
    "silence":("Что делать, если мне отказали или не ответили?",r"не ответ|не отвечают|отказ(?:ал|ы|ов)|игнорируют|не берут"),
    "tools":("С какими инструментами стоит начать работу?",r"инструмент|какие программы|какой софт|что установить|какой стек"),
    "review":("Как проверить качество своей работы?",r"проверить (?:качество|себя|работу|результат)|оценить (?:проект|работу|себя)|как (?:понять|узнать),? что (?:я )?готов"),
    "start":("Как найти первую работу или стажировку?",r"трудоустро|устроиться|искать работу|найти (?:первую )?(?:работу|стажиров)|первую работу|начать карьер|стартовать|поиск работы|попасть (?:на стажиров|в компани|в команд)|получить (?:стажиров|работу)|(?:как|чтобы) (?:мне )?стать\b"),
    "remote":("Как найти удалённую работу и показать готовность к ней?",r"удален[нк]|дистанционн|из дома|гибридн|совмещать с учебой"),
    "novice":("Как получить первый опыт?",r"опыта нет|без опыта|нет (?:никакого )?опыта|опыт[а]? работы|нет работ|нович|с нуля|никогда не|ничего не умею"),
    "worry":("Как справиться с сомнением в своих силах?",r"боюсь|страшно|страх|сомнева|не уверен|волнуюсь|не получится"),
    "support":("Где получить обратную связь?",r"наставник|обратн\w* связ|кто (?:помож|провер)|фидбек|ментор"),
    "salary":("Как узнать зарплату по профессии?",r"зарплат|сколько платят|зарабат|доход|оклад|деньг"),
    "future":("Как развиваться в профессии дальше?",r"перспектив|\bрост\b|выраст|развиваться|карьерн\w* пут|заменит ли|востребован"),
    "role":("Что важно в этой профессии?",r"важн|професси|задач|обязанност|требован|навык|понадоб|чем занима"),
    "example":("Покажи практический пример по этой роли.",r"\bпример\b|например|как именно|подробнее|поясни|поподробнее|как это|покажи как"),
    "practice":("Как отработать этот навык на практике?",r"практик|тренир|освоить|научиться|попробовать|что изучать|улучшить"),
    "clarify":("Предложи конкретную пробу роли и уточни, какую часть разобрать.",r"(?!)"),
}
_FOLLOWUP=re.compile(r"^(?:а |ну |и )?(?:да|давай|дальше|еще|продолжи|подробнее|как именно|какие именно|например|пример|скажи как|что потом|почему|и что|если|как это|покажи|какую|что написать|с чего начать)\b")


def _topic(text):
    if re.search(r"собеседован|интервью",text) and re.search(r"приглас|позвал|позовут|добиться|получить приглаш|попасть",text):
        return "apply"
    if re.search(r"\b(?:не ответ|не берут|не позвали|получил[аи]? отказ)",text):
        return "silence"
    return next((key for key,(_,pattern) in _QUESTIONS.items() if re.search(pattern,text)),None)


def _dialogue(text,history):
    # Keep only adjacent user turns from the same topic. A catalogue command
    # or explicit change of goal should end the previous conversation.
    recent=[]
    for turn in reversed(history):
        if turn.role!="user":
            continue
        prior=normalize(turn.text)
        if (PRIVACY.search(prior) or HEALTH.search(prior) or input_error(prior) or
                re.search(r"сменить|перейти|часа? в неделю|пауза|только стажировки|найди материал",prior)):
            break
        if topic:=_topic(prior):
            recent.append(topic)
        if len(recent)>=3:
            break
    recent.reverse()
    topic=_topic(text)
    carry=next((x for x in reversed(recent) if x not in ("example","novice","worry")),None)
    if topic=="cover" and re.search("напиш|написа|состав|пример|шаблон",text):
        return "cover",recent,"example"
    if topic in ("apply","start","resume","portfolio","interview") and re.search(
            r"\b(?:пример|шаблон|задай вопрос|отрепетир\w*|потренир\w*)\b",text):
        return topic,recent,"example"
    if carry and (topic in ("example","novice","worry") or not topic and _FOLLOWUP.search(text)):
        return carry,recent,topic or "example"
    return topic,recent,None


def _skill_question(t,text,history):
    """Resolve the current skill against the signed track, never arbitrary user text."""
    def match(value):
        # "Объясни медиану" is a request to explain, not evidence that the
        # student wants to work on their presentation skills.
        value=re.sub(r"\b(?:объясни(?:те)?|поясни(?:те)?|расскажи(?:те)?|покажи(?:те)?)\b"," ",value)
        for skill in t["skills"]:
            key=trajectory._SKILL_IDS.get(skill["name"])
            if key and (normalize(skill["name"]) in value or trajectory._mentions(value,trajectory.PRACTICE[key])):
                return skill["name"]
    named=match(text)
    if named:
        return named
    if re.search(r"^(?:а |ну )?(?:как (?:это|именно|научиться)|зачем|почему|подробнее|приведи пример|давай|например|покажи пример|да\b)",text):
        previous=next((turn.text for turn in reversed(history) if turn.role=="user"),"")
        if previous and not (PRIVACY.search(previous) or HEALTH.search(previous)):
            return match(normalize(previous))
    return None


def _skill_example(t,skill):
    job=next((s for s in t["steps"] if s["skill"]==skill),None)
    task=job["description"] if job else trajectory.PRACTICE[trajectory._SKILL_IDS[skill]]["assignment"]
    concept={
        "Прототипирование":"Прототип показывает, что произойдёт при действии пользователя. В Figma можно связать несколько экранов и проверить переходы.",
        "Композиция":"Композиция управляет порядком чтения. Размер, контраст и отступы помогают выделить главное сообщение.",
        "Обратная связь":"Уточни, где человек остановился и чего ожидал. Это помогает отличить личный вкус от проблемы в работе.",
        "SQL":"SQL — язык запросов к таблицам. С его помощью можно, например, посчитать число регистраций по дням.",
        "Excel":"В Excel можно собрать сводную таблицу и проверить, как меняется показатель по группам.",
        "Визуализация данных":"График помогает заметить тренд или выброс. Для сравнения во времени подойдёт линия с подписями осей.",
        "Python":"Python позволяет автоматизировать повторяющиеся действия. Для старта можно обработать небольшой файл с учебными данными.",
        "Git":"Git хранит историю изменений. По ней можно объяснить, что поменялось и зачем.",
    }.get(skill,f"В роли «{t['title']}» навык «{skill}» помогает {BY_ID[int(t['id'])].work}.")
    return concept+" "+task,([job] if job else [])


def _advice(t,topic,follow,remaining):
    """Local answers rely on the same task and verified links as the map."""
    role=BY_ID[int(t["id"])]
    example=t["next"]
    skill=(remaining or t["steps"] or [{}])[0].get("skill",t["skills"][0]["name"])
    first=f"Для роли «{role.title}»"
    # The partner catalogue distinguishes candidate-facing and recruiter-facing advice.
    cards={"apply":(579,530),"interview":(579,),"resume":(530,),"cover":(530,),
           "novice":(530,),"start":(530,579),"support":(531,190),"silence":(530,)}
    resources=[r for row in cards.get(topic,()) if (r:=trajectory.catalog_item(f"dev-{row}"))]
    if follow=="novice":
        answer=f"Подойдёт учебная работа. {example} В резюме укажи, что это учебный проект, и приложи результат. На встрече объясни, что получилось и что осталось проверить."
    elif follow=="worry":
        answer=f"Начни с репетиции с другом. Пусть он спросит, как ты проверяешь навык «{skill}». Покажи один пример, объясни выбор и назови трудность. Хочешь пробный вопрос?"
    elif follow and topic=="silence":
        answer=f"«Здравствуйте! Пишу по поводу отклика на позицию „{role.title}“. Подскажите, пожалуйста, есть ли решение по моей кандидатуре? Если отбор уже завершён, буду рад получить рекомендацию по моей работе»."
    elif follow and topic in ("apply","start","cover"):
        answer=(f"Шаблон отклика на позицию «{role.title}»\n«Здравствуйте! Меня заинтересовала задача — {role.work}. "
                "В учебном проекте я [свой вклад]. Вот [ссылка на работу]. Можно обсудить мой подход на короткой встрече?» Замени скобки реальными фактами.")
    elif follow and topic=="portfolio":
        answer=f"Пример структуры кейса для роли «{role.title}»\nСначала покажи задачу. {example} Добавь исходную версию, замечание от зрителя и правку. Заверши одним выводом о результате."
    elif follow and topic=="resume":
        answer=f"Пример строки для резюме\n«Учебный проект по теме „{skill}“. Задача — [что требовалось]. Моя часть — [действие]. Результат — [что можно показать или проверить]». Убери всё, чего ещё не делал."
    elif follow and topic=="interview":
        answer=(f"Вопрос для репетиции по теме «{skill}»\n«Какую задачу ты решал и как проверил результат?» "
                f"Если примера ещё нет, вот упражнение. {example} Расскажи, что изменилось после проверки.")
    elif topic=="tools":
        tools={"18":"Бумага для эскиза и Figma для макета. Сравни два варианта шрифта и отступов.",
               "16":"Начни с Figma. Свяжи два экрана в прототип и дай знакомому выполнить задачу без подсказки.",
               "3":"Начни с таблицы и SQL для подсчётов. Для графика подойдёт Excel или Python.",
               "14":"Начни с Python, редактора кода и Git для истории правок."}
        answer=f"{role.title}. "+tools.get(t["id"],f"Ориентируйся на задачу «{skill}». Начни с доступного инструмента для учебного примера.")+" "+example
        resources=remaining[:1]
    elif topic=="review":
        answer=f"Проверим работу по теме «{skill}». {example} Запиши критерий успеха до начала проверки. Попроси другого человека повторить действие без подсказок и сравни результат с критерием."
    else:
        answers={
            "apply":f"{first} подготовь пример под конкретную вакансию. {example} Добавь ссылку в резюме и попроси о встрече. Нужен пример отклика?",
            "cover":f"Начни с позиции «{role.title}». Укажи, какая задача тебе интересна, что ты уже пробовал и где посмотреть результат. Заверши вопросом о встрече. Показать шаблон письма?",
            "resume":f"В заголовке укажи «{role.title}». Затем опиши один проект по схеме «задача → мой вклад → результат». Покажи, как применялся навык «{skill}». Если опыта пока нет, добавь учебный проект. {example}",
            "portfolio":f"{first} покажи путь от задачи до решения. {example} Положи рядом исходный вариант, правку после отзыва и итог. Подпиши, какая часть работы была твоей.",
            "interview":f"{first} подготовь короткий рассказ о проекте. {example} Объясни цель, свой выбор и способ проверки результата. В конце спроси, что ждут от новичка в первый месяц. Дать пробный вопрос?",
            "silence":"Проверь, что ссылка на работу открывается без запроса доступа. Если срок ответа прошёл, один раз уточни статус. При отказе попроси назвать один навык для доработки. Хочешь пример сообщения?",
            "start":f"Поищи стажировки и начальные позиции по запросу «{role.title}». Выдели в описаниях повторяющиеся задачи. Подготовь учебный пример. {example} Покажи его вместе с резюме и коротким откликом.",
            "remote":f"Ищи позиции «{role.title}» с подходящим форматом и уточняй график встреч у команды. Покажи, что можешь объяснить решение письменно. {example} Приложи короткую записку о том, что изменилось после проверки.",
            "novice":f"Для начала подойдёт учебный проект по теме «{skill}». {example} Попроси знакомого проверить результат. Сохрани правку и коротко объясни, что изменилось.",
            "worry":f"Проверим одну небольшую задачу без оценки. {example} Цель — заметить, что получается и где нужна помощь. Что вызывает больше сомнений, навык «{skill}» или разговор с работодателем?",
            "support":f"Попроси наставника или одногруппника проверить конкретный результат. {example} Спроси, что было понятно сразу и где возник вопрос. Поправь один момент и повтори проверку.",
            "salary":f"В карте нет проверенных данных о зарплате. Для позиции «{role.title}» сравни предложения с одинаковым уровнем опыта, городом и графиком. Уточни у рекрутера, что входит в фиксированную часть.",
            "future":f"{first} начни с самостоятельной задачи. {example} Затем усложни условия и объясни решение другому человеку. Сравни свой пример с требованиями следующего уровня.",
        }
        answer=answers.get(topic)
        if not answer:
            task=remaining[0]["description"] if remaining else example
            answer=(f"{first} предлагаю проверить навык «{skill}». {task} "
                    "Хочешь разобрать задание на примере или подготовиться к отклику?")
            if topic!="clarify":
                resources=remaining[:1]
    return answer,resources


_SIMPLE_STEPS = {
    "SQL":"Возьми таблицу из пяти покупок. С помощью SQL выбери покупки дороже 100 рублей. Сверь список вручную.",
    "Excel":"Впиши в Excel пять покупок. Сложи цены формулой. Проверь сумму на калькуляторе.",
    "Python":"Составь список из пяти чисел. Напиши на Python, как найти самое большое. Проверь, что ответ верный.",
    "Git":"Измени одну строчку в файле. Сохрани версию через Git и посмотри, чем она отличается от предыдущей.",
    "Визуализация данных":"Выпиши расходы за пять дней. Нарисуй график. Покажи, в какой день траты были больше всего.",
    "Презентация результатов":"Покажи один график. Скажи, что изменилось и что предлагаешь сделать дальше.",
    "Прототипирование":"Нарисуй экран на листе. Дай другу найти кнопку и спроси, что было непонятно.",
}


def _plain(t, topic, answer, step, follow, *, child=False):
    if not (child or economy.simple_language()) or follow:
        return answer
    if step and answer==step.get("description"):
        skill=step["skill"]
        return _SIMPLE_STEPS.get(skill,answer.split(". ",1)[0].rstrip(".")+".")
    return {
        "interview":"Выбери один учебный проект. Расскажи, что сделал сам и как проверил результат. Дать пробный вопрос?",
        "resume":"Напиши название роли «"+t["title"]+"». Добавь один проект. Что ты сделал и что получилось?",
        "portfolio":"Покажи работу до и после твоей правки. Подпиши, что изменил и зачем.",
        "apply":"Выбери одну вакансию. Найди требование, которое можешь показать на примере. Приложи этот пример к отклику.",
        "novice":"Начни с учебной задачи. Сохрани результат. Его можно показать работодателю.",
    }.get(topic,answer)


async def _discuss(coach,t,topic,recent,follow,remaining,*,private=False,local=None,skill=None,
                   step=None,comparison=None,direct_question=None):
    answer,items=local or _advice(t,topic,follow,remaining)
    answer=_plain(t,topic,answer,step,follow,child=private)
    role=BY_ID[int(t["id"])]
    if private or topic=="salary" or role.group=="security" or (comparison and comparison.group=="security"):
        return reply(t,answer,items)
    if comparison:
        question=(f"Сравни задачи. Начни с «{role.title} —», затем «{comparison.title} —». "
                  "Не склоняй названия. Предложи способ выбрать между ними.")
    elif step:
        question=("Как выполнить выбранный шаг карты? Объясни словами, какие данные взять, что сделать "
                  "и как проверить результат. Дай короткий пример вывода без кода и чисел.")
    else:
        question=_QUESTIONS[topic][0]
        if topic=="apply" and not follow:
            question+=(" Предложи действие и конкретную фразу для первого отклика рекрутеру. "
                       "Рассмотри пример студента без подтверждённого опыта. Предложи показать учебный пример. "
                       "Не приписывай ему достижения.")
    if follow:
        question+=" Уточнение. "+_QUESTIONS[follow][0]
    if skill:
        question=f"Объясни навык «{skill}» на примере работы. "+question
    # Only the current, explicitly authorised question can include user wording.
    # Never send evidence, test results, history or the full plan to the model.
    context={"роль":role.title,"обязанности":role.work,"задача":step["description"] if step else role.step,
             "вопрос":question,"предыдущие темы":[_QUESTIONS[k][0] for k in recent],
             "навыки":[s["name"] for s in t["skills"]],
             "ближайшая практика":[step["skill"]] if step else [s["skill"] for s in remaining[:1]],
             "материалы":[card["title"] for item in items if (card:=trajectory.catalog_item(item["id"]))]}
    if comparison:
        context["вторая роль"]={"роль":comparison.title,"обязанности":comparison.work,"задача":comparison.step}
    if direct_question:
        context["текст вопроса"]=direct_question
        context["вопрос"]=question+" Учти текущий вопрос студента."
    if step or topic=="apply":
        context["формат ответа"]=("Только два коротких предложения на русском языке. "
                                  "Без программного кода, ссылок, чисел, процентов и списков.")
    generated=await coach.discuss(context)
    if generated:
        if role.title.casefold() not in generated.casefold():
            generated=role.title+". "+generated
        return reply(t,generated,items,engine=coach.engine,full=UNVERIFIED_SUFFIX in generated)
    return reply(t,answer,items,fallback=coach.engine!="local")


_HELLO = re.compile(r"(?:привет(?:ик|ствую)?|здравствуй(?:те)?|здорово|хай|hello|hi|добр(?:ый (?:день|вечер)|ое утро))"
                    r"(?:[\s,!]+(?:бот|наставник|гигачат|gigachat|как дела))?[\s!.,?👋]*")
_SOCIAL = (
    (r"(?:а )?(?:кто ты|ты кто|что (?:ты )?умеешь|чем (?:ты )?можешь помочь|как ты работаешь)",
     "Я карьерный наставник. Могу объяснить навык, разобрать задание или помочь подготовиться к собеседованию."),
    (r"как (?:у тебя )?дела|как ты", "Спасибо, я на связи! Чем могу помочь?"),
    (r"(?:большое )?спасибо(?: большое)?|благодарю", "Пожалуйста! Если появятся вопросы по карте, я рядом."),
)
_CATALOG = re.compile(r"\b(?:материал|подбери|найди|поищи|видео|стать[ияюе]|аудио|курс\b|курсы|курса|стажир|ваканс|меропр|событи|календар|хакатон)")
_SECRET = re.compile(r"меня зовут|мо[её] имя|фамили[яю]|паспорт|снилс|\bинн\b|мой (?:адрес|телефон)|"
                     r"токен|парол[ья]|секретн\w* ключ|api[ _-]?key|bearer\s+|https?://|www\.|@|"
                     r"\b[\da-zA-Z_\-]{28,}\b|(?:\d[\s.()\-]*){7,}",re.I)
_PYTHON = re.compile(r"\b(?:python3?|питон\w*|пайтон\w*)\b")
_TECH_TOPICS = (
    (r"\b(?:left|inner|right|full|cross)?\s*join\b|джойн", "INNER JOIN и LEFT JOIN в SQL"),
    (r"\bgroup by\b|группировк", "GROUP BY в SQL"),
    (r"\bsql\b", "SQL"),(r"\bvba\b", "VBA"),(_PYTHON.pattern, "Python"),
    (r"\bexcel\b|эксель", "Excel"),(r"\bgit\b", "Git"),(r"\bfigma\b|фигм", "Figma"),
    (r"\bмедиан", "медиана"),(r"\bдедлайн", "дедлайн"),(r"\bjava\b", "Java"),
    (r"\bкалькулятор", "калькулятор"),
)


def _filtered(track, answer):
    ai_audit.record("local","filter","rejected")
    return {**reply(track,answer),"status":"filtered"}


def _needs_question(track):
    return {**reply(track,"Для точного ответа включи передачу вопроса в GigaChat. История переписки останется здесь."),
            "status":"needs_question"}


def _last_subject(history):
    """Resolve short follow-ups using only known labels from the preceding question."""
    for turn in reversed(history):
        if turn.role!="user":
            continue
        prior=normalize(turn.text)
        if (PRIVACY.search(prior) or HEALTH.search(prior) or _SECRET.search(prior)
                or input_error(prior) or _CATALOG.search(prior)):
            break
        subject=[name for pattern,name in _TECH_TOPICS if re.search(pattern,prior)]
        if subject:
            return subject[:2]
        if not _FOLLOWUP.search(prior):
            break
    return []


async def _chat(coach,t,intent,private,question=None,recent=(),*,with_role=True):
    mode,task,local,extra=intent
    role=BY_ID[int(t["id"])] if with_role else None
    if private or (role and role.group=="security") or coach.engine=="local":
        return reply(t,local)
    context={"режим":mode,"вопрос":task,**extra}
    if mode=="direct":
        if extra.get("предыдущая тема"):
            context["вопрос"]="Разбери уточнение по теме «"+" и ".join(extra["предыдущая тема"])+"». Назови её в ответе."
        elif question:
            # A role's stock assignment used to displace even definitions and
            # short technical questions. Only include facts relevant to this turn.
            context.pop("вопрос")
            value=normalize(question)
            if re.search(r"\bмедиан",value):
                context["определение"]="В отсортированном ряду возьми центральный элемент или среднее двух центральных. Равные медиане числа не меньше и не больше неё. Учитывай повторы."
            if role and re.search(r"\b(?:мо[яеий]\b|роль|професси|направлени|работ[уыае]\b|навык|проект|ваканс|стажир|"
                         r"карьер|портфолио|резюме|собеседован|отклик|рекрутер|наставник)",value):
                context["роль"]=role.title
            if recent and (_FOLLOWUP.search(value) or _topic(value) in {"novice","worry","example"}):
                context["предыдущие темы"]=[_QUESTIONS[k][0] for k in recent[-2:]]
    if question and coach.engine=="gigachat":
        context["текст вопроса"]=question
    generated=await coach.discuss(context)
    if generated:
        return reply(t,generated,engine=coach.engine,full=True)
    return reply(t,local,fallback=True)


def _empty_search(track, category, history):
    """Ask at most twice, then leave the user an actionable path outside empty search."""
    prompts={
        "стажировки":("В каком городе искать стажировку?","Для стажировки укажи одно направление или навык."),
        "вакансии":("В каком городе искать вакансию?","Для вакансии укажи одно направление или навык."),
        "материалы":("Какую тему поискать в материалах?","Какой формат нужен — видео, статья или аудио?"),
    }
    questions=prompts[category]
    attempt=0
    for msg in reversed(history):
        if msg.role!="assistant":
            continue
        if not any(msg.text.endswith(q) for q in questions):
            break
        attempt+=1
    if attempt>=2:
        return {**reply(track,"В каталоге пока нет совпадений. Можно создать подписку в меню «Ещё»." if category!="материалы"
                      else "Такого материала в каталоге пока нет. Попробуй практику по карте."),
                "status":"insufficient_catalog"}
    return {**reply(track,"Не нашёл совпадения. "+questions[attempt]),"status":"clarify_catalog"}


@router.post("/plan/ask")
async def ask(data:Ask, request:Request):
    async def respond():
        result = await _answer(data,request)
        if (result.get("proposal") or result.get("action") or result.get("fallback")
                or result.get("status") in ("needs_question","filtered")
                or data.context_type or data.context_tracks==[] or result.get("track_id")!=data.track_id):
            return result
        text=normalize(data.message)
        if PRIVACY.search(text) or HEALTH.search(text) or input_error(text) or _SECRET.search(data.message):
            return result
        track=next(t for t in data.plan["tracks"] if t["id"]==data.track_id)
        signal=insight.chat_signal(track, data.message)
        if signal:
            result.pop("status", None)
            result["signal"]=signal
            if result.get("engine")=="local" and not result.get("items"):
                result["answer"]=f"Можем уточнить твой опыт по теме «{signal['skill']}». Сначала покажу, что изменится в плане."
        return result
    return await message_retry.once(data.client_message_id,respond)


async def _context_reply(data, coach, t, remaining, private, direct):
    """Only dereference identifiers known to the server. No supplied title, URL or model instruction."""
    ident = data.context_id
    if data.context_type == "material":
        step = next((s for s in (*t["steps"], *t.get("continuation", [])) if s["id"] == ident), None)
        item = trajectory.catalog_item(ident)
        if item:
            if not step:
                # The public catalogue can contain recommendations outside the three selected steps.
                skill = next((s["name"] for s in t["skills"] if
                              any(r["id"] == ident for r in trajectory.for_feed(s["name"], limit=12))), None)
                step = {**item, "skill":skill or "Самостоятельная практика",
                        "description": ("После чтения выпиши одну идею по теме «"+item["title"]+"». "
                                        "Примени её к задаче «"+t["title"]+"» и сохрани результат.")}
            name=step["skill"]
            query=normalize(data.message)
            if re.search(r"провер|понять,? что|результат",query):
                local=_SIMPLE_STEPS.get(name, f"Для темы «{name}» сохрани пример до и после работы. Дай другу повторить твои действия и сравни результаты.")
            elif re.search(r"зачем|почему|пригод|нужен",query):
                local=f"В этой роли предстоит {BY_ID[int(t['id'])].work}. {step['description']}"
            else:
                local=step["description"]
            return await _discuss(coach,t,"step",[],None,remaining,private=private,step=step,
                                  local=(local,[item]),direct_question=data.message if direct else None)
        partner=next((x for x in opportunities.search_materials(track=t,limit=30) if x["id"]==ident),None)
        if partner:
            return reply(t,"Материал партнёра. "+partner["description"]+" Выпиши один приём для своей практики.",[partner])
    if data.context_type == "event":
        event=next((x for x in events.schedule() if x["id"]==ident),None)
        if event:
            return reply(t,"Начало "+date.fromisoformat(event["start"]).strftime("%d.%m.%Y")+". "+event["description"]+
                         " Подготовь вопрос по теме «"+t["skills"][0]["name"]+"».",[event])
    if data.context_type == "offer":
        item=next((x for x in opportunities.list_open(t) if x["id"]==ident),None)
        if item:
            matches=[s["name"] for s in t["skills"] if s["name"] in item["skills"]]
            local=("Подготовь пример по теме «"+matches[0]+"». " if matches else "Сверь требования с описанием роли. ")
            local+="Приём до "+date.fromisoformat(item["deadline"]).strftime("%d.%m.%Y")+". "+item["description"]
            return reply(t,local,[item])
    raise HTTPException(409,"Эта запись больше недоступна. Закрой тему и выбери актуальный материал.")


def _chat_tracks(data, snapshot):
    """Keep the original signed snapshot intact for accepted changes to the map."""
    ids=data.context_tracks
    progress=data.context_done.copy()
    if ids is None:
        if progress:
            raise HTTPException(422,"Укажи направления этого чата.")
        return snapshot["tracks"],{data.track_id:data.done}
    available={x["id"]:x for x in snapshot["tracks"]}
    if (len(set(ids))!=len(ids) or set(ids)-available.keys() or progress.keys()-set(ids)
            or (ids and data.track_id not in ids)
            or (not ids and (data.done or data.context_type or data.program_id))):
        raise HTTPException(422,"Проверь выбранные для чата направления.")
    if ids:
        if len(set(data.done))!=len(data.done) or ("done" in data.model_fields_set
                and set(data.done)!=set(progress.get(data.track_id,data.done))):
            raise HTTPException(422,"Проверь прогресс текущего направления.")
        progress.setdefault(data.track_id,data.done)
    for key,done in progress.items():
        if len(set(done))!=len(done) or set(done)-{s["id"] for s in available[key]["steps"]}:
            raise HTTPException(422,"Проверь отмеченные шаги в направлениях чата.")
    return [available[key] for key in ids],progress


def _remaining(track, progress):
    done=progress.get(track["id"],[])
    return [step for step in track["steps"] if step["id"] not in done]


class _ChatCoach:
    """Add only public curriculum labels to model prompts, scoped to this request."""
    def __init__(self, coach, tracks, progress):
        self.engine=coach.engine
        self.coach=coach
        self.directions=[{"роль":BY_ID[int(x["id"])].title,
                          "навыки":[s["name"] for s in x["skills"]],
                          "ближайшая практика":[s["skill"] for s in _remaining(x,progress)[:1]]}
                         for x in tracks]

    async def discuss(self, context):
        if context.get("режим") in (None,"direct"):
            context={**context,"направления":self.directions}
        return await self.coach.discuss(context)


_CHAT_ROLES=re.compile(
    r"\b(?:каки[ех]|что за|сколько|перечисли|покажи|назови|напомни|мои)\b"
    r"(?:\s+(?:мои|ты|мне|мне доступны|знаешь|у меня|в этом чате|сейчас|выбраны|добавлены|подключены|моих))*\s+"
    r"\b(?:направлени|треки|треков|рол[ие]|професси|обучени|специальност)"
    r"|\b(?:что я (?:сейчас )?изучаю|чему я учусь|на кого я учусь|что ты (?:обо мне знаешь|знаешь обо мне)|мой прогресс|какой у меня прогресс)\b")


def _chat_overview(t, tracks, progress, *, compare=False, steps=False):
    lines,items=[],[]
    for track in tracks:
        left=_remaining(track,progress)
        total=len(track["steps"])
        line=track["title"]
        if compare:
            line+=" — "+BY_ID[int(track["id"])].work
        line+=f". Основные шаги — {total-len(left)} из {total}."
        if steps and left:
            line+=" Дальше — «"+left[0]["skill"]+"»."
            if len(tracks)==1:
                line+=" "+left[0]["description"]
            items.append(left[0])
        elif steps:
            more=track.get("continuation",[])
            if more:
                line+=" Для продолжения — «"+more[0]["skill"]+"»."
                items.append(more[0])
            else:
                line+=" Покажи результат наставнику." if total else "Попробуй примерку роли."
        lines.append(line)
    if compare and len(tracks)==1:
        lines.append("Для сравнения добавь ещё одно направление в настройках чата.")
    if compare and len(tracks)>1:
        lines.append("Попробуй по одной задаче из каждого направления и сравни, какую захотелось продолжить.")
    return reply(t,"\n\n".join(lines),items,full=True)


async def _general_answer(coach, t, text, history, private, can_share, question):
    """No map, role, material or profile is available to this conversation."""
    if _CHAT_ROLES.search(text) or re.search(r"сравни\w* (?:рол|направлени)|мой план|мо[ие] навык|мой трек",text):
        return reply(t,"В этом чате направления не выбраны. Добавь их в настройках чата, чтобы я учёл твой прогресс.")
    topic,recent,_=_dialogue(text,history)
    answers={
        "role":"Вспомни две задачи, которые тебе понравились в учёбе или проекте. Выбери по профессии с похожими задачами и попробуй каждую на небольшом примере. Что тебе хотелось бы повторить?",
        "resume":"Начни с желаемой должности. Опиши один учебный проект, свой вклад и результат. Добавь навыки, которые можешь показать на этом примере.",
        "interview":"Выбери один учебный проект. За минуту расскажи, в чём была задача, что ты сделал и как проверил результат. Попробуй ответить на вопрос «Что бы ты изменил сейчас?»",
        "portfolio":"Возьми одну работу и покажи постановку задачи, два варианта решения и результат проверки. Подпиши, за какую часть отвечал ты.",
        "cover":"Укажи позицию, назови интересную задачу из описания и приведи один пример, как решал похожую. В конце предложи обсудить работу на встрече.",
        "apply":"Выбери стажировку и найди в описании два важных навыка. Для каждого подготовь пример из учебного проекта. К отклику приложи короткое резюме.",
    }
    fallback="Начни с задачи, которую тебе интересно попробовать. Расскажи, что тебе нравится делать и чему хочешь научиться, и вместе наметим первый шаг."
    answer=answers.get(topic,answers["apply"] if topic=="start" or "стажир" in text else fallback)
    if question:
        intent=("direct","",answer,{})
    elif can_share and not topic:
        return _needs_question(t)
    else:
        intent=("social",_QUESTIONS[topic or "clarify"][0]+" Дай общий совет без привязки к профессии.",answer,{})
    return await _chat(coach,t,intent,private,question,recent,with_role=False)


async def _answer(data:Ask, request:Request):
    snapshot,current,_=resolve(request,data)
    tracks,progress=_chat_tracks(data,snapshot)
    scoped=data.context_tracks is not None
    text=normalize(data.message)
    if bool(data.context_type)!=bool(data.context_id):
        raise HTTPException(422,"Уточни, какой материал обсудить.")
    if PRIVACY.search(text):
        return _filtered(current,"Убери контактные данные и номера документов. Для обсуждения карты хватит названия навыка или направления.")
    if HEALTH.search(text):
        return _filtered(current,"Здоровье не определяет твои интересы. Выберем удобный формат и задачи, которые хочешь попробовать?")
    if _SECRET.search(data.message):
        return _filtered(current,"Убери личные сведения, ссылки и ключи из вопроса. В GigaChat ничего не отправлено.")
    if issue:=input_error(text):
        return _filtered(current,issue)
    portrait_data=snapshot.get("portrait",{})
    # The topic gate always precedes direct text sharing, attached topics and plan changes.
    if _HELLO.fullmatch(text):
        return reply(current,"Привет! Что хочешь обсудить — направление, навыки или подготовку к работе?")
    for pattern,answer in _SOCIAL:
        if re.fullmatch(pattern,text.rstrip(" .!?")):
            return reply(current,answer)
    if refusal:=career_filter.check_topic(text,data.history,school=bool(portrait_data.get("grade")),
                                          attached=bool(data.context_type)):
        return _filtered(current,refusal)
    coach=request.app.state.coach
    private=bool(portrait_data.get("minor") or portrait_data.get("grade") or
                 (scoped and any(x.get("school_area") or BY_ID[int(x["id"])].group=="security" for x in tracks)))
    can_share=not private and coach.engine=="gigachat" and portrait_data.get("minor") is False
    if not tracks:
        routing={"id":data.track_id}
        return await _general_answer(coach,routing,text,data.history,private,can_share,
                                     data.message if can_share and data.share_question else None)
    t=current if data.context_type else target(text,tracks,current)
    named=[]
    if scoped and not data.context_type:
        subjects=trajectory._keywords(text)
        named=[x for x in tracks if trajectory._keywords(x["title"]) & subjects]
        if len(named)==1:
            t=named[0]
    done=progress.get(t["id"],[])
    remaining=_remaining(t,progress)
    if scoped:
        coach=_ChatCoach(coach,tracks,progress)
    if scoped and not data.context_type and len(tracks)==1 and re.search(r"(?:втор|друг)\w* (?:рол|трек|направлени)",text):
        return reply(t,"В этом чате одно направление. Добавь другое в настройках чата.")
    if re.match(r"^(?:(?:хочу|давай|помоги|можно|пожалуйста|начать)\s+)*(?:примерить|примерь|примерка|попробовать|попробуй)\s+(?:(?:первую|вторую|другую|эту|новую)\s+)?рол[ьи]",text):
        if "другую роль" in text:
            t=next((x for x in tracks if x["id"]!=current["id"]),current)
        if not t.get("scene"):
            return reply(t,"Для этого направления пока нет задач. Можно сравнить роли.")
        return {**reply(t,"Попробуем рабочую задачу по направлению «"+t["title"]+"»."),"action":"scene"}
    if re.fullmatch(r"(?:(?:проведи|начни|давай|начать|хочу|пройти|провести|запусти|пробное|тренировочное|со мной|репетиция|пожалуйста)\s+)*(?:собеседование|интервью)[.?!]?",text):
        return {**reply(t,"Пройдём шесть вопросов по направлению «"+t["title"]+"»."),"action":"rehearse"}
    if t.get("school_area") and not data.context_type:
        from admission_catalog import school_answer
        previous=data.history[-1].text if data.history and data.history[-1].role=="assistant" else ""
        answer=school_answer(t,snapshot["portrait"]["grade"],text,data.program_id if current==t else None,previous)
        if answer:
            return reply(t,*answer)
    if re.search(r"девуш|женщин|парн|мужчин|национальн|по возраст|для моего пола|мальчик|девочк",text):
        return reply(t,"Пол, возраст и происхождение не определяют пригодность к работе. Сравним задачи и навыки двух ролей? "+t["next"])
    private=private or bool(t.get("school_area"))
    can_share=can_share and not private and BY_ID[int(t["id"])].group!="security"
    direct=can_share and data.share_question
    if data.context_type:
        return await _context_reply(data,coach,t,remaining,private,direct)
    if scoped and named and re.search(r"\b(?:что (?:мне )?(?:делать )?дальше|следующ\w* шаг|прогресс)\b",text):
        return _chat_overview(t,named,progress,steps=True)
    if scoped and _CHAT_ROLES.search(text) and not re.search(r"подход|почему|сравн|отлич|выбрать|стоит|подбер",text):
        return _chat_overview(t,tracks,progress)
    if scoped and len(tracks)>1 and not named and re.search(r"\b(?:какие (?:у меня |мои )?|мои )навыки\b",text):
        lines=[x["title"]+" — "+", ".join(s["name"] for s in x["skills"])+"." for x in tracks]
        return reply(t,"В планах этих направлений есть такие навыки.\n\n"+"\n\n".join(lines),full=True)
    # Short answers to an explicit clarification are scoped to that single search.
    if not direct and data.history and data.history[-1].role=="assistant" and data.history[-1].text.startswith("Не нашёл совпадения.") and not re.search(
            r"пауз|сменить|спасибо|направлени|сравни|календар|как |почему|собеседован|час|поступ|подбери|найди|покажи|ваканс|стажир|меропр|напиши|объясни|расскажи|скрипт|что такое|кто ты",text):
        last=data.history[-1].text
        previous=data.history[-3].text if len(data.history)>=3 and data.history[-3].role=="assistant" else ""
        if previous.startswith("Не нашёл совпадения.") and len(data.history)>=2:
            text=normalize(data.history[-2].text)+" "+text
        text=("стажировки " if "стажиров" in last else "вакансии " if "ваканси" in last else "материалы ")+text
    if (re.search(r"\b(?:сравн|отлич|разниц|выбрать между|обе роли)",text)
            and re.search(r"\b(?:направлени|рол[ьяиейю]|трек|професси|вариант|специальност)",text)
            and not re.search(r"\b(?:подбери|найди|поищи|материал|видео|ваканс)",text)):
        if scoped:
            return _chat_overview(t,tracks,progress,compare=True)
        return await _compare_tracks(coach,t,tracks,private,data.message if direct else None)
    # An explicit number takes precedence over a generic "в моём плане".
    if step := _STEP_NUMBER.search(text):
        ix = _STEP_ROOTS.index(step[1]) if step[1] else int(step[2] or step[3]) - 1
        if not 0 <= ix < len(t["steps"]):
            return reply(t,"Такого шага в карте пока нет. Можно выбрать доступный материал или обсудить пробел.")
        s=t["steps"][ix]
        return await _discuss(coach,t,"step",[],None,remaining,private=private,
                              local=(s["description"],[s]),step=s,direct_question=data.message if direct else None)
    if (re.fullmatch(r"(?:подскажи,? |скажи,? |а )?(?:с чего (?:мне |лучше )?начать|что (?:мне )?делать "
                     r"(?:сейчас|дальше)|что (?:у меня )?дальше|что (?:у меня )?по плану)[?.! ]*",text)
            or re.search(r"\bследующ\w* шаг\b",text)
            or (re.search(r"\b(?:курс|задани|урок|материал|шаг)",text)
                and re.search(r"\b(?:по (?:моему )?плану|сейчас (?:пройти|изучить)|в (?:моем )?плане)",text)
                and not re.search(r"\b(?:найди|добавь|подбери|замени)",text))):
        if remaining and re.search(r"\b(?:какой|какое|какая|что за)\s+(?:курс|материал|урок|задани)",text):
            step=remaining[0]
            return reply(t,f"Сейчас в плане — {step['kind'].lower()} по теме «{step['skill']}». "+step["description"],[step])
        if scoped:
            return _chat_overview(t,named or tracks,progress,steps=True)
        return await _next_step(coach,t,remaining,private,data.message if direct else None)
    if re.search(r"\b(?:трет|четверт)\w*\s+(?:рол|трек|вариант|направлен|професси)|(?:роль|трек|вариант) [3-9]\b",text) and len(tracks)<3:
        if scoped:
            return reply(t,"Этого направления нет в чате. Добавь его в настройках чата.")
        return reply(t,"В этой карте только два направления. Уточни, какое сравнить, или предложи новую цель.")
    duration=re.sub(r"\b(один|два|три|четыре|пять)\b(?=\s+час)",lambda m:str(["","один","два","три","четыре","пять"].index(m[1])),text)
    hours=re.search(r"(?<![\d.,-])(\d{1,3})\s*(?:ч\b|час\w*)",duration)
    pace_request=hours and (
        re.fullmatch(r"(?:у меня |могу (?:выделить |уделять )?|осталось |давай |есть )?\d{1,3}\s*(?:ч|час|часа|часов)[.! ]*",duration)
        or re.search(r"\b(?:в|на) неделю\b|еженедельно|измени темп|выделяю|могу (?:заниматься|уделять)",duration)
    )
    if pace_request and not re.search(r"\b(?:как|что|почему|объясни|успею ли|можно ли)\b",duration):
        value=int(hours[1])
        if not 1<=value<=40:
            return reply(t,"Укажи от 1 до 40 часов в неделю. Если нужна пауза, напиши «Пауза».")
        if not remaining:
            return reply(t,"Заданий для перераспределения пока нет. Можно выбрать другой трек.")
        pace(t, done, value)
        t.pop("paused",None)
        weeks=math.ceil(len(remaining)/value)
        return reply(t, f"Осталось заданий — {len(remaining)}. При {value} ч в неделю понадобится примерно {weeks} нед. Это план практики, по часу на шаг. Выполненное сохранится.",proposal=change(snapshot,t,"Принять новый темп"))
    if re.search(r"просроч|не успева|отстаю|перенес[ти]|сдвин[ьу]|перепланир",text):
        if not remaining:
            return reply(t,"Нет незавершённых шагов для переноса.")
        if t["id"]!=current["id"]:
            return reply(t,"Открой это направление и повтори просьбу, чтобы учесть выполненные в нём шаги.")
        if not t.get("hours"):
            return reply(t,"Сколько часов в неделю получится выделить на практику? Например, «2 часа в неделю».")
        late=sum(s.get("due", "9999-12-31")<events.today().isoformat() for s in remaining) if not t.get("paused") else 0
        pace(t,done,t["hours"])
        t.pop("paused",None)
        return reply(t, (f"Пропущено сроков — {late}. " if late else "")+"Отсчитаем недели от сегодняшнего дня. Завершённые шаги сохранятся.",
                     proposal=change(snapshot,t,"Перенести оставшиеся шаги"))
    if re.search(r"пауз|передышк|приостанов|устал|выгор|возобнов|снять пауз",text):
        was_paused=t.get("paused")
        t["paused"]=not bool(re.search(r"возобнов|снять пауз",text))
        if was_paused and not t["paused"] and t.get("hours"):
            pace(t,done,t["hours"])
        return reply(t,"Сохраню твои результаты. Вернуться можно в любое время." if t["paused"] else "Предлагаю продолжить с ближайшего незавершённого шага.",proposal=change(snapshot,t,"Взять паузу" if t["paused"] else "Возобновить план"))
    if re.search(r"сменить (?:трек|направлени|професси|специальност|цел|рол)|меняю цель|хочу (?:стать|быть|теперь|в )|"
                 r"(?:хочу|давай|готов|решил\w*) перейти (?:в|на)|^перейти (?:в|на)|переквалифиц|поменяй (?:цел|трек|направлени|рол)|перепрофил",text) or (
        data.history and "Какое занятие или профессию" in data.history[-1].text
    ):
        if scoped:
            if len(named)!=1:
                return reply(t,"Выбери нужное направление в «Обучении» и добавь его в настройках этого чата.")
            return reply(t,"Предлагаю открыть направление «"+t["title"]+"».",proposal=change(snapshot,t,"Сменить направление"))
        req=Interview(answers=[Answer(id="interest",text=text)],finish=True,minor=portrait_data.get("minor",False),
                      tests=portrait_data.get("tests") or None,education={"year":portrait_data.get("grade") or ""})
        ranked,_,_=rank(req)
        if not ranked:
            return reply(t,"Какое занятие или профессию примерим вместо текущего направления?")
        alternative=next((x for x in tracks if x["id"]==str(ranked[0])),None)
        if not alternative:
            if len(tracks)>=DIRECTION_LIMIT:
                return reply(t,f"В карте уже {DIRECTION_LIMIT} направлений. Можно перейти к одному из них.")
            plan=await build_snapshot(req,request)
            alternative=plan["tracks"][0]
            if alternative["id"]!=str(ranked[0]):
                return reply(t,"Этого направления сейчас нет в каталоге. Уточни, какую роль хочешь попробовать.")
            alternative["added"]=True
            snapshot["tracks"]=[*tracks,alternative]
        calibration.revise(portrait_data,current,tracks,text,None)
        calibration.refresh_practice(portrait_data,snapshot["tracks"])
        return reply(t, "Предлагаю перейти на «"+alternative["title"]+"». Сохраним предыдущий трек и выполненные шаги. Подтверди смену цели.",proposal=change(snapshot,alternative,"Сменить направление"))
    topic,recent,follow=_dialogue(text,data.history)
    # Keep actions and live catalogue results deterministic. The optional direct
    # mode sends only this message and a short list of server-defined topic names.
    search=bool(_CATALOG.search(text)) and not re.search(
        r"\b(?:письм|отклик|подготов\w* к|подготов\w* для|сопроводител|резюме|собеседован|написать|напиши|"
        r"как (?:мне )?(?:попасть|устроиться|пройти отбор)|что такое|чем отличается)",text)
    control=bool(re.search(r"\b(?:практикум|поступлен|егэ|вуз|абитури|пробел|прогресс|следующ\w* шаг|"
                           r"почему (?:мне |ты |эта |именно )?(?:роль|втор|перв|подход|выбр|предлож)|"
                           r"сравни\w* (?:направлен|рол|трек)|какие навыки|чего не хватает)",text))
    tools=[name for pattern,name in _TECH_TOPICS if re.search(pattern,text)]
    teaching=bool(tools and re.search(r"как |что |объясн|зачем|когда |разниц|отлич|сравн|почему|расскажи|поясн|пример|код\b|напис|напиши|скрипт|покажи",text))
    if direct and not search and not control and topic!="salary":
        previous=_last_subject(data.history) if not tools and re.search(
            r"пример|поясн|подробн|проще|продолж|как это|для чего|как им|зачем|объясни|расскажи еще|"
            r"как провер|зачем он|как его|как ее|а если|почему так",text) else []
        prompt=("direct","",
                "Не удалось получить ответ на этот вопрос. Попробуй ещё раз или уточни формулировку.",
                {"предыдущая тема":previous} if previous else {})
        return await _chat(coach,t,prompt,private,data.message,recent)
    if can_share and not direct and not search and not control and topic!="salary" and (
            teaching or re.search(r"\b(?:что такое|в ч[её]м разница|чем отлича|объясни|расскажи про|зачем нужен|как работает|как за \d+)",text)):
        return _needs_question(t)
    if teaching and not search and not control and not private and coach.engine!="local" and topic!="salary":
        subject=" и ".join(tools[:2])
        request_type="Сравни" if len(tools)>1 else "Объясни"
        task=f"{request_type} {subject} простыми словами на коротком примере. Ответь прямо на учебный вопрос."
        return await _chat(coach,t,("social",task,"Какую задачу по теме «"+subject+"» хочешь разобрать?",{}),private)
    if topic in (None,"role","practice","example","support") and not re.search(
            r"найди|подбери|материал|стать[ияюе]|видео|аудио|курс|ваканс|стажир|сравни|первый шаг",text):
        focus=_skill_question(t,text,data.history)
        if focus and re.search(r"как|что|зачем|почему|объясни|пример|осво|подробнее|поясни|давай|с чего (?:мне )?начать",text):
            return await _discuss(coach,t,"practice",recent,follow,remaining,private=private,
                                  local=_skill_example(t,focus),skill=focus)
    if (topic and (follow or topic not in ("role","practice","example")) and not re.search(
            r"найди|подбери|только |материал|стать[ияюе]|видео|аудио|курс\b|покажи ваканс|какие ваканс|"
            r"\b(?:кандидат|пользовател)\w*\b.*(?:интервью|собеседован)|(?:интервью|собеседован)\w* с (?:пользовател|кандидат)",text)):
        return await _discuss(coach,t,topic,recent,follow,remaining,private=private)
    if re.search(r"стажир|ваканс|работодател|\bкурс",text):
        kinds={"internship"} if "стажир" in text else {"vacancy"} if "ваканс" in text or "работодател" in text else {"course"}
        openings=[x for x in opportunities.list_open(t) if x["kind"] in kinds]
        subject=re.sub(r"\b(?:найди|хочу|записаться|пройти|предложи|покажи|какие|есть|доступн\w*|"
                       r"открыт\w*|стажир\w*|ваканс\w*|работодател\w*|курс\w*|подбери|мне|подход\w*|"
                       r"пожалуйста|для|этого|трек\w*|направлени\w*|моего|роли|новые|сейчас|где)\b"," ",text)
        terms=trajectory._keywords(subject)
        if terms:
            def relevant(row):
                topics=trajectory._keywords(" ".join([row["title"],row["description"],row.get("city") or "",*row["skills"],*row["roles"]]))
                return (terms & trajectory.TECHNICAL)<=topics and bool(terms & topics)
            openings=[row for row in openings if relevant(row)]
        if openings:
            return reply(t,"Подходящие предложения партнёра. Подать заявку можно в кабинете.",openings[:4])
        if "course" in kinds:
            resources=material_search(text,t)
            return reply(t,"Подходящего курса с записью нет. "+("Для самостоятельной подготовки есть материалы из каталога." if resources else "Попробуй мини-тест по навыкам или уточни тему."),resources)
        return _empty_search(t,"стажировки" if "internship" in kinds else "вакансии",data.history)
    if re.search(r"меропр|календар|хакатон|событи",text):
        ev=t.get("event")
        if not ev or ev!=upcoming(t):
            return reply(t,"В карте нет актуального мероприятия. Обнови подбор, чтобы сверить расписание.")
        return reply(t,ev["label"]+". "+ev["description"],[ev])
    if re.search(r"сравн|отлич|разниц|обе роли",text):
        if scoped:
            return _chat_overview(t,tracks,progress,compare=True)
        return await _compare_tracks(coach,t,tracks,private)
    if re.search("поступ|абитури|вуз|егэ",text):
        return reply(t,school(t))
    overview=re.search(r"\b(?:важн|главн|задач|обязанност|требован|понадоб|пригод|потребу|"
                       r"что (?:мне )?(?:нужно|надо|знать|уметь|дела|учить|изуч)|чем занят|чем занима)",text)
    role_topic=re.search(r"\b(?:рол[ьиеяю]|професси|специальност|направлени|трек)",text)
    if (overview or role_topic and re.search("расскажи|професси|подробнее",text)) and not re.search(
            r"найди|подбери|материал|стать[ияюе]|видео|аудио|почему|подхожу|пробел|чего не хватает|дальше|следующ",text):
        info=role_overview(t,remaining)
        return await _discuss(coach,t,"role",recent,follow,remaining,private=private,
                              local=(info["answer"],info["items"]))
    explain_choice=(re.search(r"основан|втор|первую роль|первой роли|уверен|подхожу",text)
                    or re.fullmatch(r"(?:почему|объясни)[?!. ]*",text)
                    or re.search(r"(?:почему|объясни).*(?:рол[ьи]|выб[ор]|трек|направлен|рекоменд|карт[уые]|подход|професси)",text))
    if explain_choice and not re.search("статьи|видео|аудио",text):
        if scoped:
            role={**t,"why":"Здесь ты будешь "+BY_ID[int(t["id"])].work+"."}
            return reply(t,explain(role,{}),remaining[:1])
        return reply(t,explain(t,snapshot.get("portrait",{})),remaining[:1])
    if re.search("школ|класс",text):
        return reply(t,school(t))
    if "практикум" in text and t.get("lab"):
        lab=t["lab"]
        return reply(t,f"В практикуме верно {lab['score']} из {lab['total']}. "+lab["advice"])
    if re.search("навык|пробел|чего не хватает",text) and not re.search("подбер|найди|обуч|статьи|видео",text):
        skill_text="\n".join(s["name"]+" — "+s["status"].lower()+"." for s in t["skills"])
        return reply(t,t["title"]+".\n"+skill_text+"\nВ разделе «Разбор и мини-тест» можно учесть результат примерки.",remaining[:2])
    kind=next((k for pattern,k in [("видео","Видео"),(r"\bстать(?:я|и|ю|ей|ях)\b","Статья"),("аудио","Аудио")] if re.search(pattern,text)),None)
    if kind or re.search(r"учит|навык|обуч|курс|найди|материал|подбери|покажи|sql|python|excel",text):
        resources=material_search(text,t,kind)
        if not resources:
            if re.search(r"figma|фигм|прототип|композиц",text) and t["id"] in {"16","18"}:
                focus="Прототипирование" if "композиц" not in text else "Композиция"
                step=next((x for x in t["steps"] if x["skill"]==focus),None)
                if step:
                    return reply(t,"Прямого урока в каталоге нет. "+step["description"],
                                 [step] if not kind or step["kind"]==kind else [])
            return _empty_search(t,"материалы",data.history)
        return reply(t,"По запросу нашлись материалы в разделе «Развитие». Это аннотации из каталога.",resources)
    if re.search("дальше|начать|следующ|остал|прогресс|продолж|план|первый шаг",text):
        if scoped:
            return _chat_overview(t,named or tracks,progress,steps=True)
        return await _next_step(coach,t,remaining,private)
    if re.search(r"нагрузк|успева|часов|врем\w* (?:на |для )?(?:уч[её]б|практик|занят|задан|удел|остал)|"
                 r"сколько времени|мало времени|нет времени|(?:план|график) занят",text):
        return reply(t,"Сколько времени оставим на практику? Например, напиши «2 часа в неделю».")
    if not topic and can_share and not direct and not search and not control:
        return _needs_question(t)
    # A generic utterance is not a request for a global catalogue search.
    # Search an implicit query only for a named tool or a skill of this role.
    if trajectory._keywords(text) & trajectory.TECHNICAL or any(normalize(s["name"]) in text for s in t["skills"]):
        ideas=trajectory.search_catalog(text,limit=2)
        if ideas:
            return reply(t,"По этой теме нашлись материалы в каталоге.",ideas)
    return await _discuss(coach,t,topic or "clarify",recent,follow,remaining,private=private)


async def _next_step(coach,t,remaining,private,question=None):
    if not remaining:
        return reply(t,"Все первые шаги выполнены. Попробуй продолжение или покажи результат наставнику." if t["steps"] else "Материала нет. Пройди мини-тест или начни с самостоятельной практики. "+t["next"],t.get("continuation",[]))
    step=remaining[0]
    return await _discuss(coach,t,"step",[],None,remaining,private=private,
                          local=(step["description"],[step]),step=step,direct_question=question)


async def _compare_tracks(coach,t,tracks,private,question=None):
    summary="\n\n".join(x["title"]+" — "+BY_ID[int(x["id"])].work+"." for x in tracks)
    if len(tracks)!=2:
        return reply(t,summary)
    other=next(BY_ID[int(x["id"])] for x in tracks if x["id"]!=t["id"])
    return await _discuss(coach,t,"compare",[],None,[],private=private,
                          local=(summary,[]),comparison=other,direct_question=question)


def school(t):
    from admission_catalog import preparation_advice
    idea=FACULTY.get(BY_ID[int(t["id"])].group,t["title"])
    return f"Попробуй направление «{idea}». {preparation_advice(t)} В разделе «Вузы» сравни программы и проверь условия поступления."

class Adjust(Export):
    keep_directions: StrictBool = False
    played: list[StrictInt] = Field(default_factory=list,max_length=3)
    hours: StrictInt | None = Field(default=None,ge=1,le=40)
    soft: list[StrictInt] = Field(default_factory=list,max_length=3)
    correction: str|None = Field(default=None,min_length=1,max_length=700)
    dismiss: Literal["logic","communication","code","product","system"]|None = None
    confirm: Literal["logic","communication","code","product","system"]|None = None


SOFT=[
    ("В проекте разошлись мнения. Как принять решение?", ["Сразу проголосовать","Согласовать цель и критерий, затем сравнить идеи"],1,"Общая цель помогает обсуждать задачу, а не людей."),
    ("Коллега говорит, что расчёт непонятен. Как поступишь?", ["Спрошу, где возник вопрос, и разберу на примере","Перешлю исходную таблицу без пояснений"],0,"Уточняющий вопрос помогает найти трудное место."),
    ("Понимаешь, что не успеваешь к сроку. Что сделаешь?",["Подожду до срока и отчитаюсь","Заранее сообщу о риске и предложу сократить объём"],1,"Раннее предупреждение оставляет время на решение."),
]


@router.get("/skills/quick")
def quick():
    return [{"question":q,"options":choices} for q,choices,_,_ in SOFT]


@router.post("/plan/adjust")
async def adjust(data:Adjust,request:Request):
    result=await _adjust(data,request)
    # A timetable change or a replay of earlier role choices is not a quiz.
    if data.soft and any(row["correct"] for row in result["feedback"]):
        from streaks import credit_session
        exercises = [f"quiz-{i}" for i, row in enumerate(result["feedback"]) if row["correct"]]
        await run_in_threadpool(credit_session, request, data.track_id, exercises)
    return result


async def _adjust(data:Adjust,request:Request):
    snapshot,t,_=resolve(request,data)
    if (len(data.played)>len(t["scene"]) or
        any(not 0<=index<len(scene["choices"]) for index,scene in zip(data.played,t["scene"])) or
        any(i not in (0,1) for i in data.soft) or (data.soft and len(data.soft)!=3)):
        raise HTTPException(422,"Проверь ответы на задания.")
    if not (data.played or data.hours or data.soft or data.correction or data.dismiss or data.confirm):
        raise HTTPException(422,"Нужен результат практики или новый темп.")
    original=t.get("attempt",[])
    if data.played and data.played[:len(original)]!=original:
        raise HTTPException(409,"Эти решения уже учтены. Можно добавить только новые ответы.")
    replay=bool(data.played and data.played==original and t.get("remediation") and not (
        data.hours or data.soft or data.correction or data.dismiss or data.confirm))
    feedback=[]
    if data.played and not replay:
        remediation.apply(t,data.played,data.done)
    review=t.get("remediation",{})
    misses=[item["skill"] for item in review.get("items",[])]
    if replay:
        reason=remediation.summary(t) or "Примерка без ошибок. Продолжай по плану."
        proposal={"plan":data.plan,"track_id":t["id"],"label":"Применить изменения","reason":reason}
        return {"proposal":proposal,"reason":reason,"feedback":[],"focus":misses}
    if data.soft:
        feedback=[{"correct":x==correct,"why":why} for (_,_,correct,why),x in zip(SOFT,data.soft)]
        t["communication"]=sum(x["correct"] for x in feedback)
        t["exercise"]=("Попроси сокурсника пересказать твой вывод. Уточни, где осталось непонимание."
                       if t["communication"] < 3 else "Объясни результат практики человеку другой специальности и собери отзыв.")
    if data.hours:
        pace(t,data.done,data.hours)
        t.pop("paused",None)
    elif data.played and misses and t.get("hours"):
        pace(t,data.done,t["hours"],restart=False)
    elif data.played and misses:
        t["advice"]=remediation.summary(t)
    reason=t["advice"] if misses or data.hours else "Учли решения заданий. Порядок шагов сохранился."
    portrait_data=snapshot.setdefault("portrait",{})
    if data.correction or data.dismiss or data.confirm:
        previous={track["id"]:track for track in snapshot["tracks"]}
        req,suggestions,reason=calibration.revise(portrait_data,t,snapshot["tracks"],data.correction,data.dismiss,data.confirm)
        if data.keep_directions or any(track.get("added") for track in snapshot["tracks"]):
            # Editing a profile after selecting a route must not replace the user's
            # parallel maps with the two suggested by the initial interview.
            calibration.refresh_practice(portrait_data,snapshot["tracks"])
            reason="Интересы обновятся. Все направления и пройденные шаги сохранятся."
            proposal=change(snapshot,t,"Применить изменения")
            proposal["reason"]=reason
            return {"proposal":proposal,"reason":reason,"feedback":feedback,"focus":misses}
        from interview import Result
        from routes import decorate
        # Preserve evidence, answer order and scheduled tasks of every retained role.
        new=trajectory.build_plan(req,Result(roles=[r for r in suggestions if r.id not in previous]))
        if new["tracks"]:
            decorate(new,portrait_data)
            await request.app.state.coach.personalize(req,new)
            for created in new["tracks"]:
                created["methodVersion"]=new["methodVersion"]
            previous.update({track["id"]:track for track in new["tracks"]})
        snapshot["tracks"]=[previous[r.id] for r in suggestions]
        t=snapshot["tracks"][0]
        if data.correction:
            for role in suggestions:
                previous[role.id]["why"]=role.why
    if data.played or data.soft or data.correction or data.dismiss or data.confirm:
        calibration.refresh_practice(portrait_data,snapshot["tracks"])
    proposal=change(snapshot,t,"Применить изменения")
    proposal["reason"]=reason
    return {"proposal":proposal,"reason":reason,"feedback":feedback,"focus":misses}


@router.post("/plan/feed")
def feed(data:Export, request:Request):
    snapshot,t,_=resolve(request,data)
    ignored={s["id"] for s in t["steps"]}
    topics=[s["name"] for s in t["skills"] if s["status"]!="Решено на практике"]
    topics=topics or [s["name"] for s in t["skills"]]
    day=events.today().isoformat()
    seed=int(hashlib.sha256((day+t["id"]).encode()).hexdigest()[:8],16)
    by_topic=[]
    for topic in topics:
        items=trajectory.for_feed(topic,limit=12,exclude=ignored)
        by_topic.append([(topic,x) for x in items])
    cards=[]
    if not t.get("paused"):
        published=opportunities.search_materials(track=t,limit=12)
        for item in published:
            tagged=t["id"] in item.get("roles",[]) or set(topics).intersection(item.get("skills",[]))
            if tagged and item["id"] not in ignored and len(cards)<3:
                cards.append({**item,"reason":"Публикация партнёра"})
                ignored.add(item["id"])
        for i in range(12):
            for lst in by_topic:
                if not lst:
                    continue
                topic,x=lst[(i+seed)%len(lst)]
                if x["id"] in ignored or len(cards)>=9:
                    continue
                cards.append({**x,"reason":trajectory.feed_reason(topic)})
                ignored.add(x["id"])
        # One exploratory card per ten only when there is a verified shared skill.
        for other in snapshot["tracks"]:
            if other["id"]==t["id"] or len(cards)!=9:
                continue
            shared=[s["name"] for s in other["skills"] if s["name"] in topics]
            for skill in shared:
                adjacent=trajectory.for_feed(skill,limit=5,exclude=ignored)
                if adjacent:
                    cards.append({**adjacent[seed%len(adjacent)],"reason":"Для пробы · "+other["title"]+". Общий навык — "+skill,"explore":True})
                    break
    from match_review import explanation
    offers=[] if t.get("paused") else [{**x, "reason":explanation(t,x)} for x in opportunities.list_open(t)[:8]]
    return {"date":day,"materials":cards,"opportunities":offers,"events":sorted(events.schedule(),key=lambda row: events.match(row,t))[:3] if not t.get("paused") else [],
            "school":school(t) if snapshot.get("portrait",{}).get("grade") else None}
