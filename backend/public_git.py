"""Anonymous portfolio metadata. Never follow URLs supplied by a repository or an API."""
import base64
from html.parser import HTMLParser
import json
import re
import ssl
import time
import unicodedata
from urllib.parse import quote

from fastapi import HTTPException
import httpx


_HUB, _LAB, _VERSE = "github.com", "gitlab.com", "gitverse.ru"
_BASE = {_HUB: "https://api.github.com", _LAB: "https://gitlab.com/api/v4", _VERSE: "https://api.gitverse.ru"}
_ACCEPT = {_HUB: "application/vnd.github+json", _LAB: "application/json",
           _VERSE: "application/vnd.gitverse.object+json;version=1"}
_URL = re.compile(r"(?:https://)?(?:www\.)?(github\.com|gitlab\.com|gitverse\.ru)/"
                  r"([a-z0-9][a-z0-9_.-]{0,99})(?:/([a-z0-9_.-]{1,104}))?/?(\?tab=repositories)?", re.I | re.ASCII)
_BAD_URL = "Вставь ссылку на профиль или проект GitHub, GitLab или GitVerse без дополнительных параметров."
_BAD_DATA = "Площадка не подтвердила данные открытого проекта. Проверь ссылку и доступ."
_TIMEOUT = "Площадка не успела ответить. Попробуй позже."
_MAX_FILES = 400
_README = re.compile(r"README(?:\.(?:md|txt|rst|markdown))?", re.I | re.ASCII)
_IGNORE = set(("node_modules vendor .git .venv venv .tox __pycache__ .next dist build coverage target .cache "
               ".gradle .idea .nuxt .yarn .pnpm-store .aws .ssh .gnupg .npmrc .netrc .pypirc .docker "
               ".kube .config id_rsa id_dsa id_ed25519 id_ecdsa").split())
_SENSITIVE_PATH = re.compile(r"(?:^|[./_-])(?:env(?:rc)?|dotenv|secrets?|credentials?|passwords?|tokens?|"
                             r"(?:private|api)[-_]?keys?|keystore|auth\.json|service[-_]?account|vault|"
                             r"id_(?:rsa|dsa|ed25519|ecdsa))(?:$|[./_-])"
                             r"|\.(?:pem|pfx|p12|key|crt|cer|jks|kdbx|ovpn|sqlite3?|db|bak|pyc|pyo|class|map|min\.js)$")
_SENSITIVE_TEXT = re.compile(r"[<>@]|://|www\.|(?:data|javascript|mailto):|\.env|(?:private|api)[ _-]?key|"
                             r"парол|секрет|токен|password|passwd|secret|token|credential|bearer|authorization|"
                             r"\b(?:akia|asia)[a-z0-9]{16}\b|[a-z0-9_+/=-]{24,}|(?:\d[ ()+.-]*){10}", re.I)


def parse_url(url: str) -> tuple[str, str, str]:
    match = _URL.fullmatch(url.strip()) if isinstance(url, str) and len(url) <= 300 else None
    if not match:
        raise HTTPException(422, _BAD_URL)
    host, owner, repo, tab = match.groups("")
    host = host.lower()
    if repo.lower().endswith(".git"):
        repo = repo[:-4]
        if not repo:
            raise HTTPException(422, _BAD_URL)
    if (".." in owner + "/" + repo or owner.endswith(".") or repo.endswith(".") or len(repo) > 100
            or repo.lower().endswith(".git") or (tab and repo)
            or (host == _VERSE and owner.lower() in {"api", "login", "logout", "auth", "settings", "docs", "blog"})):
        raise HTTPException(422, _BAD_URL)
    return host, owner, repo


class _VerseCertificateError(HTTPException):
    """Only the GitVerse API host may fall back to its independently verified web host."""


def _certificate_error(error):
    while error:
        if isinstance(error, ssl.SSLCertVerificationError) or "CERTIFICATE_VERIFY_FAILED" in str(error):
            return True
        error = error.__cause__
    return False


