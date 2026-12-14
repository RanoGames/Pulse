"""Independent black-box acceptance and regression tests for all 12 audit bug fixes."""
from __future__ import annotations

import asyncio
from datetime import date, datetime, timezone
import json
from pathlib import Path
import sqlite3
import sys
import threading
import time
import types
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest

import ai_audit
import cabinet
import cabinet_store
import career_life_worker as worker
import economy
import events
import gigachat
import hr_catalog
import main
import methodology
import portfolio
from pulse_bot import Bot, Session
import voice
from test_bot import FakeTelegram
from test_cabinet import ADMIN, BASE, call, create, isolated, journey, save


BACKEND_DIR = Path(__file__).resolve().parent
FRONTEND_SRC = BACKEND_DIR.parent / "frontend" / "src"

PLAN_PAYLOAD = {
    "education": {"area": "Бизнес-информатика", "year": "3"},
    "tests": {"logic": 8, "numeric": 9},
    "answers": [
        {"id": "interest", "text": "Изучить цифры"},
        {"id": "experience", "text": "Сводные таблицы в Excel"},
        {"id": "values", "text": "Учиться у наставника"},
    ],
}


# ---------------------------------------------------------------------------
# Bug 1: framing middleware & methodology DB outage resilience vs fail-closed
# ---------------------------------------------------------------------------


def test_bug1_ai_endpoints_degrade_to_default_on_db_outage_and_lock(monkeypatch, tmp_path):
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "economy.sqlite"))
    monkeypatch.setenv("PULSE_METHOD_TOKEN", "method.secret.token.for.testing.only")
    monkeypatch.setattr(main.provider, "credentials", "")
    monkeypatch.setattr(main.provider, "access_token", "")
    monkeypatch.setattr(main.app.state.coach, "local", "")

    # 1) Postgres outage via unreachable DSN / failing _postgres
    monkeypatch.setenv("PULSE_CABINET_POSTGRES", "postgresql://127.0.0.1:1/unreachable")
    monkeypatch.setattr(
        cabinet_store,
        "_postgres",
        lambda _dsn: (_ for _ in ()).throw(OSError("postgres unreachable")),
    )

    with TestClient(main.app, raise_server_exceptions=False) as client:
        r_interview = client.post(
            "/api/interview",
            json={"answers": [{"id": "interest", "text": "Изучить данные"}]},
        )
        assert r_interview.status_code == 200
        r_plan = client.post("/api/v1/plan", json=PLAN_PAYLOAD)
        assert r_plan.status_code == 200
        assert len(r_plan.json()["tracks"]) == 2
        # method/check must stay fail-closed on DB outage
        r_check_pg = client.post(
            "/api/v1/method/check",
            headers={"Authorization": "Bearer method.secret.token.for.testing.only"},
            json={"version": 0, "role": "3", "paths": {}},
        )
        assert r_check_pg.status_code >= 500

    # 2) Corrupt / locked SQLite file
    monkeypatch.delenv("PULSE_CABINET_POSTGRES", raising=False)
    corrupt = tmp_path / "corrupt_cabinet.sqlite3"
    corrupt.write_bytes(b"not a valid sqlite database")
    monkeypatch.setenv("PULSE_CABINET_DB", str(corrupt))

    with TestClient(main.app, raise_server_exceptions=False) as client:
        assert client.post("/api/v1/plan", json=PLAN_PAYLOAD).status_code == 200
        r_check_sq = client.post(
            "/api/v1/method/check",
            headers={"Authorization": "Bearer method.secret.token.for.testing.only"},
            json={"version": 0, "role": "3", "paths": {}},
        )
        assert r_check_sq.status_code >= 500


# ---------------------------------------------------------------------------
# Bug 2: hr_catalog.rows() catches psycopg.Error
# ---------------------------------------------------------------------------


