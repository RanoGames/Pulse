"""Verify the actual dispatch boundary using only synthetic model transports."""
import asyncio
from contextlib import contextmanager
import time
import uuid

from fastapi import HTTPException
import httpx
import pytest

from coach import Coach
import economy
import gigachat
from interview import Interview, Question
import site_stats

IP = "192.0.2.74"


@contextmanager
def turn(event):
    current = economy.Turn(str(uuid.uuid4()), event, time.time())
    token = economy.current.set(current)
    path = next(k for k, v in economy.ENDPOINTS.items() if v == event)
    site = site_stats.current.set(site_stats.Call(IP, path))
    try:
        yield current
    finally:
        site_stats.current.reset(site)
        economy.current.reset(token)


@pytest.fixture
def transport(monkeypatch, tmp_path):
    monkeypatch.setenv("PULSE_ECONOMY_DB", str(tmp_path / "ledger.sqlite"))
    monkeypatch.setenv("PULSE_SESSION_TOKEN_LIMIT", "8000")
    monkeypatch.setenv("PULSE_CACHE_TTL", "300")
    monkeypatch.setenv("GIGACHAT_CREDENTIALS", "")
    monkeypatch.setenv("GIGACHAT_ACCESS_TOKEN", "synthetic")
    monkeypatch.setenv("GIGACHAT_SCOPE", "GIGACHAT_API_PERS")
    monkeypatch.delenv("GIGACHAT_LOCAL_ADDRESS", raising=False)
    monkeypatch.delenv("GIGACHAT_CA_BUNDLE", raising=False)
    monkeypatch.setenv("PULSE_LLAMA_URL", "http://127.0.0.1:8123")
    monkeypatch.setattr(economy, "responses", economy.Cache(8))
    checks, sent = [], []
    gate = site_stats.admit_ai

    async def admit():
        checks.append(True)
        return await gate()

    def handle(request):
        sent.append(str(request.url))
        return httpx.Response(200, json={"content":"1", "usage":{"total_tokens":12},
            "choices":[{"message":{"content":"1"}, "finish_reason":"stop"}]})

    monkeypatch.setattr(site_stats, "admit_ai", admit)
    client = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(handle), **kw))
    provider = gigachat.GigaChat()
    monkeypatch.setenv("GIGACHAT_ACCESS_TOKEN", "")
    return Coach(provider), Coach(gigachat.GigaChat()), checks, sent


def test_both_transports_require_admission_and_refund_unused_budget(transport):
    cloud, local, checks, sent = transport

    async def run():
        for i in range(7):
            with turn("rehearse") as current:
                model = cloud if i % 2 == 0 else local
                assert await model._generate("test", "example") == ("1" if i < 5 else None)
                assert current.calls == int(i < 5)

    asyncio.run(run())
    assert len(checks) == 7
    assert site_stats._remaining(IP) == 0
    assert sent == [gigachat.CHAT, "http://127.0.0.1:8123/completion"] * 2 + [gigachat.CHAT]
    with economy.tx(write=False) as db:
        assert db.execute("SELECT COUNT(*) FROM pending_calls").fetchone()[0] == 0
        assert tuple(db.execute("SELECT SUM(calls),SUM(tokens) FROM model_hours").fetchone()) == (5,60)
        assert tuple(db.execute("SELECT SUM(later_calls),SUM(later_tokens) FROM dialogs").fetchone()) == (5,60)


def test_git_review_batches_use_provider_tokens_but_no_chat_messages(transport):
    cloud, local, checks, sent = transport

    async def run():
        for remaining, model in ((5, cloud), (0, local)):
            if remaining == 0:
                for _ in range(5):
                    site_stats._reserve(IP)
            with turn("git_review") as current:
                for _ in range(3):
                    assert await model._generate("test", "example") == "1"
                assert await model._generate("test", "extra") is None
                assert current.calls == 3
                assert site_stats.current.get().remaining is None
            assert site_stats._remaining(IP) == remaining

    asyncio.run(run())
    assert len(checks) == 8
    assert sent == [gigachat.CHAT] * 3 + ["http://127.0.0.1:8123/completion"] * 3
    with economy.tx(write=False) as db:
        assert db.execute("SELECT COUNT(*) FROM pending_calls").fetchone()[0] == 0
        assert tuple(db.execute("SELECT SUM(calls),SUM(tokens) FROM model_hours").fetchone()) == (6,72)


def test_exception_releases_dialog_reservation(transport):
    cloud, local, _, sent = transport
    for _ in range(5):
        site_stats._reserve(IP)
    for model in (cloud, local):
        with turn("ask") as current, pytest.raises(HTTPException) as error:
            with economy.tx() as db:
                economy._insert(db, economy.Turn(current.sid, "interview", current.started))
            asyncio.run(model.discuss({"режим":"direct","текст вопроса":"Как составить резюме?"}))
        assert error.value.status_code == 429
        assert current.calls == 0 and current.limited == 1
    assert not sent
    with economy.tx(write=False) as db:
        assert db.execute("SELECT COUNT(*) FROM pending_calls").fetchone()[0] == 0
        assert tuple(db.execute("SELECT SUM(calls),SUM(pending),SUM(spent) FROM dialogs").fetchone()) == (0,0,0)


def test_no_background_generation_cache_charge_or_automatic_retries(transport):
    cloud, local, checks, sent = transport

    async def run():
        q = Question(id="experience", text="Что умеешь?", examples=["Учебный проект"])
        with turn("interview"):
            assert await cloud.provider.rewrite(Interview(), q) is None
            assert not await local.ask(Interview(), q)
        for event in ("plan","adjust"):
            with turn(event):
                assert await cloud.choose("Материал", [], {}, 1, purpose="steps") is None
        assert not checks and not sent
        for i in range(2):
            with turn("hr_draft") as current:
                assert await cloud.choose("Текст", [], {}, 1, purpose="hr_draft") == [0]
                assert current.hits == i
        assert len(checks) == len(sent) == 1
        with turn("ask"):
            # The synthetic model returns an invalid one-character reply.
            assert await cloud.discuss({"режим":"direct","текст вопроса":"Как составить резюме?"}) is None
        assert len(checks) == len(sent) == 2
        assert site_stats._remaining(IP) == 3

    asyncio.run(run())