class _Reader:
    """One bounded operation. The caller also sets a wall-clock timeout around the worker."""

    def __init__(self, client, host):
        self.client, self.host = client, host
        self.deadline = time.monotonic() + 10
        self.requests = 0

    def get(self, path, *, limit=320_000, html=False):
        self.requests += 1
        remaining = self.deadline - time.monotonic()
        if remaining <= 0 or self.requests > 6:
            raise HTTPException(504, _TIMEOUT)
        base = "https://gitverse.ru" if html else _BASE[self.host]
        headers = {"Accept": "text/html" if html else _ACCEPT[self.host],
                   "Accept-Encoding": "identity", "User-Agent": "Pulse-Portfolio"}
        self.client.cookies.clear()
        try:
            with self.client.stream("GET", base + path, headers=headers, timeout=min(4, remaining)) as response:
                status = response.status_code
                if status == 429 or (status == 403 and response.headers.get("x-ratelimit-remaining") == "0"):
                    raise HTTPException(429, "Площадка ограничила число запросов. Попробуй позже.")
                if status in (401, 403, 404) or (status == 405 and self.host == _VERSE):
                    raise HTTPException(404, "Открытый профиль или проект не найден. Проверь ссылку и доступ.")
                if status == 409:
                    raise HTTPException(422, "Не удалось получить файлы. Проверь, что в проекте есть коммиты.")
                if status != 200:
                    raise HTTPException(502, "Не удалось получить ответ площадки. Проверь прямую ссылку или повтори позже.")
                kind = response.headers.get("content-type", "").split(";")[0].strip().lower()
                valid_type = kind == "text/html" if html else kind == "application/json" or kind.endswith("+json")
                if response.headers.get("content-encoding", "identity").lower() != "identity" or not valid_type:
                    raise HTTPException(502, _BAD_DATA)
                raw = bytearray()
                for chunk in response.iter_bytes():
                    if time.monotonic() >= self.deadline:
                        raise HTTPException(504, _TIMEOUT)
                    if html and len(raw) + len(chunk) >= limit:
                        # The server appends scripts and serialized state. Only use
                        # complete visible elements found in the bounded prefix.
                        raw.extend(chunk[:limit - len(raw)])
                        break
                    if len(raw) + len(chunk) > limit:
                        raise HTTPException(413, "Слишком много данных для быстрой проверки. Выбери проект поменьше.")
                    raw.extend(chunk)
                text = raw.decode("utf-8-sig", "replace" if html else "strict")
                return text if html else json.loads(text)
        except httpx.TimeoutException:
            raise HTTPException(504, _TIMEOUT) from None
        except httpx.ConnectError as error:
            if self.host == _VERSE and not html and _certificate_error(error):
                raise _VerseCertificateError(502, "Не удалось проверить сертификат API GitVerse.") from None
            raise HTTPException(502, _BAD_DATA) from None
        except (httpx.HTTPError, ValueError, RecursionError):
            raise HTTPException(502, _BAD_DATA) from None


def _client():
    return httpx.Client(trust_env=False, follow_redirects=False, auth=None)


def _text(value, limit):
    """Plain excerpt for display and keyword matching only. Discard code blocks and contact/secret lines."""
    if not isinstance(value, str) or "PRIVATE KEY" in value.upper() or "\0" in value:
        return ""
    result, fenced = [], False
    for line in value[:8000].splitlines():
        if line.strip().startswith(("~~~", "```")):
            fenced = not fenced
        elif not fenced and not line.startswith(("    ", "\t")) and not _SENSITIVE_TEXT.search(line):
            result.append("".join(c for c in line if not unicodedata.category(c).startswith("C")).strip(" #*"))
    return " ".join(" ".join(result).split())[:limit]