def test_bug2_hr_catalog_rows_catches_psycopg_error(monkeypatch):
    psycopg = pytest.importorskip("psycopg")

    monkeypatch.setenv("PULSE_CABINET_POSTGRES", "postgresql://127.0.0.1:1/pulse")
    monkeypatch.setattr(
        cabinet_store,
        "_postgres",
        lambda _dsn: (_ for _ in ()).throw(psycopg.OperationalError("connection failed")),
    )
    assert hr_catalog.rows() == []

    class BrokenConn:
        closed = False
        broken = False

        def execute(self, *_args, **_kwargs):
            raise psycopg.errors.UndefinedTable("pulse_publications missing")

        def commit(self):
            pass

        def rollback(self):
            pass

        def close(self):
            pass

    monkeypatch.setattr(cabinet_store, "_postgres", lambda _dsn: BrokenConn())
    assert hr_catalog.rows() == []

    # Explicit active transaction `db` must still propagate errors
    class FakeTxDb:
        postgres = True

        def execute(self, *_args, **_kwargs):
            raise psycopg.OperationalError("in-tx error")

    with pytest.raises(psycopg.OperationalError):
        hr_catalog.rows(db=FakeTxDb())


# ---------------------------------------------------------------------------
# Bug 3: single SHA-256 hash in giga_model & non-blocking /voice/status?warm=1
# ---------------------------------------------------------------------------


def test_bug3_giga_model_hashes_onnx_once_across_split_assembly(monkeypatch, tmp_path):
    from hashlib import file_digest, sha256

    onnx_name = "model.int8.onnx"
    tokens_name = "tokens.txt"
    chunks = [b"chunk1-", b"chunk2-", b"chunk3-", b"chunk4"]
    combined = b"".join(chunks)
    tokens_bytes = b"<blk> 0\n"

    giga_dir = tmp_path / "giga"
    giga_dir.mkdir()
    for idx, chunk in enumerate(chunks, 1):
        (giga_dir / f"{onnx_name}.part{idx}").write_bytes(chunk)
    (giga_dir / tokens_name).write_bytes(tokens_bytes)

    monkeypatch.setattr(voice, "GIGA", giga_dir)
    monkeypatch.setenv("PULSE_VOICE_CACHE", str(tmp_path / "cache"))
    monkeypatch.setitem(voice.GIGA_HASHES, onnx_name, sha256(combined).hexdigest())
    monkeypatch.setitem(voice.GIGA_HASHES, tokens_name, sha256(tokens_bytes).hexdigest())

    calls: list[str] = []

    def counting_digest(stream, alg):
        calls.append(Path(getattr(stream, "name", "")).name)
        return file_digest(stream, alg)

    monkeypatch.setattr(voice, "file_digest", counting_digest)

    fake_sherpa = types.ModuleType("sherpa_onnx")

    class FakeOfflineRecognizer:
        @staticmethod
        def from_nemo_ctc(**kwargs):
            return {"loaded": kwargs["model"]}

    fake_sherpa.OfflineRecognizer = FakeOfflineRecognizer
    monkeypatch.setitem(sys.modules, "sherpa_onnx", fake_sherpa)

    # Cold assembly: _giga_weights hashes staged onnx once; giga_model must NOT re-hash onnx
    model = voice.giga_model()
    assert model["loaded"].endswith(".onnx")
    onnx_hashes = [c for c in calls if c != tokens_name]
    assert len(onnx_hashes) == 1
    assert calls.count(tokens_name) == 1

    # Warm cache: _giga_weights hashes cached .onnx once; giga_model skips .onnx hash
    calls.clear()
    voice.giga_model()
    onnx_hashes_warm = [c for c in calls if c != tokens_name]
    assert len(onnx_hashes_warm) == 1
    assert calls.count(tokens_name) == 1


def test_bug3_voice_status_warm_is_nonblocking_and_failed_vosk_stays_unavailable(monkeypatch):
    app = FastAPI()
    app.include_router(voice.router)

    monkeypatch.delenv("PULSE_VOICE_ENGINE", raising=False)
    monkeypatch.setattr(voice, "_engine", None)
    monkeypatch.setattr(voice, "_model", None)

    started = threading.Event()
    proceed = threading.Event()

    def slow_engine():
        started.set()
        assert proceed.wait(timeout=2)
        voice._engine = ("vosk", None)
        voice._model = object()
        return voice._engine

    monkeypatch.setattr(voice, "engine", slow_engine)

    with TestClient(app) as client:
        t0 = time.monotonic()
        r = client.get("/api/v1/voice/status?warm=1")
        elapsed = time.monotonic() - t0
        assert r.status_code == 200
        assert r.headers.get("cache-control") == "no-store"
        body = r.json()
        assert body["available"] is False
        assert body.get("warming") is True
        assert elapsed < 0.5
        assert started.wait(timeout=1)
        proceed.set()

        # Wait briefly for background warmup thread to complete
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            r2 = client.get("/api/v1/voice/status?warm=1")
            if r2.json()["available"]:
                break
            time.sleep(0.02)
        assert r2.json()["available"] is True
        assert r2.json()["engine"] == "vosk"


