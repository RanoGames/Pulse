from threading import BoundedSemaphore

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import voice

app = FastAPI()
app.include_router(voice.router)
path = "/api/v1/voice/transcribe"
pcm = bytes(voice.RATE)
headers = {"Content-Type": "application/octet-stream"}


def test_off_switch_disables_both_routes(monkeypatch):
    monkeypatch.setenv("PULSE_VOICE_ENGINE", "off")
    monkeypatch.setattr(voice, "recognize", lambda _: pytest.fail("No inference while disabled"))
    with TestClient(app) as client:
        assert not client.get("/api/v1/voice/status").json()["available"]
        assert client.post(path, headers=headers, content=pcm).status_code == 503


def test_server_voice_limits_and_release(monkeypatch):
    monkeypatch.delenv("PULSE_VOICE_ENGINE", raising=False)
    monkeypatch.setattr(voice, "recognize", lambda raw: ("текст", "gigaam-v4"))
    monkeypatch.setattr(voice, "_uploads", BoundedSemaphore(1))
    with TestClient(app) as client:
        with voice._uploads:
            response = client.post(path, headers=headers, content=pcm)
            assert response.status_code == 429 and response.headers["Retry-After"] == "3"
        assert client.post(path, headers=headers, content=b"").status_code == 422
        assert client.post(path, headers=headers, content=bytes(voice.MAX_BYTES+2)).status_code == 413
        response = client.post(path, headers=headers, content=pcm)
        assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
        assert response.json() == {"text": "текст", "engine": "gigaam-v4"}


@pytest.mark.parametrize(("value","expected"),[("1",1),("0",1),("50",3),("invalid",2)])
def test_cpu_bound(monkeypatch,value,expected):
    monkeypatch.setenv("PULSE_VOICE_THREADS",value)
    assert voice._threads()==expected


def test_split_weights_checked_before_use(monkeypatch,tmp_path):
    from hashlib import sha256
    name="model.int8.onnx"
    monkeypatch.setattr(voice,"GIGA",tmp_path)
    monkeypatch.setenv("PULSE_VOICE_CACHE",str(tmp_path/"cache"))
    monkeypatch.setitem(voice.GIGA_HASHES,name,sha256(b"abcd").hexdigest())
    for i,chunk in enumerate([b"a",b"b",b"c",b"d"],1):
        (tmp_path/f"{name}.part{i}").write_bytes(chunk)
    weights=voice._giga_weights()
    assert weights.read_bytes()==b"abcd"
    weights.write_bytes(b"damaged")
    assert voice._giga_weights().read_bytes()==b"abcd"
    weights.write_bytes(b"damaged")
    (tmp_path/f"{name}.part3").write_bytes(b"wrong")
    with pytest.raises(ValueError):
        voice._giga_weights()