def _project(host, owner, data, expected=""):
    if not isinstance(data, dict):
        raise HTTPException(502, _BAD_DATA)
    lab = host == _LAB
    name = data.get("path" if lab else "name")
    full = data.get("path_with_namespace" if lab else "full_name")
    # GitLab's anonymous user list can omit visibility. It only returns public projects,
    # and is explicitly filtered to public. Require explicit proof on every project detail.
    if (data.get("visibility", "public") != "public" or data.get("private", False) is not False
            or (lab and expected and data.get("visibility") != "public")
            or (not lab and (data.get("private") is not False or type(data.get("fork")) is not bool))
            or not isinstance(full, str) or not isinstance(name, str) or not name
            or full.lower() != f"{owner}/{name}".lower() or (expected and expected.lower() != name.lower())):
        raise HTTPException(502, _BAD_DATA)
    url = f"https://{host}/{full}"
    if parse_url(url)[2] != name:
        raise HTTPException(502, _BAD_DATA)
    updated = data.get("last_activity_at" if lab else "updated_at")
    return {"url": url, "name": name, "description": _text(data.get("description"), 260),
            "language": _text(data.get("language"), 40),
            "updated": updated if isinstance(updated, str) and re.fullmatch(r"[0-9T:Z.+-]{10,35}", updated) else "",
            "fork": bool(data.get("forked_from_project")) if lab else data["fork"]}


def list_projects(url: str) -> list[dict]:
    host, owner, repo = parse_url(url)
    with _client() as client:
        reader = _Reader(client, host)
        if repo:
            return [_details(reader, owner, repo, inspect=False)]
        if host == _LAB:
            path = f"/users/{owner}/projects?visibility=public&order_by=last_activity_at&sort=desc&per_page=12"
        else:
            path = f"/users/{owner}/repos?sort=updated&direction=desc&per_page=12"
        try:
            rows = reader.get(path)
        except HTTPException as error:
            if host != _VERSE or (error.status_code != 404 and not isinstance(error, _VerseCertificateError)):
                raise
            return _verse_profile(reader, owner)
        if not isinstance(rows, list):
            raise HTTPException(502, _BAD_DATA)
        return [_project(host, owner, row) for row in rows[:12]]


def _safe_path(path):
    if (not isinstance(path, str) or not 1 <= len(path) <= 240 or not path.isprintable()
            or any(c in path for c in "\\:?#%<>@")):
        return False
    lower = path.lower()
    return not _SENSITIVE_PATH.search(lower) and all(
        p and p not in {".", ".."} and p not in _IGNORE for p in lower.split("/"))


def _files(paths):
    # Keep evidence from several parts of a large tree, even when e.g. assets come first.
    priority = re.compile(r"(?:^|/)(?:\.github/workflows|\.gitverse/workflows|\.gitlab-ci|tests?|__tests__|"
                          r"readme|requirements|package\.json|pyproject\.toml|go\.mod|cargo\.toml|pom\.xml|"
                          r"build\.gradle|dockerfile|makefile)|[._]test[._]", re.I)
    paths = list(dict.fromkeys(paths))
    if len(paths) <= _MAX_FILES:
        return paths, False
    important = [path for path in paths if priority.search(path)]
    source = [path for path in paths if "src/" in path.lower()]
    return list(dict.fromkeys(important[:160] + source[:160] + paths))[:_MAX_FILES], True


def _tree(reader, path, branch):
    entries, more = [], False
    lab = reader.host == _LAB
    if not lab:
        if (not isinstance(branch, str) or not 1 <= len(branch) <= 200 or not branch.isprintable()
                or any(p in {"", ".", ".."} for p in branch.split("/"))):
            raise HTTPException(502, _BAD_DATA)
        path += "/git/trees/" + quote(branch, safe="")
    else:
        path += "/repository/tree"
    for page in range(1, 4):
        query = "?recursive=true" + ("" if reader.host == _HUB else f"&per_page=100&page={page}")
        data = reader.get(path + query, limit=1_600_000)
        rows = data if lab else data.get("tree") if isinstance(data, dict) else None
        if not isinstance(rows, list) or not all(isinstance(item, dict) for item in rows):
            raise HTTPException(502, _BAD_DATA)
        entries.extend(rows)
        more = reader.host != _HUB and len(rows) == 100
        if not more:
            more = not lab and bool(data.get("truncated"))
            break
    blobs = [item for item in entries if item.get("type") == "blob" and item.get("mode") in ("100644", "100755")
             and _safe_path(item.get("path"))]
    if not blobs:
        raise HTTPException(422, "В доступной части проекта нет файлов для проверки.")
    files, clipped = _files(item["path"] for item in blobs)
    doc = next((item for item in blobs if item["mode"] == "100644" and _README.fullmatch(item["path"])), None)
    return files, doc, more or clipped