def test_bug3_failed_vosk_load_does_not_mark_engine_ready(monkeypatch):
    app = FastAPI()
    app.include_router(voice.router)

    monkeypatch.setenv("PULSE_VOICE_ENGINE", "vosk")
    monkeypatch.setattr(voice, "_engine", None)
    monkeypatch.setattr(voice, "_model", None)
    monkeypatch.setattr(voice, "load", lambda: (_ for _ in ()).throw(FileNotFoundError("no vosk model")))

    with TestClient(app) as client:
        r = client.get("/api/v1/voice/status")
        assert r.status_code == 200
        assert r.json()["available"] is False
        assert r.json()["engine"] is None
        assert voice._engine is None


# ---------------------------------------------------------------------------
# Bug 4: Portfolio PDF without Content-Type & JPEG with trailing metadata
# ---------------------------------------------------------------------------


def test_bug4_portfolio_accepts_pdf_without_mime_and_jpeg_with_trailing_exif(isolated, journey):
    me = create()
    save(me, journey)
    entry_payload = {
        "kind": "Проект",
        "title": "Анализ оттока",
        "when": "2026-01-19",
        "summary": "Построил витрину данных на SQL для команды.",
        "url": "https://github.com/example/churn",
        "skills": ["SQL"],
    }

    app = FastAPI()
    app.include_router(cabinet.router)
    app.include_router(portfolio.router)

    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"
    jpg_with_trailing = (
        b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
        b"\xff\xdb\x00C\x00\xff\xd9"
        + b"EXIF_AND_MOTION_PHOTO_PADDING_123456"
    )
    truncated_jpg = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"

    with TestClient(app) as client:
        auth_h = {"Authorization": "Bearer " + me}
        key = client.post(BASE + "/portfolio", headers=auth_h, json=entry_payload).json()["saved"]
        file_url = f"{BASE}/portfolio/{key}/file"

        # 1) PDF with empty Content-Type (Windows browser behavior) -> 200
        r_empty_pdf = client.post(
            file_url + "?revision=1",
            headers={**auth_h, "Content-Type": ""},
            content=pdf_bytes,
        )
        assert r_empty_pdf.status_code == 200
        assert r_empty_pdf.json()["items"][0]["file"]["ext"] == "pdf"

        # 2) PDF with application/octet-stream -> 200
        r_octet_pdf = client.post(
            file_url + "?revision=2",
            headers={**auth_h, "Content-Type": "application/octet-stream"},
            content=pdf_bytes,
        )
        assert r_octet_pdf.status_code == 200
        assert r_octet_pdf.json()["items"][0]["file"]["ext"] == "pdf"

        # 3) JPEG with trailing EXIF/padding after FF D9 -> 200
        r_jpg = client.post(
            file_url + "?revision=3",
            headers={**auth_h, "Content-Type": "image/jpeg"},
            content=jpg_with_trailing,
        )
        assert r_jpg.status_code == 200
        assert r_jpg.json()["items"][0]["file"]["ext"] == "jpg"

        # 4) image/jpg alias -> 200
        r_jpg_alias = client.post(
            file_url + "?revision=4",
            headers={**auth_h, "Content-Type": "image/jpg"},
            content=jpg_with_trailing,
        )
        assert r_jpg_alias.status_code == 200

        # 5) Unsupported explicit MIME -> 415
        r_bad_mime = client.post(
            file_url + "?revision=5",
            headers={**auth_h, "Content-Type": "text/plain"},
            content=pdf_bytes,
        )
        assert r_bad_mime.status_code == 415

        # 6) Unknown magic bytes under application/octet-stream -> 415
        r_bad_magic = client.post(
            file_url + "?revision=5",
            headers={**auth_h, "Content-Type": "application/octet-stream"},
            content=b"not a supported file format at all",
        )
        assert r_bad_magic.status_code == 415

        # 7) Truncated JPEG without FF D9 -> 422
        r_trunc_jpg = client.post(
            file_url + "?revision=5",
            headers={**auth_h, "Content-Type": "image/jpeg"},
            content=truncated_jpg,
        )
        assert r_trunc_jpg.status_code == 422


# ---------------------------------------------------------------------------
# Bug 5: Pooling, prepare() caching, read-only BEGIN / no FOR UPDATE, fresh download
# ---------------------------------------------------------------------------


