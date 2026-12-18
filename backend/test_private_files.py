"""Only files from the declared build can be served by the SPA route."""
from fastapi.testclient import TestClient

import main


def test_private_files_never_served_even_when_present(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DIST", tmp_path.resolve())
    (tmp_path/"index.html").write_text("spa")
    (tmp_path/"assets").mkdir()
    (tmp_path/"assets/main-A_93az-0.js").write_text("app")
    (tmp_path/"demo").mkdir()
    (tmp_path/"demo/technical.csv").write_text("demo")
    with TestClient(main.app) as client:
        for path in (".htaccess", ".htpasswd", ".env", ".git/config", "backup/visits.sql.gz",
                     "assets/report.json", "visits.csv", "stats/visits", "db/PG_VERSION", "access.log",
                     "counter", "pulse.db", "pulse.sqlite3-wal", "backend/site_stats.py", "config.js",
                     "assets/main-A_93az-0.js.map", "demo/private.pdf"):
            item = tmp_path/path
            item.parent.mkdir(parents=True, exist_ok=True)
            item.write_text("private")
            for method in ("GET", "HEAD"):
                response = client.request(method, "/"+path)
                assert response.status_code == 404 and b"private" not in response.content
        for path in ("", "profile", "hr", "assets/main-A_93az-0.js", "demo/technical.csv"):
            assert client.get("/"+path).status_code == 200
