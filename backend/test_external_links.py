"""Regression checks for student and partner URLs. No external requests."""
from datetime import date

from fastapi import HTTPException
import pytest

import events
import hr_catalog
import opportunities
import portfolio


ARTICLE = {"kind": "article", "title": "Проект", "description": "Практика по SQL"}


@pytest.mark.parametrize("url", [
    "javascript:void(0)", "data:text/plain,abc", "//example.org/work", "http://example.org/work",
    "https://@example.org/", "https://a:b@example.org", "https://example.org:70000/",
    "https://example.org\\path", "https://example.org/\tpath", "https://example.org/\u202epath",
    "https://example.org%2fother/path",
])
def test_sources_reject_unsafe_links(url):
    with pytest.raises(HTTPException) as hr:
        hr_catalog.clean(hr_catalog.Publication(**ARTICLE, url=url))
    with pytest.raises(HTTPException) as student:
        portfolio.checked_link(url)
    assert hr.value.status_code == student.value.status_code == 422
    with pytest.raises(ValueError):
        opportunities._clean({**ARTICLE, "kind": "course", "id": "test", "url": url,
                              "deadline": events.today().isoformat()})


def test_links_preserve_expected_catalogue_sources(monkeypatch, tmp_path):
    source = "https://пример.рф:443/events/?page=1#here"
    assert hr_catalog.clean(hr_catalog.Publication(**ARTICLE, url=source))["url"] == source
    for domain in ("github.com", "gitverse.ru", "gitlab.com"):
        url = f"https://{domain}/user/repo"
        assert portfolio.checked_link(url) == url
        for suffix in ("/../private", "/./", "?", "#", "?key=dummy"):
            with pytest.raises(HTTPException):
                portfolio.checked_link(url + suffix)
    event = dict(ARTICLE, source="Партнёр", start="2027-01-01", end="2027-01-02")
    monkeypatch.setenv("PULSE_EVENTS_PATH", str(tmp_path / "empty.json"))
    monkeypatch.setattr(events, "event_rows", lambda db: [
        dict(event, id="bad", url="https://@example.org/work"),
        dict(event, id="ok", url=source),
    ])
    assert [row["url"] for row in events.schedule(on=date(2027, 1, 1))] == [source]