def test_bug5_prepare_caching_rollback_and_file_recreation(monkeypatch, tmp_path):
    db_path = tmp_path / "cabinet.sqlite3"
    monkeypatch.setenv("PULSE_CABINET_DB", str(db_path))
    monkeypatch.delenv("PULSE_CABINET_POSTGRES", raising=False)
    cabinet_store.reset_caches()

    prepare_calls = 0
    orig_prepare = cabinet_store.Store.prepare

    def counted_prepare(self):
        nonlocal prepare_calls
        prepare_calls += 1
        return orig_prepare(self)

    monkeypatch.setattr(cabinet_store.Store, "prepare", counted_prepare)

    # Exception before commit must NOT cache _prepared
    with pytest.raises(RuntimeError):
        with cabinet_store.archive():
            raise RuntimeError("abort before commit")
    assert prepare_calls == 1

    # Next call must still run prepare() and cache only after commit
    with cabinet_store.archive():
        pass
    assert prepare_calls == 2

    # Subsequent calls hit _prepared cache
    with cabinet_store.archive(write=False):
        pass
    with cabinet_store.archive(write=True):
        pass
    assert prepare_calls == 2

    # Deleting and recreating SQLite DB at same path invalidates _prepared cache
    db_path.unlink()
    with cabinet_store.archive():
        pass
    assert prepare_calls == 3


def test_bug5_sqlite_read_uses_begin_and_postgres_skips_for_update(monkeypatch, tmp_path):
    db_path = tmp_path / "rw.sqlite3"
    monkeypatch.setenv("PULSE_CABINET_DB", str(db_path))
    monkeypatch.delenv("PULSE_CABINET_POSTGRES", raising=False)
    cabinet_store.reset_caches()

    # Initialize schema first
    with cabinet_store.archive():
        pass

    executed: list[str] = []
    orig_connect = sqlite3.connect

    class TracingConn(sqlite3.Connection):
        def execute(self, sql, parameters=()):
            executed.append(sql)
            return super().execute(sql, parameters)

    monkeypatch.setattr(sqlite3, "connect", lambda *a, **kw: orig_connect(*a, factory=TracingConn, **kw))

    with cabinet_store.archive(write=False):
        pass
    assert "BEGIN" in executed
    assert "BEGIN IMMEDIATE" not in executed

    executed.clear()
    with cabinet_store.archive(write=True):
        pass
    assert "BEGIN IMMEDIATE" in executed

    # Postgres Store.one(owner) omits FOR UPDATE when write=False and includes it when write=True
    pg_queries: list[str] = []

    class FakeCursor:
        def fetchone(self):
            return None

    class FakePg:
        def execute(self, query, params=()):
            pg_queries.append(query)
            return FakeCursor()

    store_ro = cabinet_store.Store(FakePg(), True, write=False)
    store_ro.one("owner-1")
    assert pg_queries and "FOR UPDATE" not in pg_queries[-1]

    store_rw = cabinet_store.Store(FakePg(), True, write=True)
    store_rw.one("owner-1")
    assert "FOR UPDATE" in pg_queries[-1]


def test_bug5_postgres_pool_reused_and_monkeypatch_bypassed(monkeypatch):
    psycopg_pool = pytest.importorskip("psycopg_pool")
    cabinet_store.reset_caches()
    monkeypatch.setenv("PULSE_CABINET_POSTGRES", "postgresql://127.0.0.1:5432/pulse_pool_test")

    pool_creations = 0
    pool_borrows = 0

    class FakeConn:
        closed = False
        broken = False

        def execute(self, sql, params=()):
            class Cur:
                rowcount = 1

                def fetchone(self):
                    if "to_regclass" in sql:
                        return ("pulse_profile_schema",)
                    if "pulse_profile_schema" in sql:
                        return (1,)
                    return None

            return Cur()

        def commit(self):
            pass

        def rollback(self):
            pass

        def close(self):
            pass

    class FakePool:
        def __init__(self, dsn, **kwargs):
            nonlocal pool_creations
            pool_creations += 1
            self.conn = FakeConn()

        def connection(self):
            nonlocal pool_borrows
            pool_borrows += 1
            conn = self.conn

            class Ctx:
                def __enter__(self):
                    return conn

                def __exit__(self, exc_type, exc, tb):
                    if exc_type:
                        conn.rollback()
                    else:
                        conn.commit()

            return Ctx()

        def close(self):
            pass

    monkeypatch.setattr(psycopg_pool, "ConnectionPool", FakePool)

    with cabinet_store.archive(write=False):
        pass
    with cabinet_store.archive(write=False):
        pass
    assert pool_creations == 1
    assert pool_borrows == 2

    # Monkeypatching cabinet_store._postgres must bypass the pool
    direct_calls = 0

    def direct_pg(_dsn):
        nonlocal direct_calls
        direct_calls += 1
        return FakeConn()

    monkeypatch.setattr(cabinet_store, "_postgres", direct_pg)
    with cabinet_store.archive(write=False):
        pass
    assert direct_calls == 1
    assert pool_borrows == 2


