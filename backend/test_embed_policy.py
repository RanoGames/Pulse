"""Use a disposable built page and explicitly configured fixture domains."""
import pytest
from fastapi.testclient import TestClient

import main


@pytest.mark.parametrize("path,parents,allow", [
    ("/embed", ["https://campus.example"], True),
    ("/embed", [], False),
    ("/embed", ["https://unlisted.example"], False),
    ("/embed", ["https://campus.example", "https://campus.example"], False),
    ("/embed", ["https://*.example"], False),
    ("/embed", ["https://campus.example:99999"], False),
    ("/hr", ["https://campus.example"], False),
    ("/admin", ["https://campus.example"], False),
    ("/", ["https://campus.example"], False),
])
def test_html_frame_ancestors(path, parents, allow, tmp_path, monkeypatch):
    (tmp_path/"index.html").write_text("<html></html>", encoding="utf-8")
    monkeypatch.setattr(main, "DIST", tmp_path)
    monkeypatch.setenv("PULSE_EMBED_ORIGINS",
                       "https://campus.example,https://other.example,https://*.example,https://campus.example:99999")
    with TestClient(main.app) as client:
        response = client.get(path, params=[("origin", origin) for origin in parents])
    assert response.status_code == 200
    expected = "frame-ancestors 'self'" + (" https://campus.example" if allow else "")
    assert response.headers["Content-Security-Policy"] == expected