def _readme(reader, path, doc):
    if not doc:
        return ""
    sha = doc.get("id" if reader.host == _LAB else "sha")
    if (not isinstance(sha, str) or not re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", sha)
            or not isinstance(doc.get("size", 0), int) or doc.get("size", 0) > 48_000):
        return ""
    if reader.host == _VERSE:
        path += "/contents/" + doc["path"]
    else:
        path += ("/repository/blobs/" if reader.host == _LAB else "/git/blobs/") + sha
    try:
        data = reader.get(path, limit=72_000)
        if (isinstance(data, dict) and data.get("sha") == sha and data.get("encoding") == "base64"
                and isinstance(data.get("content"), str)):
            raw = base64.b64decode("".join(data["content"].split()), validate=True)
            return _text(raw.decode("utf-8-sig"), 1200)
    except HTTPException as error:
        if error.status_code not in (404, 413):
            raise
    except ValueError:
        pass
    return ""


def _details(reader, owner, repo, inspect=True):
    host = reader.host
    path = f"/projects/{owner}%2F{repo}" if host == _LAB else f"/repos/{owner}/{repo}"
    try:
        data = reader.get(path)
        result = _project(host, owner, data, repo)
        if not inspect:
            return result
        files, doc, truncated = _tree(reader, path, data.get("default_branch"))
    except HTTPException as error:
        if host != _VERSE or (error.status_code != 404 and not isinstance(error, _VerseCertificateError)):
            raise
        return _verse_project(reader, owner, repo, inspect)
    if host == _LAB:
        try:
            languages = reader.get(path + "/languages", limit=16_000)
        except HTTPException as error:
            if error.status_code != 404:
                raise
            languages = {}
        if isinstance(languages, dict) and languages and all(type(n) in (float, int) for n in languages.values()):
            result["language"] = _text(max(languages, key=languages.get), 40)
    return {**result, "files": files, "readme": _readme(reader, path, doc), "truncated": truncated}


def inspect_project(url: str) -> dict:
    host, owner, repo = parse_url(url)
    if not repo:
        raise HTTPException(422, "Выбери проект или вставь ссылку на конкретный репозиторий.")
    with _client() as client:
        return _details(_Reader(client, host), owner, repo)