def test_bug5_portfolio_download_on_fresh_db_returns_404_without_creating_table(isolated, journey, tmp_path):
    me = create()
    save(me, journey)

    app = FastAPI()
    app.include_router(portfolio.router)
    auth_h = {"Authorization": "Bearer " + me}
    with TestClient(app) as client:
        key = client.post(
            f"{BASE}/portfolio",
            headers=auth_h,
            json={
                "kind": "Проект",
                "title": "Учебный отчёт",
                "when": "2026-01-19",
                "summary": "Построил отчёт по продажам в SQL.",
                "url": "https://github.com/example/report",
                "skills": ["SQL"],
            },
        ).json()["saved"]
        r = client.get(f"{BASE}/portfolio/{key}/file", headers=auth_h)
        assert r.status_code == 404

    with sqlite3.connect(tmp_path / "test.sqlite") as conn:
        row = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='pulse_evidence_files'"
        ).fetchone()
        assert row is None


# ---------------------------------------------------------------------------
# Bug 6: GigaChat.rewrite() records "unsafe" when acceptable() rejects
# ---------------------------------------------------------------------------


def test_bug6_gigachat_rewrite_records_unsafe_and_fallback(monkeypatch):
    from interview import Answer, Interview, Question

    req = Interview(answers=[Answer(id="interest", text="Хочу изучать SQL")])
    q = Question(id="experience", text="Что ты уже пробовал?", examples=["таблицы", "запросы"])
    provider = gigachat.GigaChat()

    before = dict(ai_audit._MEMORY)

    async def reject_me(_system, _prompt):
        return "Это не вопрос без знака"

    monkeypatch.setattr(provider, "complete", reject_me)
    assert asyncio.run(provider.rewrite(req, q)) is None
    assert ai_audit._MEMORY[("gigachat", "question", "unsafe")] == before.get(("gigachat", "question", "unsafe"), 0) + 1
    assert ai_audit._MEMORY.get(("gigachat", "question", "fallback"), 0) == before.get(("gigachat", "question", "fallback"), 0)

    async def empty_me(_system, _prompt):
        return None

    monkeypatch.setattr(provider, "complete", empty_me)
    assert asyncio.run(provider.rewrite(req, q)) is None
    assert ai_audit._MEMORY[("gigachat", "question", "fallback")] == before.get(("gigachat", "question", "fallback"), 0) + 1


# ---------------------------------------------------------------------------
# Bug 7 (+ frontend 3/4/11 & R2): Frontend static contract checks
# ---------------------------------------------------------------------------


def test_bug7_and_frontend_audit_contracts():
    voice_tsx = (FRONTEND_SRC / "Voice.tsx").read_text(encoding="utf-8")
    portfolio_tsx = (FRONTEND_SRC / "Portfolio.tsx").read_text(encoding="utf-8")
    hr_panel_tsx = (FRONTEND_SRC / "HRPanel.tsx").read_text(encoding="utf-8")
    career_tsx = (FRONTEND_SRC / "Career.tsx").read_text(encoding="utf-8")
    main_tsx = (FRONTEND_SRC / "main.tsx").read_text(encoding="utf-8")

    # Bug 7: no AbortSignal.any / raw AbortSignal.timeout, stopTracks preserves limit during pcm16
    assert "AbortSignal.any" not in voice_tsx
    assert "AbortSignal.timeout" not in voice_tsx
    assert "stopTracks" in voice_tsx
    # Bug 3 frontend: warm=1 on mount status probe
    assert "/status?warm=1" in voice_tsx

    # Bug 4 frontend: Content-Type resolved and sent for attachment uploads
    assert "Content-Type" in portfolio_tsx

    # Bug 11 frontend: no hardcoded +5*3600e3 UTC+5 offsets
    for name, src in [("Portfolio.tsx", portfolio_tsx), ("HRPanel.tsx", hr_panel_tsx), ("Career.tsx", career_tsx)]:
        assert "5*3600e3" not in src and "5 * 3600e3" not in src, name

    # R2 guard: UxStudy.tsx, UxStudy.css and main.tsx import remain intact
    assert (FRONTEND_SRC / "UxStudy.tsx").is_file()
    assert (FRONTEND_SRC / "UxStudy.css").is_file()
    assert "./UxStudy" in main_tsx


