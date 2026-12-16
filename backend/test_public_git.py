"""Synthetic HTTP only. Every test replaces the network transport."""
import base64
import ssl
import time

from fastapi import HTTPException
import httpx
import pytest

import public_git as git


_SHA = "af" * 20
_META = {"name": "demo", "full_name": "alice/demo", "description": "Практика", "private": False,
         "fork": False, "language": "Python", "updated_at": "2025-01-01T10:00:00Z", "default_branch": "main"}
_LAB = {"path": "demo", "path_with_namespace": "alice/demo", "visibility": "public",
        "last_activity_at": "2026-03-01T10:20:30Z", "forked_from_project": {"id": 21}}


def blob(path, mode="100644"):
    return {"path": path, "type": "blob", "mode": mode, "sha": _SHA, "id": _SHA}


def doc(text):
    return {"sha": _SHA, "encoding": "base64", "content": base64.encodebytes(text.encode()).decode()}


def html(text):
    return httpx.Response(200, text=text, headers={"content-type": "text/html;charset=utf-8"})


@pytest.fixture(autouse=True)
def remote(monkeypatch):
    calls, responses = [], []
    original = httpx.Client

    def handle(request):
        assert request.method == "GET" and request.url.scheme == "https"
        assert not {"authorization", "cookie", "proxy-authorization", "private-token"} & set(request.headers)
        assert request.headers["accept-encoding"] == "identity"
        if request.url.host == "api.gitverse.ru":
            assert request.headers["accept"] == "application/vnd.gitverse.object+json;version=1"
        assert max(request.extensions["timeout"].values()) <= 4
        calls.append(str(request.url))
        value = responses.pop(0)
        if isinstance(value, Exception):
            raise value
        if isinstance(value, httpx.Response):
            return value
        return httpx.Response(200, json=value, headers={"set-cookie": "tracking=unused; Path=/"})

    def create(**kwargs):
        assert kwargs["trust_env"] is kwargs["follow_redirects"] is False
        return original(transport=httpx.MockTransport(handle), **kwargs)

    monkeypatch.setattr(git.httpx, "Client", create)
    return calls, responses


@pytest.mark.parametrize("url", [
    "https://github.com.evil.example/alice", "https://github.com@evil.example/alice",
    "https://user:pass@github.com/alice", "http://gitlab.com/alice", "//github.com/alice",
    "gitverse.ru:443/alice", "https://gitlab.com/alice/%2Ftest", "github.com/alice/..",
    "github.com/../demo", "github.com/alice/demo#readme", "github.com/alice?access_token=hidden",
    "github.com/alice/demo?tab=repositories", "gitlab.com/alice/group/project", "github.com/alice/.git",
    "gitverse.ru/api/users", "github.com/alice\\test", "github.com/alice//demo",
    "github.com/alice\nX-Origin: test", "gıthub.com/alice", "file:///test", "", None,
])
def test_invalid_urls_never_touch_network(remote, url):
    with pytest.raises(HTTPException) as exc:
        git.list_projects(url)
    assert exc.value.status_code == 422 and not remote[0]


def test_profile_and_direct_input():
    assert git.parse_url(" HTTPS://WWW.GitHub.com/Alice/?tab=repositories ") == ("github.com", "Alice", "")
    assert git.parse_url("gitverse.ru/test.one/my_app.git/") == ("gitverse.ru", "test.one", "my_app")
    assert git.parse_url("gitlab.com/Team-1/hello.world") == ("gitlab.com", "Team-1", "hello.world")
    with pytest.raises(HTTPException, match="проект"):
        git.inspect_project("github.com/alice")


def test_github_owned_recent_with_forks(remote):
    calls, responses = remote
    responses.append([{**_META, "name": f"p{i}", "full_name": f"Alice/p{i}", "fork": i == 0,
                       "html_url": "https://unrelated.example"} for i in range(15)])
    result = git.list_projects("github.com/alice")
    assert len(result) == 12 and result[0]["fork"] and not result[1]["fork"]
    assert result[0]["url"] == "https://github.com/Alice/p0"
    assert calls == ["https://api.github.com/users/alice/repos?sort=updated&direction=desc&per_page=12"]


@pytest.mark.parametrize("host,meta", [
    ("github.com", {**_META, "private": True}), ("github.com", {**_META, "private": None}),
    ("github.com", {**_META, "visibility": "internal"}), ("github.com", {**_META, "fork": "false"}),
    ("github.com", {**_META, "full_name": "other/demo"}),
    ("github.com", {**_META, "full_name": "alice/wrong", "name": "wrong"}),
    ("gitlab.com", {**_LAB, "visibility": "private"}), ("gitlab.com", {**_LAB, "visibility": None}),
    ("gitverse.ru", {**_META, "private": True}),
])
def test_project_identity_and_public_access_checked_before_tree(remote, host, meta):
    calls, responses = remote
    responses.append(meta)
    with pytest.raises(HTTPException) as exc:
        git.inspect_project(host + "/alice/demo")
    assert exc.value.status_code == 502 and len(calls) == 1


