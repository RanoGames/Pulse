"""Aggregate model-use audit. Only internal enum labels are accepted, never payloads."""
from collections import Counter
import sqlite3
import os
from pathlib import Path
from threading import Lock

import cabinet_store

_FIELDS = {
    "interview": ("Разбор анкеты", ["тексты ответов с разрешения студента", "названия профессий из каталога"]),
    "question": ("Переформулировка вопроса", ["тема из каталога", "шаблон вопроса", "готовые варианты"]),
    "followup": ("Выбор следующего вопроса", ["темы из каталога", "варианты вопроса"]),
    "steps": ("Приоритет материала", ["роли", "формат", "примеры из списка", "карточки материалов"]),
    "mentor": ("Ответ наставника", ["роль и навыки", "темы диалога из словаря", "учебная задача", "названия из каталога"]),
    "direct": ("Диалог с передачей текста", ["текущий вопрос с разрешения студента", "роль и учебная задача", "темы из словаря"]),
    "hr_draft": ("Черновик вакансии", ["тип позиции", "навыки из каталога", "стиль и варианты текста"]),
    "hr_review": ("Разбор для работодателя", ["навыки и языки из справочника", "виды подтверждений", "варианты выводов и вопросов"]),
    "git_review": ("Разбор проекта", ["навыки", "признаки проекта", "варианты разбора"]),
    "dialogue": ("Вопрос по правилам", []),
    "filter": ("Проверка ввода", []),
}
_STATUS = {
    "used": "Принято",
    "local": "Без внешней модели",
    "rejected": "Ввод отклонён",
    "filtered": "Личные сведения скрыты",
    "fallback": "Резервный режим",
    "unsafe": "Ответ отброшен",
    "timeout": "Нет ответа в срок",
}
_MEMORY = Counter()
_LOCK = Lock()
_PG_READY: set[str] = set()
_PG_DDL = (
    "CREATE TABLE IF NOT EXISTS pulse_ai_audit ("
    "provider TEXT NOT NULL, task TEXT NOT NULL, status TEXT NOT NULL, "
    "n INTEGER NOT NULL, PRIMARY KEY(provider, task, status))"
)


def reset_caches():
    with _LOCK:
        _PG_READY.clear()


def _db():
    folder = Path(__file__).resolve().parent / ".runtime"
    folder.mkdir(mode=0o700, exist_ok=True)
    conn = sqlite3.connect(folder / "audit.sqlite3", timeout=0.15)
    conn.execute("CREATE TABLE IF NOT EXISTS calls (provider TEXT, task TEXT, status TEXT, n INTEGER,"
                 " PRIMARY KEY(provider,task,status))")
    return conn


def record(provider, task, status):
    if provider not in ("gigachat", "qwen", "local") or task not in _FIELDS or status not in _STATUS:
        return
    key = provider, task, status
    with _LOCK:
        # Keep test traffic and development measurements out of the installation.
        if "PYTEST_CURRENT_TEST" in os.environ or os.environ.get("PULSE_AUDIT_MEMORY") == "1":
            _MEMORY[key] += 1
            return
        if dsn := os.getenv("PULSE_CABINET_POSTGRES"):
            try:
                with cabinet_store.postgres_conn(dsn) as conn:
                    if dsn not in _PG_READY:
                        conn.execute(_PG_DDL)
                    conn.execute(
                        "INSERT INTO pulse_ai_audit VALUES (%s,%s,%s,1) "
                        "ON CONFLICT(provider,task,status) DO UPDATE SET n=pulse_ai_audit.n+1",
                        key,
                    )
                    if hasattr(conn, "commit"):
                        conn.commit()
                    _PG_READY.add(dsn)
            except cabinet_store.DB_ERRORS:
                _MEMORY[key] += 1
            return
        try:
            db = _db()
            try:
                with db:
                    db.execute("INSERT INTO calls VALUES (?,?,?,1) ON CONFLICT(provider,task,status)"
                               " DO UPDATE SET n=n+1", key)
            finally:
                db.close()
        except cabinet_store.DB_ERRORS:
            _MEMORY[key] += 1


def totals():
    with _LOCK:
        counts = _MEMORY.copy()
        if "PYTEST_CURRENT_TEST" not in os.environ and os.environ.get("PULSE_AUDIT_MEMORY") != "1":
            if dsn := os.getenv("PULSE_CABINET_POSTGRES"):
                try:
                    with cabinet_store.postgres_conn(dsn) as conn:
                        if conn.execute("SELECT to_regclass('pulse_ai_audit')").fetchone()[0]:
                            for p, t, s, n in conn.execute("SELECT provider,task,status,n FROM pulse_ai_audit"):
                                if p in ("gigachat", "qwen", "local") and t in _FIELDS and s in _STATUS:
                                    counts[p, t, s] += n
                except cabinet_store.DB_ERRORS:
                    pass
            else:
                try:
                    db = _db()
                    try:
                        for p, t, s, n in db.execute("SELECT provider,task,status,n FROM calls"):
                            if p in ("gigachat","qwen","local") and t in _FIELDS and s in _STATUS:
                                counts[p,t,s] += n
                    finally:
                        db.close()
                except cabinet_store.DB_ERRORS:
                    pass
    on_device = {
        "hr_draft": ["тип и стиль позиции", "текст вакансии и правка работодателя при генерации", "навыки"],
        "hr_review": ["навыки и требования", "обезличенные основания для проверки", "темы вопросов"],
        "git_review": ["признаки проекта", "для публичной ссылки с разрешения — описание, отрывок README и ответы о вкладе"],
    }
    cloud_fields = {
        "hr_draft": ["тип, стиль и навыки", "при согласии на генерацию — название, текст вакансии и правка"],
        "hr_review": ["навыки, требования и темы вопросов", "при согласии на генерацию — виды подтверждений без личных данных"],
        "git_review": ["языки и инструменты", "при согласии на генерацию — сводка файлов, признаки архитектуры, темы README, сложность и основания для баллов",
                       "с отдельного согласия — до 6 фрагментов открытого кода"],
    }
    def fields(provider, task):
        if provider == "local":
            return []
        overrides = on_device if provider == "qwen" else cloud_fields
        return overrides.get(task, _FIELDS[task][1])
    rows = [{"provider":p,"task":_FIELDS[t][0],"fields":fields(p,t),
             "status":_STATUS[s],"count":n} for (p,t,s),n in sorted(counts.items())]
    return {"total":sum(counts.values()),"rows":rows,
            "policy":"Счётчики всего сервиса. В журнале нет текстов, записей голоса, контактов и идентификаторов. Вызовы диктовки здесь не учитываются."}