# ---------------------------------------------------------------------------
# Bug 8: X-Pulse-Worker auth on Telegram endpoints & pulse_bot degradation
# ---------------------------------------------------------------------------


def test_bug8_worker_authorized_and_bot_degrades_without_secret(monkeypatch, tmp_path):
    monkeypatch.setattr(worker, "CHANNEL", tmp_path / "notify" / "channel.key")
    assert worker.authorized("127.0.0.1", "anything") is False

    worker.heartbeat()
    key = worker.secret()
    assert len(key) == 64
    assert worker.authorized("127.0.0.1", key) is True
    assert worker.authorized("::1", key) is True
    assert worker.authorized("10.0.0.5", key) is False
    assert worker.authorized("127.0.0.1", "") is False
    assert worker.authorized("127.0.0.1", "0" * 64) is False

    # Missing channel.key -> pulse_bot.sync_progress degrades gracefully; link raises ValueError
    worker.CHANNEL.unlink()

    async def check_bot():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(lambda req: pytest.fail(f"Unexpected HTTP call to {req.url}")),
            base_url="http://testserver",
        ) as client:
            bot = Bot(FakeTelegram(), client, "https://pulse.example")
            s = Session(selected="3", done={"3": []}, sync={"track": "3", "grant": "g" * 32, "revision": 1})
            bot.sessions[1] = s
            notice = await bot.sync_progress(s)
            assert isinstance(notice, str) and notice
            with pytest.raises(ValueError):
                await bot.link(1, "/link tg_" + "a" * 22)

    asyncio.run(check_bot())


def test_bug8_telegram_endpoints_require_worker_header_from_localhost(isolated, journey, monkeypatch, tmp_path):
    monkeypatch.setattr(worker, "CHANNEL", tmp_path / "notify" / "channel.key")
    worker.heartbeat()
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "eco.sqlite"))

    me = create()
    save(me, journey)
    export_body = {"plan": journey["plan"], "track_id": journey["selected"], "done": [], "sync": True}

    with TestClient(main.app, client=("127.0.0.1", 5000)) as client:
        code = client.post(
            "/api/v1/telegram/code",
            headers={"Authorization": "Bearer " + me},
            json=export_body,
        ).json()["code"]

        assert client.post("/api/v1/telegram/claim", json={"code": code}).status_code == 403
        assert client.post(
            "/api/v1/telegram/claim",
            json={"code": code},
            headers={"X-Pulse-Worker": "wrong"},
        ).status_code == 403

        claimed = client.post(
            "/api/v1/telegram/claim",
            json={"code": code},
            headers={"X-Pulse-Worker": worker.secret()},
        )
        assert claimed.status_code == 200
        grant = claimed.json()["sync"]["grant"]

        assert client.post("/api/v1/telegram/progress", json={"grant": grant}).status_code == 403
        assert client.post(
            "/api/v1/telegram/progress",
            json={"grant": grant},
            headers={"X-Pulse-Worker": "wrong"},
        ).status_code == 403

        ok = client.post(
            "/api/v1/telegram/progress",
            json={"grant": grant},
            headers={"X-Pulse-Worker": worker.secret()},
        )
        assert ok.status_code == 200 and ok.json()["done"] == []


# ---------------------------------------------------------------------------
# Bug 9: economy and ai_audit route to PULSE_CABINET_POSTGRES
# ---------------------------------------------------------------------------