def test_github_tree_excludes_unsafe_paths_and_reads_only_readme_blob(remote):
    calls, responses = remote
    allowed = ["src/service.py", "tests/test_service.py", ".github/workflows/test.yml", "requirements.txt", "README.md"]
    skip = [".env", "web/.env.local", "src/credentials.json", "secret.json", ".ssh/id_rsa", "key.pem",
            "apps/node_modules/demo.js", "vendor/a.php", "backend/.venv/a.py", "build/code.js",
            "../escape", "/test", "path\nbreak", "cert.p12", ".aws/config", "private_key"]
    tree = [blob(path) for path in allowed + skip] + [blob("link", "120000"), {"type": "tree", "path": "src"}]
    responses.extend([{**_META, "default_branch": "release/one"}, {"tree": tree, "truncated": False},
                      doc("# Пример\nPython и SQL\npassword=unsafe\nmail@example.org\n<script>js</script>\n"
                          "~~~sh\nsensitive example\n~~~\nhttps://other.example/x\nРабота с таблицами")])
    result = git.inspect_project("https://github.com/alice/demo.git")
    assert result == {"url": "https://github.com/alice/demo", "name": "demo", "description": "Практика",
                      "language": "Python", "updated": _META["updated_at"], "fork": False,
                      "files": allowed, "truncated": False, "readme": "Пример Python и SQL Работа с таблицами"}
    base = "https://api.github.com/repos/alice/demo"
    assert calls == [base, base + "/git/trees/release%2Fone?recursive=true", base + "/git/blobs/" + _SHA]


def test_large_tree_keeps_tests_ci_and_source_and_ignores_executable_readme(remote):
    calls, responses = remote
    important = ["tests/unit.py", "src/main.py", ".github/workflows/ci.yml", "package.json"]
    tree = [blob(f"assets/{i}.png") for i in range(800)] + [blob(path) for path in important]
    responses.extend([_META, {"tree": tree + [blob("README.md", "100755"), blob("README.py")]}])
    project = git.inspect_project("github.com/alice/demo")
    assert project["truncated"] and len(project["files"]) == 400
    assert set(important) <= set(project["files"]) and not project["readme"] and len(calls) == 2


def test_gitlab_public_personal_list_and_paged_tree(remote):
    calls, responses = remote
    responses.extend([[_LAB], _LAB, [blob(f"src/{i}.ts") for i in range(100)], [blob("README"), blob("spec/unit.ts")],
                      {"Python": 29.5, "TypeScript": 70.5}, doc("Пример на TypeScript")])
    assert git.list_projects("gitlab.com/alice")[0]["fork"]
    project = git.inspect_project("gitlab.com/alice/demo")
    assert project["language"] == "TypeScript" and project["updated"] == _LAB["last_activity_at"]
    assert project["readme"] == "Пример на TypeScript" and not project["truncated"] and len(project["files"]) == 102
    base = "https://gitlab.com/api/v4/projects/alice%2Fdemo"
    assert calls == ["https://gitlab.com/api/v4/users/alice/projects?visibility=public&order_by=last_activity_at&sort=desc&per_page=12",
                     base, base + "/repository/tree?recursive=true&per_page=100&page=1",
                     base + "/repository/tree?recursive=true&per_page=100&page=2",
                     base + "/languages", base + "/repository/blobs/" + _SHA]


def test_gitlab_page_cap_and_missing_optional_fields(remote):
    calls, responses = remote
    tree = [[blob(f"src/{page}_{i}.py") for i in range(100)] for page in range(3)]
    tree[0][0] = blob("README.md")
    responses.extend([_LAB, *tree, httpx.Response(403), {**doc("old"), "sha": "dd" * 20}])
    project = git.inspect_project("gitlab.com/alice/demo")
    assert project["truncated"] and len(project["files"]) == 300
    assert project["language"] == project["readme"] == "" and len(calls) == 6


def test_invalid_branch_rejected_before_fetching_tree(remote):
    calls, responses = remote
    responses.append({**_META, "default_branch": "release/../test"})
    with pytest.raises(HTTPException):
        git.inspect_project("github.com/alice/demo")
    assert len(calls) == 1


