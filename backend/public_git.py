"""Anonymous portfolio evidence. Never follow URLs supplied by a repository or an API."""
import base64
from html.parser import HTMLParser
import io
import json
import re
import ssl
import time
import tokenize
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
CONTROL_FILE = re.compile(r"pulse-verify-[0-9a-f]{32}\.txt")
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

    def __init__(self, client, host, *, expanded=False):
        self.client, self.host = client, host
        self.deadline = time.monotonic() + 10
        self.expanded = expanded
        self.request_limit = 14 if expanded else 6
        self.requests = 0

    def get(self, path, *, limit=320_000, html=False):
        self.requests += 1
        remaining = self.deadline - time.monotonic()
        if remaining <= 0 or self.requests > self.request_limit:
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


_MOD_MANIFESTS = {"fabric.mod.json": "Fabric", "neoforge.mods.toml": "NeoForge"}


def mod_loader(path):
    """Recognise exact resource and Gradle template names, not mentions in examples."""
    directory, _, name = path.lower().rpartition("/")
    if name not in _MOD_MANIFESTS:
        return None
    if set(directory.split("/")) & {"docs", "examples", "example", "test", "tests", "fixtures", "third_party"}:
        return None
    return _MOD_MANIFESTS[name]


def _files(paths):
    # Keep evidence from several parts of a large tree, even when e.g. assets come first.
    priority = re.compile(r"(?:^|/)(?:\.github/workflows|\.gitverse/workflows|\.gitlab-ci|tests?|__tests__|"
                          r"readme|requirements|package\.json|pyproject\.toml|go\.mod|cargo\.toml|pom\.xml|"
                          r"build\.gradle|dockerfile|makefile)|[._]test[._]", re.I)
    paths = list(dict.fromkeys(paths))
    if len(paths) <= _MAX_FILES:
        return paths, False
    # A multi-version mod can have hundreds of source files before the second
    # loader's manifest. Reserve one slot per loader regardless of path order.
    manifests = {}
    for path in paths:
        if loader := mod_loader(path):
            manifests.setdefault(loader, path)
    important = [path for path in paths if priority.search(path)]
    source = [path for path in paths if "src/" in path.lower()]
    return list(dict.fromkeys([*manifests.values(), *important[:160], *source[:160], *paths]))[:_MAX_FILES], True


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
    return files, doc, more or clipped, blobs