def test_bug9_economy_and_ai_audit_route_to_postgres(monkeypatch, tmp_path):
    monkeypatch.delenv("PULSE_ECONOMY_DB", raising=False)
    monkeypatch.setenv("PULSE_CABINET_POSTGRES", "postgresql://127.0.0.1:5432/pulse_eco_test")
    cabinet_store.reset_caches()
    if hasattr(economy, "_prepare_pg"):
        economy._prepare_pg.clear() if isinstance(economy._prepare_pg, set) else None
    if hasattr(economy, "_prepared_pg"):
        economy._prepared_pg.clear()

    eco_sql: list[str] = []
    audit_sql: list[str] = []
    audit_rows: dict[tuple[str, str, str], int] = {}

    class FakeEcoCursor:
        def __init__(self, rows, row_factory=None):
            self._rows = rows
            self._row_factory = row_factory

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def execute(self, sql, params=()):
            self._rows = _run_fake_sql(sql, params)
            return self

        def fetchone(self):
            return self._rows[0] if self._rows else None

        def fetchall(self):
            return list(self._rows)

        def __iter__(self):
            return iter(self._rows)

    def _run_fake_sql(sql, params):
        low = " ".join(sql.lower().split())
        if "pulse_ai_audit" in low:
            audit_sql.append(sql)
            if "to_regclass" in low:
                return [("pulse_ai_audit",)]
            if low.startswith("insert into pulse_ai_audit"):
                key = (params[0], params[1], params[2])
                audit_rows[key] = audit_rows.get(key, 0) + 1
                return []
            if low.startswith("select provider,task,status,n from pulse_ai_audit"):
                return [(*k, v) for k, v in audit_rows.items()]
            return []

        eco_sql.append(sql)
        if "from dialogs" in low and "group by stage" in low:
            return []
        if "from dialogs" in low and "group by" in low:
            return []
        if "from dialogs" in low and "searches" in low:
            return [{"searches": 0, "search_hits": 0, "later_cost": 0.0, "later_unpriced": 0,
                     "later_cloud": 0, "later_hits": 0, "after_map_tokens": 0, "after_map_calls": 0}]
        if "from dialogs" in low and "count(*)" in low:
            return [{
                "dialogs": 0, "maps": 0, "interests": 0, "interest_maps": 0,
                "seconds": 0.0, "messages": 0, "tokens": 0, "provider_tokens": 0,
                "estimated_tokens": 0, "cloud_tokens": 0, "map_builds": 0,
                "built_sessions": 0, "repeat_builds": 0, "unopened": 0,
                "without_map_tokens": 0, "finished_cloud": 0, "quoted_cost": 0.0,
                "unpriced": 0, "finished_cost": 0.0, "finished_unpriced": 0,
                "pending_tokens": 0, "over_budget": 0, "calls": 0,
                "cache_hits": 0, "limited": 0, "local_replies": 0, "errors": 0,
            }]
        return []

    class FakePgConn:
        closed = False
        broken = False

        def cursor(self, row_factory=None):
            return FakeEcoCursor([], row_factory=row_factory)

        def execute(self, sql, params=()):
            rows = _run_fake_sql(sql, params)
            return FakeEcoCursor(rows)

        def commit(self):
            pass

        def rollback(self):
            pass

        def close(self):
            pass

    monkeypatch.setattr(cabinet_store, "_postgres", lambda _dsn: FakePgConn())

    report = economy.report(7)
    assert report["dialogs"] == 0
    joined_eco = "\n".join(eco_sql)
    assert "DOUBLE PRECISION" in joined_eco
    assert "BIGINT" in joined_eco
    assert "COALESCE(SUM(" in joined_eco
    assert "::BIGINT" in joined_eco
    # Verify SQLite override PULSE_ECONOMY_DB takes precedence over PULSE_CABINET_POSTGRES
    eco_sqlite = tmp_path / "override.sqlite"
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(eco_sqlite))
    economy.report(7)
    assert eco_sqlite.is_file()

    # Verify ai_audit routes to Postgres when not in test/memory mode
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    monkeypatch.delenv("PULSE_AUDIT_MEMORY", raising=False)
    before_mem = ai_audit._MEMORY.copy()
    ai_audit.record("gigachat", "question", "used")
    assert ai_audit._MEMORY == before_mem
    assert any("ON CONFLICT" in s for s in audit_sql)
    totals = ai_audit.totals()
    assert totals["total"] >= 1
    assert any("SELECT provider,task,status,n FROM pulse_ai_audit" in s for s in audit_sql)

    # Restore PULSE_AUDIT_MEMORY=1 behavior
    monkeypatch.setenv("PULSE_AUDIT_MEMORY", "1")
    ai_audit.record("local", "dialogue", "local")
    assert ai_audit._MEMORY[("local", "dialogue", "local")] == before_mem.get(("local", "dialogue", "local"), 0) + 1