def test_gitverse_api_and_html_fallback(remote):
    calls, responses = remote
    responses.extend([[_META], _META, {"tree": [blob("README.md")], "truncated": True}, doc("Обзор")])
    assert git.list_projects("gitverse.ru/alice")[0]["name"] == "demo"
    project = git.inspect_project("gitverse.ru/alice/demo")
    assert project["readme"] == "Обзор" and project["truncated"]
    assert calls[-1] == "https://api.gitverse.ru/repos/alice/demo/contents/README.md"
    page = """<title>alice/demo: Demo | Gitverse</title><b>Публичный</b><span>Форк от</span>
        <tr><td><a href="/alice/demo/content/main/package.json">package.json</a></td></tr>
        <tr><td><a href="/alice/demo/content/main/.env">hidden</a></td></tr>
        <article><tr><a href="/alice/demo/content/main/false.py">fake</a></tr></article>
        <a href="https://other.example/demo/content/main/file.js">out</a>"""
    responses.extend([httpx.Response(401), html('<link rel="canonical" href="https://gitverse.ru/alice">'
                      '<a href="/other/demo">other</a><a href="/alice/demo">demo</a>'), html(page),
                      httpx.Response(403), html(page)])
    assert git.list_projects("gitverse.ru/alice")[0]["fork"]
    project = git.inspect_project("gitverse.ru/alice/demo")
    assert project["files"] == ["package.json"] and project["truncated"] and not project["readme"]
    assert calls[-3:] == ["https://gitverse.ru/alice/demo", "https://api.gitverse.ru/repos/alice/demo",
                         "https://gitverse.ru/alice/demo"]


def test_gitverse_never_invents_files_from_a_login_page(remote):
    calls, responses = remote
    responses.extend([httpx.Response(401), html("<title>Войти</title><script>Публичный</script>")])
    with pytest.raises(HTTPException, match="GitVerse"):
        git.inspect_project("gitverse.ru/alice/demo")
    assert len(calls) == 2


def test_gitverse_certificate_fallback_to_verified_web_metadata(remote):
    calls, responses = remote
    failure = httpx.ConnectError("TLS")
    failure.__cause__ = ssl.SSLCertVerificationError("untrusted")
    profile = """<title>alice</title><a href="/alice/demo">demo</a><div>Публичный</div>
        <a href="/other/demo">other</a><div>Публичный</div><a href="/alice/restricted">other</a>"""
    page = """<title>alice/demo | Gitverse</title><div class="odd:bg-bg-tertiary border-bd-primary">
        <div><a class="truncate" href="/alice/demo/content/main/requirements.txt">requirements.txt</a></div>
        </div><a class="truncate" href="/alice/demo/content/main/fake.js">ignore</a>"""
    responses.extend([failure, html(profile), httpx.ConnectError("[SSL: CERTIFICATE_VERIFY_FAILED]"), html(page + " "*800_000)])
    result = git.list_projects("gitverse.ru/alice")
    assert [row["name"] for row in result] == ["demo"]
    project = git.inspect_project(result[0]["url"])
    assert project["files"] == ["requirements.txt"] and project["truncated"]
    assert calls[1::2] == ["https://gitverse.ru/alice", "https://gitverse.ru/alice/demo"]


def test_no_fallback_to_an_untrusted_web_host_or_other_api(remote):
    calls, responses = remote
    responses.extend([httpx.ConnectError("CERTIFICATE_VERIFY_FAILED") for _ in range(3)])
    for host in ("gitverse.ru", "github.com"):
        with pytest.raises(HTTPException) as exc:
            git.list_projects(host + "/alice")
        assert exc.value.status_code == 502
    assert len(calls) == 3


@pytest.mark.parametrize("failure,code", [
    (httpx.Response(301, headers={"location": "https://other.example"}), 502),
    (httpx.Response(429), 429), (httpx.Response(404), 404),
    (httpx.Response(503, text="hidden"), 502), (httpx.ReadTimeout("hidden"), 504),
    (httpx.ConnectError("hidden"), 502), (html("hidden"), 502),
    (httpx.Response(200, json=["x" * 330_000]), 413),
    (httpx.Response(200, content=b"hidden", headers={"content-type": "application/json"}), 502),
])
def test_bounded_failures_no_remote_details_or_redirects(remote, failure, code):
    calls, responses = remote
    responses.append(failure)
    with pytest.raises(HTTPException) as exc:
        git.list_projects("github.com/alice")
    assert exc.value.status_code == code and "hidden" not in exc.value.detail and len(calls) == 1


def test_total_request_and_time_limits(remote):
    calls, responses = remote
    responses.extend([[]] * 6)
    with git._client() as client:
        reader = git._Reader(client, "github.com")
        for _ in range(6):
            reader.get("/users/alice/repos")
        with pytest.raises(HTTPException, match="не успела"):
            reader.get("/users/alice/repos")
        reader = git._Reader(client, "github.com")
        reader.deadline = time.monotonic() - 1
        with pytest.raises(HTTPException, match="не успела"):
            reader.get("/users/alice/repos")
    assert len(calls) == 6