# GitVerse documents a read token for its API. The only fallback is the anonymous
# web page itself. Do not execute scripts, read file pages or infer an entire tree.
class _VersePage(HTMLParser):
    def __init__(self, reader, path):
        super().__init__()
        self.title = self.tag = self.canonical = ""
        self.public = self.fork = False
        self.links, self.rows = [], []
        self.cards = []
        self.div_depth = self.tree_depth = 0
        self.tree_rows = []
        self.row = self.skip = ""
        try:
            self.feed(reader.get(path, limit=256_000, html=True))
            self.close()
        except (ValueError, AssertionError, RecursionError):
            raise HTTPException(502, _BAD_DATA) from None

    def handle_starttag(self, tag, attrs):
        if self.skip:
            return
        if tag in {"script", "style", "article", "pre", "code", "noscript"}:
            self.skip = tag
            return
        info = dict(attrs)
        self.tag = tag
        classes = (info.get("class") or "").split()
        if tag == "div":
            self.div_depth += 1
            if "odd:bg-bg-tertiary" in classes and "border-bd-primary" in classes:
                self.tree_depth = self.div_depth
        if tag == "meta" and info.get("property") == "og:url":
            self.canonical = info.get("content") or ""
        if tag == "link" and info.get("rel") == "canonical":
            self.canonical = info.get("href") or ""
        if tag == "tr" or info.get("role") == "row":
            self.row = tag
        if tag == "a":
            href = (info.get("href") or "").removeprefix("https://gitverse.ru")
            self.links.append(href)
            if self.row:
                self.rows.append(href)
            if self.tree_depth and "truncate" in classes:
                self.tree_rows.append(href)
        self._marker(info.get("title") or info.get("aria-label") or "")

    def handle_endtag(self, tag):
        if tag == "div" and not self.skip:
            if self.div_depth == self.tree_depth:
                self.tree_depth = 0
            self.div_depth = max(0, self.div_depth - 1)
        if tag == self.skip:
            self.skip = ""
        if tag == self.row:
            self.row = ""
        self.tag = ""

    def handle_data(self, data):
        if self.tag == "title":
            self.title = data.strip()
        elif not self.skip:
            self._marker(data)

    def _marker(self, value):
        label = value.strip().lower()
        if label in {"публичный", "публичный репозиторий", "public", "public repository"}:
            self.public = True
            if self.links:
                self.cards.append(self.links[-1])
        if label.startswith(("форк от", "форк из", "forked from")):
            self.fork = True


def _verse_project(reader, owner, repo, inspect):
    path = f"/{owner}/{repo}"
    page = _VersePage(reader, path)
    entry = re.compile(re.escape(path) + r"/content/[a-z0-9._-]+/(.+)", re.I)
    # GitVerse's repository view may omit the public badge. An anonymous file
    # listing in the platform's own tree component also proves public access.
    visible = any(entry.fullmatch(link) for link in page.tree_rows)
    if not (page.public or visible) or not re.match(re.escape(path[1:]) + r"(?=[: |]|$)", page.title, re.I):
        raise HTTPException(404, "GitVerse не подтвердил открытый доступ к проекту без входа.")
    result = {"url": "https://gitverse.ru" + path, "name": repo, "fork": page.fork,
              "description": "", "language": "", "updated": ""}
    if not inspect:
        return result
    files, _ = _files(m[1] for link in page.tree_rows + page.rows if (m := entry.fullmatch(link)) and _safe_path(m[1]))
    if not files:
        raise HTTPException(422, "GitVerse не показал список файлов без входа. Выбери другой открытый проект.")
    return {**result, "files": files, "readme": "", "truncated": True}


def _verse_profile(reader, owner):
    page = _VersePage(reader, "/" + owner)
    error = "GitVerse не показал открытые проекты без входа. Вставь прямую ссылку на репозиторий."
    if page.canonical and page.canonical.rstrip("/").lower() != f"https://gitverse.ru/{owner}".lower():
        raise HTTPException(422, error)
    projects = []
    for link in dict.fromkeys(page.cards):
        if re.fullmatch(r"/" + re.escape(owner) + r"/[a-z0-9_.-]{1,100}", link, re.I | re.ASCII):
            candidate = "https://gitverse.ru" + link
            try:
                _, _, repo = parse_url(candidate)
            except HTTPException:
                continue
            projects.append({"url": candidate, "name": repo, "description": "", "language": "",
                             "updated": "", "fork": False})
    if projects:
        return projects[:12]
    if not page.canonical:
        raise HTTPException(422, error)
    for link in dict.fromkeys(page.links):
        if reader.requests == 6:
            break
        if not link.lower().startswith(f"/{owner.lower()}/"):
            continue
        try:
            _, _, repo = parse_url("https://gitverse.ru" + link)
            if repo:
                projects.append(_verse_project(reader, owner, repo, inspect=False))
        except HTTPException as exc:
            if exc.status_code not in (404, 422):
                raise
    if not projects:
        raise HTTPException(422, error)
    return projects