# ---------------------------------------------------------------------------
# Bug 10: /api/v1/voice/transcribe accepts Content-Type params & case
# ---------------------------------------------------------------------------


def test_bug10_voice_transcribe_accepts_content_type_params_and_case(monkeypatch):
    app = FastAPI()
    app.include_router(voice.router)
    monkeypatch.delenv("PULSE_VOICE_ENGINE", raising=False)
    monkeypatch.setattr(voice, "recognize", lambda _pcm: ("ок", "gigaam-v4"))

    pcm = bytes(voice.RATE)
    with TestClient(app) as client:
        r1 = client.post(
            "/api/v1/voice/transcribe",
            headers={"Content-Type": "application/octet-stream; charset=utf-8"},
            content=pcm,
        )
        assert r1.status_code == 200 and r1.json() == {"text": "ок", "engine": "gigaam-v4"}

        r2 = client.post(
            "/api/v1/voice/transcribe",
            headers={"Content-Type": "APPLICATION/OCTET-STREAM"},
            content=pcm,
        )
        assert r2.status_code == 200

        r3 = client.post(
            "/api/v1/voice/transcribe",
            headers={"Content-Type": "text/plain"},
            content=pcm,
        )
        assert r3.status_code == 415


# ---------------------------------------------------------------------------
# Bug 11: PULSE_TIMEZONE support in events.today() & economy.report()
# ---------------------------------------------------------------------------


def test_bug11_timezone_env_var_controls_today_and_economy_report(monkeypatch, tmp_path):
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "tz.sqlite"))
    monkeypatch.delenv("PULSE_TIMEZONE", raising=False)

    # Default UTC+05:00
    assert economy.report(7)["timezone"] == "UTC+05:00"

    # Fixed offset +03:00
    monkeypatch.setenv("PULSE_TIMEZONE", "+03:00")
    assert economy.report(7)["timezone"] == "UTC+03:00"

    # At 2026-12-14 20:30 UTC: +05:00 -> 2026-12-15 01:30, +03:00 -> 2026-12-14 23:30
    class FixedDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            base = datetime(2026, 12, 14, 20, 30, tzinfo=timezone.utc)
            return base.astimezone(tz) if tz else base.replace(tzinfo=None)

    monkeypatch.setattr(events, "datetime", FixedDateTime)
    monkeypatch.delenv("PULSE_TIMEZONE", raising=False)
    assert events.today() == date(2026, 12, 15)

    monkeypatch.setenv("PULSE_TIMEZONE", "+03:00")
    assert events.today() == date(2026, 12, 14)

    # Daily grouping in economy.report respects PULSE_TIMEZONE
    ts = datetime(2026, 12, 14, 20, 30, tzinfo=timezone.utc).timestamp()
    monkeypatch.setattr(time, "time", lambda: ts + 60)
    with economy.tx() as db:
        sid = economy.session_id(str(uuid.uuid4()))
        db.execute(
            "INSERT INTO dialogs (sid, org, began, last, stage, spent) VALUES (?, ?, ?, ?, 1, 42)",
            (sid, economy.partner(), ts, ts + 10),
        )
    monkeypatch.setenv("PULSE_TIMEZONE", "+03:00")
    assert economy.report(7)["daily"][0]["date"] == "2026-12-14"
    monkeypatch.delenv("PULSE_TIMEZONE", raising=False)
    assert economy.report(7)["daily"][0]["date"] == "2026-12-15"


# ---------------------------------------------------------------------------
# Bug 12: sber_events.json updated to future 2027 dates
# ---------------------------------------------------------------------------


def test_bug12_sber_events_updated_to_future_2027_dates(monkeypatch):
    monkeypatch.delenv("PULSE_EVENTS_PATH", raising=False)
    raw = json.loads((BACKEND_DIR / "sber_events.json").read_text(encoding="utf-8"))
    assert len(raw) == 5
    for item in raw:
        assert item["start"] > "2026-12-14"
        assert item["start"].startswith("2027-")
        assert item["start"] < item["end"]
        assert item["url"].startswith("https://student.sber.ru/")

    upcoming = events.schedule(date(2026, 12, 14))
    assert len(upcoming) == 5
    first = events.nearest(date(2026, 12, 14))
    assert first is not None and first["id"] == "ml-consult" and first["start"].startswith("2027-")