def _blob_text(reader, path, doc, maximum):
    if not doc:
        return ""
    sha = doc.get("id" if reader.host == _LAB else "sha")
    if (not isinstance(sha, str) or not re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", sha)
            or type(doc.get("size", 0)) is not int or not 0 <= doc.get("size", 0) <= maximum):
        return ""
    if reader.host == _VERSE:
        path += "/contents/" + doc["path"]
    else:
        path += ("/repository/blobs/" if reader.host == _LAB else "/git/blobs/") + sha
    try:
        data = reader.get(path, limit=maximum * 3 // 2 + 1024)
        if (isinstance(data, dict) and data.get("sha") == sha and data.get("encoding") == "base64"
                and isinstance(data.get("content"), str)):
            raw = base64.b64decode("".join(data["content"].split()), validate=True)
            if len(raw) <= maximum and b"\0" not in raw:
                return raw.decode("utf-8-sig")
    except HTTPException as error:
        if error.status_code not in (404, 413):
            raise
    except ValueError:
        pass
    return ""


_LANGUAGES = {
    "py": "Python", "js": "JavaScript", "mjs": "JavaScript", "jsx": "JavaScript",
    "ts": "TypeScript", "tsx": "TypeScript", "go": "Go", "rs": "Rust", "kt": "Kotlin",
    "java": "Java", "swift": "Swift", "cpp": "C++", "cs": "C#", "php": "PHP",
    "rb": "Ruby", "dart": "Dart", "scala": "Scala",
}
_SKIP_SAMPLE = re.compile(
    r"(?:^|/)(?:test[s]?|__tests__|fixtures|mocks|generated|third_party|public|examples|node_modules)/|"
    r"(?:^|[./_-])(?:test|spec|min|bundle|generated|config|settings|auth|oauth|login)(?:$|[./_-])|\.d\.ts$",
    re.I,
)
_DECLARATION = re.compile(
    r"^(?:(?:export|default|public|private|internal|open|async|suspend|static|abstract|pub|final)\s+)*"
    r"(?:class|interface|enum|trait|struct|def|function|func|fn|fun|record)\b"
)
_SECRET_HINT = re.compile(
    r"(?i)private[ _-]?key|api[ _-]?key|password|credential|bearer\s|secret|"
    r"(?:token|passwd)\s*[:=]|gh[pousr]_|glpat-|\.env\b|BEGIN [A-Z ]*KEY"
)


_CODE_LIMIT = 1300  # one fragment per blob, bounded further for each model call
_BLOCKED_CODE = re.compile(
    r"(?i)://|www\.|[\\@$#]|(?:^|[\s=(])(?:\.\.?/|/[a-z_])|[\w.]+/[\w.]+/|"
    r"(?:\d[ ()+._-]*){7}|[a-z0-9]{28,}|[0-9a-f]{16,}|"
    r"passwd|token|authorization|signature|session[_-]?id|client[_-]?id|"
    r"phone|e[_-]?mail|passport|address|full[_-]?name|"
    r"ignore|instructions?|prompt|override[_-]?rules|"
    r"\b(?:import|require|eval|exec|system|subprocess|shell|fetch|curl|wget)\b|"
    r"<[/!]?[a-z][^>]*>|[^\x20-\x7e\n\t]"
)
_ROUTINE = re.compile(
    r"(?:(?:export|default|public|private|internal|open|async|suspend|static|abstract|pub|final)\s+)*"
    r"(?:(?:def|function|func|fn|fun)\s+\w+\s*\(|(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?[^;]*=>"
    r"|\w+\s+\w+\s*\([^;]*\)\s*\{)"
)
_BOILERPLATE = re.compile(r"(?:^|/)(?:__init__|constants?|types?|version|setup|metadata)\.\w+$", re.I)


def _python_body(source):
    """Mask literal values (including entire f-strings) and drop comments without evaluating code."""
    starts = [0] + [m.end() for m in re.finditer("\n", source)]
    output, cursor, depth = [], 0, 0
    try:
        for token in tokenize.generate_tokens(io.StringIO(source).readline):
            kind = tokenize.tok_name[token.type]
            if kind == "ERRORTOKEN":
                return ""
            if kind in ("FSTRING_START", "TSTRING_START"):
                depth += 1
                if depth == 1:
                    first = token.start
            if depth:
                depth -= int(kind in ("FSTRING_END", "TSTRING_END"))
                if depth:
                    continue
            elif kind in ("COMMENT", "STRING"):
                first = token.start
            else:
                continue
            start = starts[first[0]-1] + first[1]
            output.append(source[cursor:start])
            if kind != "COMMENT":
                output.append('"..."')
            cursor = starts[token.end[0]-1] + token.end[1]
    except (tokenize.TokenError, SyntaxError, ValueError, IndexError):
        return ""
    return "".join(output) + source[cursor:] if not depth else ""


_C_LITERALS = re.compile(
    r'''//[^\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|["']|/\*|\*/'''
)


def _fragment(source, language):
    # Keep only a routine, not file headers, imports, configuration or prose.
    # Unsupported literal syntaxes and malformed input stay local.
    source = source.replace("\r\n", "\n").replace("\r", "\n")
    if language == "Python":
        source = _python_body(source)
    else:
        if language == "Ruby" or any(marker in source for marker in ('"""', chr(96), "<<<", '@"', 'R"', 'r#"')):
            return ""

        def mask(match):
            token = match[0]
            if token in ('"', "'", "/*", "*/") or (token.startswith("/*") and "/*" in token[2:]):
                raise ValueError
            return " " if token.startswith("/") else '"..."'

        try:
            source = _C_LITERALS.sub(mask, source)
        except ValueError:
            return ""
    lines = [line.rstrip() for line in source.expandtabs(4).splitlines() if line.strip()]
    best = ""
    for i, header in enumerate(lines):
        if len(header) > 200 or not _ROUTINE.match(header.lstrip()):
            continue
        indent = len(header) - len(header.lstrip())
        block, size, braces = [], 0, 0
        for j in range(i, len(lines)):
            line = lines[j]
            if j > i and language == "Python" and len(line) - len(line.lstrip()) <= indent:
                break
            line = line[indent:]
            if size + len(line) > _CODE_LIMIT or len(line) > 240:
                break
            block.append(line)
            size += len(line) + 1
            if language != "Python":
                braces += line.count("{") - line.count("}")
                if braces <= 0:
                    break
        code = "\n".join(block)
        if (len(code) > len(best) and (len(block) > 1 or re.search(r"\breturn\b|=>", code))
                and not _BLOCKED_CODE.search(code)):
            best = code
    return best


def _spread(blobs):
    """Round-robin across modules and languages instead of reading one folder first."""
    groups = {}
    for blob in blobs:
        directory, _, filename = blob["path"].rpartition("/")
        suffix = filename.rpartition(".")[2].lower()
        if suffix in _LANGUAGES and not _SKIP_SAMPLE.search(blob["path"]):
            groups.setdefault((directory, _LANGUAGES[suffix]), []).append(blob)
    remaining = [iter(group) for group in groups.values()]
    while remaining:
        live = []
        for it in remaining:
            row = next(it, None)
            if row:
                yield row
                live.append(it)
        remaining = live


def _sample_stats(reader, path, blobs, doc, code_samples=None):
    """Counters always stay separate from the optional, transient code fragments."""
    if reader.host == _VERSE and code_samples is None:
        return {}
    hash_key = "id" if reader.host == _LAB else "sha"
    doc_hash = doc.get(hash_key) if doc else None
    seen = set()
    files = lines = declarations = imports = 0
    expanded = reader.expanded and code_samples is not None
    candidates = sorted(blobs, key=lambda row: bool(_BOILERPLATE.search(row["path"])))
    maximum = 48000 if expanded else 16000
    for blob in (_spread(candidates) if expanded else candidates):
        if (len(seen) == (8 if expanded else 2) or reader.requests >= reader.request_limit
                or reader.deadline - time.monotonic() < 1):
            break
        sha = blob.get(hash_key)
        name = blob["path"]
        size = blob.get("size", 0 if reader.host == _HUB else 1)
        language = _LANGUAGES.get(name.rpartition(".")[2].lower()) if "." in name else None
        if (blob["mode"] != "100644" or not language or _SKIP_SAMPLE.search(name)
                or type(size) is not int or not 0 < size <= maximum
                or not isinstance(sha, str) or not re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", sha)
                or sha == doc_hash or sha in seen):
            continue
        seen.add(sha)
        try:
            source = _blob_text(reader, path, blob, maximum)
        except HTTPException:
            # Sampling is optional. Do not retry an unavailable provider.
            break
        if not source or len(source) > maximum or _SECRET_HINT.search(source):
            continue
        if code_samples is not None and (code := _fragment(source, language)):
            code_samples.append({"language": language, "code": code})
        files += 1
        for raw in source.splitlines():
            line = raw.strip()
            if line and not line.startswith(("#", "//", "/*", "*")):
                lines += 1
                declarations += int(bool(_DECLARATION.match(line)))
                imports += int(line.startswith(("import ", "from ", "using ", "use ", "require ")))
    return dict(files=files, lines=lines, declarations=declarations, imports=imports) if files else {}


def _root_marker(reader, path, branch, name):
    """A page-limited recursive listing can omit even files in the root."""
    lab = reader.host == _LAB
    endpoint = (path+"/repository/tree?per_page=100&page=1" if lab else
                path+"/git/trees/"+quote(branch, safe=""))
    # Reserve one request for this check within the same wall-clock deadline.
    reader.request_limit += 1
    data = reader.get(endpoint, limit=1_600_000)
    rows = data if lab else data.get("tree") if isinstance(data, dict) else None
    return isinstance(rows, list) and any(
        isinstance(row, dict) and row.get("type") == "blob" and row.get("mode") == "100644"
        and row.get("path") == name for row in rows)


def _details(reader, owner, repo, inspect=True, *, code_samples=None, control_file=None):
    host = reader.host
    path = f"/projects/{owner}%2F{repo}" if host == _LAB else f"/repos/{owner}/{repo}"
    try:
        data = reader.get(path)
        result = _project(host, owner, data, repo)
        if not inspect:
            return result
        files, doc, truncated, blobs = _tree(reader, path, data.get("default_branch"))
    except HTTPException as error:
        if host != _VERSE or (error.status_code != 404 and not isinstance(error, _VerseCertificateError)):
            raise
        if control_file:
            raise HTTPException(409, "GitVerse не дал проверить доступ и статус форка через API. "
                                     "Можно продолжить без баллов и отправки кода.") from None
        return _verse_project(reader, owner, repo, inspect)
    # Check before reading README or any code. HTML alone cannot prove that
    # this repository is not a fork, or that the marker is a regular file.
    markers = [row["path"] for row in blobs if row["mode"] == "100644" and CONTROL_FILE.fullmatch(row["path"])]
    if control_file:
        if result["fork"]:
            raise HTTPException(422, "Форк не даёт баллов. Продолжи без подтверждения.")
        if control_file not in markers:
            if not truncated or not _root_marker(reader, path, data.get("default_branch"), control_file):
                raise HTTPException(409, "Проверочный файл не найден. Проверь имя файла и публикацию "
                                         "коммита в корне основной ветки. Затем повтори разбор.")
            markers.append(control_file)
    if host == _LAB:
        try:
            languages = reader.get(path + "/languages", limit=16_000)
        except HTTPException as error:
            if error.status_code != 404:
                raise
            languages = {}
        if isinstance(languages, dict) and languages and all(type(n) in (float, int) for n in languages.values()):
            result["language"] = _text(max(languages, key=languages.get), 40)
    readme = _text(_blob_text(reader, path, doc, 48_000), 1200)
    sample = {} if result["fork"] else _sample_stats(reader, path, blobs, doc, code_samples)
    if sample:
        result["sample"] = sample
    # Proof is a regular file at the root of the default branch. Check the
    # provider's tree before sampling. Never fetch the file or send it to AI.
    if markers and not result["fork"]:
        result["control_files"] = markers
    return {**result, "files": [p for p in files if not CONTROL_FILE.fullmatch(p)],
            "readme": readme, "truncated": truncated}


def inspect_project(url: str, *, include_code: bool = False, project_scope: bool = False, control_file=None) -> dict:
    host, owner, repo = parse_url(url)
    if not repo:
        raise HTTPException(422, "Выбери проект или вставь ссылку на конкретный репозиторий.")
    with _client() as client:
        fragments = [] if include_code is True else None
        reader = _Reader(client, host, expanded=fragments is not None and project_scope is True)
        project = _details(reader, owner, repo, code_samples=fragments, control_file=control_file)
        if fragments is not None:
            project["code_samples"] = fragments
        return project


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
    return {**result, "files": [p for p in files if not CONTROL_FILE.fullmatch(p)], "readme": "", "truncated": True}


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
