"""Short personal archives scoped to a server-defined partner."""
import atexit
from collections import OrderedDict
from contextlib import contextmanager
from contextvars import ContextVar
import hashlib
import hmac
import json
import os
from pathlib import Path
from queue import Empty, Full, LifoQueue
import re
import secrets
import sqlite3
import sys
import threading
import time

import student_jobs
import hr_partners

try:
    import psycopg
    DB_ERRORS: tuple[type[Exception], ...] = (OSError, sqlite3.Error, psycopg.Error)
except ImportError:
    DB_ERRORS = (OSError, sqlite3.Error)


HOME = Path(__file__).resolve().parent / ".runtime"
test_hr_session = ContextVar("test_hr_session", default=False)
COLUMNS = """CREATE TABLE IF NOT EXISTS pulse_accounts (
    tenant TEXT NOT NULL, owner TEXT NOT NULL, state TEXT NOT NULL,
    PRIMARY KEY (tenant,owner))"""
PROFILES = """CREATE TABLE IF NOT EXISTS pulse_profiles (
    tenant TEXT NOT NULL, profile_id TEXT NOT NULL, state TEXT NOT NULL,
    projection TEXT, PRIMARY KEY (tenant,profile_id))"""
LINKS = """CREATE TABLE IF NOT EXISTS pulse_profile_links (
    tenant TEXT NOT NULL, owner TEXT NOT NULL, profile_id TEXT NOT NULL,
    PRIMARY KEY (tenant,owner), UNIQUE (tenant,profile_id),
    FOREIGN KEY (tenant,owner) REFERENCES pulse_accounts(tenant,owner) ON DELETE CASCADE,
    FOREIGN KEY (tenant,profile_id) REFERENCES pulse_profiles(tenant,profile_id) ON DELETE CASCADE)"""
MIGRATIONS = """CREATE TABLE IF NOT EXISTS pulse_profile_schema (
    tenant TEXT PRIMARY KEY, version INTEGER NOT NULL)"""
PROFILE_KEYS = frozenset(("versions", "share", "shared_at", "work_format", "shortlisted"))


def _pg_options(dsn):
    from psycopg.conninfo import conninfo_to_dict
    info = conninfo_to_dict(dsn)
    options = {}
    if "connect_timeout" not in info:
        options["connect_timeout"] = 5
    password = os.getenv("PULSE_DB_PASSWORD")
    if password and "password" not in info and not os.getenv("PGPASSWORD"):
        options["password"] = password
    return info, options


def _postgres(dsn):
    """Keep passwords out of DSNs passed to the server on the command line."""
    import psycopg
    _, options = _pg_options(dsn)
    return psycopg.connect(dsn, **options)


_ORIGINAL_POSTGRES = _postgres
_POOL_MAX = 8
_pool_lock = threading.Lock()
_pools: OrderedDict[tuple[str, str], object] = OrderedDict()
_prepare_lock = threading.Lock()
_prepared: set[tuple[str, str]] = set()


class _FallbackPool:
    def __init__(self, dsn, maxsize=8):
        self.dsn = dsn
        self._queue: LifoQueue = LifoQueue(maxsize=maxsize)

    @contextmanager
    def connection(self):
        conn = None
        while True:
            try:
                candidate = self._queue.get_nowait()
            except Empty:
                break
            if getattr(candidate, "closed", False) or getattr(candidate, "broken", False):
                try:
                    candidate.close()
                except Exception:
                    pass
                continue
            conn = candidate
            break
        if conn is None:
            conn = _ORIGINAL_POSTGRES(self.dsn)
        try:
            yield conn
            conn.commit()
        except BaseException:
            try:
                conn.rollback()
            except Exception:
                pass
            raise
        finally:
            if getattr(conn, "closed", False) or getattr(conn, "broken", False):
                try:
                    conn.close()
                except Exception:
                    pass
            else:
                try:
                    self._queue.put_nowait(conn)
                except Full:
                    try:
                        conn.close()
                    except Exception:
                        pass

    def close(self):
        while True:
            try:
                conn = self._queue.get_nowait()
            except Empty:
                break
            try:
                conn.close()
            except Exception:
                pass


def _make_pool(dsn):
    info, options = _pg_options(dsn)
    try:
        from psycopg_pool import ConnectionPool
    except ImportError:
        return _FallbackPool(dsn, maxsize=8)
    try:
        timeout = float(info.get("connect_timeout", 5))
    except (TypeError, ValueError):
        timeout = 5.0
    timeout = max(0.5, min(30.0, timeout))
    return ConnectionPool(
        dsn,
        min_size=0,
        max_size=8,
        open=True,
        timeout=timeout,
        kwargs=options,
    )


def _get_pool(dsn):
    key = (dsn, os.getenv("PULSE_DB_PASSWORD", ""))
    evicted = None
    with _pool_lock:
        pool = _pools.get(key)
        if pool is not None:
            _pools.move_to_end(key)
            return pool
    new_pool = _make_pool(dsn)
    with _pool_lock:
        existing = _pools.get(key)
        if existing is not None:
            _pools.move_to_end(key)
            evicted = new_pool
            pool = existing
        else:
            _pools[key] = new_pool
            pool = new_pool
            if len(_pools) > _POOL_MAX:
                _, evicted = _pools.popitem(last=False)
    if evicted is not None:
        try:
            evicted.close()
        except Exception:
            pass
    return pool


@contextmanager
def postgres_conn(dsn):
    if _postgres is not _ORIGINAL_POSTGRES:
        conn = _postgres(dsn)
        try:
            yield conn
            if hasattr(conn, "commit"):
                conn.commit()
        except BaseException:
            if hasattr(conn, "rollback"):
                try:
                    conn.rollback()
                except Exception:
                    pass
            raise
        finally:
            conn.close()
        return
    pool = _get_pool(dsn)
    with pool.connection() as conn:
        yield conn


def reset_caches():
    with _prepare_lock:
        _prepared.clear()
    with _pool_lock:
        pools = list(_pools.values())
        _pools.clear()
    for pool in pools:
        try:
            pool.close()
        except Exception:
            pass
    for mod_name in ("economy", "ai_audit"):
        mod = sys.modules.get(mod_name)
        if mod is not None and hasattr(mod, "reset_caches"):
            mod.reset_caches()


atexit.register(reset_caches)


def init_hr(*, demo=False):
    HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    file = HOME / ("hr-test.txt" if demo else "hr.key")
    try:
        fd = os.open(file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        print("Ключ уже создан. Существующий файл оставлен без изменений.")
        return
    with os.fdopen(fd, "w", encoding="ascii") as output:
        output.write(("test-" if demo else "") + secrets.token_urlsafe(32))
    print(f"Ключ для входа сохранён в backend/.runtime/{file.name}")


def _primary_key(demo):
    expected = None if demo else os.getenv("PULSE_HR_TOKEN")
    if expected is None:
        try:
            name = "hr-test.txt" if demo else "hr.key"
            expected = (HOME / name).read_text(encoding="ascii").strip()
        except (OSError, UnicodeError):
            return ""
    return expected


def organizer_scope(token):
    """Resolve the bearer only. Reject a key assigned to more than one desk."""
    rows = hr_partners.registry()
    primary = _primary_key(False)
    matches = [("", False)] if len(primary) >= 24 and hmac.compare_digest(token.encode(), primary.encode()) else []
    for code, row in rows.items():
        if hmac.compare_digest(token.encode(), row["token"].encode()):
            matches.append((code, False))
    if not matches or rows:
        demo = _primary_key(True)
        if len(demo) >= 24 and hmac.compare_digest(token.encode(), demo.encode()):
            matches.append(("", True))
    return matches[0] if len(matches) == 1 else None


def hr_allowed(token: str, *, demo=False) -> bool:
    scope = organizer_scope(token)
    return scope is not None and scope[1] == demo


def tenant():
    partner = os.getenv("PULSE_CABINET_PARTNER", "campus")
    return "hr-test:" + partner if test_hr_session.get() else hr_partners.workspace(partner)


def _student_signature(key, expiry):
    partner = os.getenv("PULSE_CABINET_PARTNER", "campus")
    return hmac.digest(key.encode(), f"demo-student/v1:{partner}:{expiry}".encode(), "sha256").hex()


def issue_demo_pass(token):
    if not hr_allowed(token, demo=True):
        return None
    expiry = str(int(time.time()) + 8*3600)
    return expiry + "." + _student_signature(token, expiry)


def valid_demo_pass(value):
    if not re.fullmatch(r"[0-9]{10}\.[0-9a-f]{64}",value):
        return False
    expiry, sig = value.split(".")
    if int(expiry) <= time.time():
        return False
    try:
        key = (HOME / "hr-test.txt").read_text(encoding="ascii").strip()
    except (OSError, UnicodeError):
        return False
    return len(key)>=24 and hmac.compare_digest(sig, _student_signature(key, expiry))


def owner_id(token):
    return hashlib.sha256((tenant() + "\n" + token).encode()).hexdigest()


def chosen(j):
    return next((t for t in j["plan"]["tracks"] if t["id"] == j.get("selected")), None)


def latest(a):
    return a["versions"][0]["journey"] if a["versions"] else None


def summary(j):
    track = chosen(j)
    if not track:
        return {"role": "Сравнение направлений", "done": 0, "total": 0}
    return {"role": track["title"], "done": len(j["done"].get(track["id"], [])), "total": len(track["steps"])}


def profile(a):
    # Never disclose the archive key, messages, evidence or raw interview to a recruiter.
    j = latest(a)
    if (not a["share"] or (a.get("minor") and not a.get("guardian"))
            or not j or not (track := chosen(j))):
        return None
    # Share geometry only. Empty/stale axes have no impact on candidate matching.
    portrait=j["plan"].get("portrait",{})
    axes=[{"id":x["id"],"value":x["value"]} for x in portrait.get("axes",[])]
    seed=portrait.get("artSeed")
    art={"artSeed":seed} if isinstance(seed,str) and re.fullmatch(r"[a-f0-9]{24}",seed) else {}
    return {"id": a["id"], **summary(j), **pick(a, ("shared_at",)),
            "work_format":a.get("work_format",""),
            "role_id":track["id"], **student_jobs.learning(j),
            **pick(j, ("job_status", "job_since", "experience_months")),
            "axes":axes, **art, "shortlisted":a.get("shortlisted",False),
            "progress": [{"when": v["when"], **summary(v["journey"])} for v in a["versions"][:5]
                         if chosen(v["journey"])],
            "visits": sum(b["status"] == "visited" for b in a["events"]),
            "portfolio": [public_work(x)
                          for x in a.get("portfolio", []) if x.get("shared")],
            "applications": [pick(x, ("id","kind","url","title","deadline","submission","status","when","letter"))
                             for x in a.get("applications", []) if x["status"] != "cancelled"],
            "invites": [public_invite(invite) for invite in a["invites"]]}


def public_work(item):
    row=pick(item, ("kind","title","summary","skills","when","url","verified"))
    review=item.get("review") or {}
    if review.get("source")=="Локальная папка" or (review.get("control_verified") is True and not review.get("fork")):
        row["review"]=pick(item["review"], ("source","complexity","readiness","signals","ai","skills","fork","partial","control_verified"))
    return row


def pick(obj, keys):
    return {k: obj[k] for k in keys if k in obj}


def demo_address(invitation_id):
    return "demo-" + invitation_id[:8] + "@example.invalid"


def public_invite(invite):
    allowed = pick(invite, ("id", "topic", "when", "status", "offer", "title", "url"))
    if invite["status"] == "accepted" and invite.get("demo_contact") == demo_address(invite["id"]):
        allowed["demo_contact"] = demo_address(invite["id"])
    return allowed


def dump(obj):
    return json.dumps(obj, ensure_ascii=False)


def split_state(account):
    # Unknown fields stay private. The bridge is the only persistent owner ↔ profile mapping.
    private = {k:v for k,v in account.items() if k != "id" and k not in PROFILE_KEYS}
    learning = pick(account, PROFILE_KEYS)
    card = profile(account)
    if card:
        for invite in card["invites"]:
            # Consent marker only. No contact string, even a synthetic one, in pulse_profiles.
            if invite.pop("demo_contact", None):
                invite["demo_allowed"] = True
    return dump(private), dump(learning), dump(card) if card else None


class Store:
    def __init__(self, conn, postgres, write: bool = True):
        self.conn = conn
        self.postgres = postgres
        self.write = write

    def execute(self, query, params=()):
        if self.postgres:
            query = query.replace("?", "%s")
        return self.conn.execute(query, params)

    def _ready(self):
        if self.postgres:
            exists = self.execute("SELECT to_regclass('pulse_profile_schema')").fetchone()[0]
        else:
            exists = self.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pulse_profile_schema'").fetchone()
        if not exists:
            return False
        row = self.execute("SELECT version FROM pulse_profile_schema WHERE tenant=?", (tenant(),)).fetchone()
        if row and row[0] != 1:
            raise RuntimeError("Неизвестная версия хранилища профилей.")
        return bool(row)

    def prepare(self):
        if self._ready():
            return
        if self.postgres:
            # Covers all workers, including the first simultaneous request after an upgrade.
            self.execute("SELECT pg_advisory_xact_lock(83891244)")
            if self._ready():
                return
        for ddl in (COLUMNS, PROFILES, LINKS, MIGRATIONS):
            self.execute(ddl)
        # Claim this tenant atomically. Another worker may just have installed the schema.
        # The marker is only visible after the entire migration commits, including all links.
        claimed = self.execute("""INSERT INTO pulse_profile_schema (tenant,version) VALUES (?,1)
            ON CONFLICT (tenant) DO NOTHING""", (tenant(),))
        if claimed.rowcount != 1:
            row = self.execute("SELECT version FROM pulse_profile_schema WHERE tenant=?", (tenant(),)).fetchone()
            if not row or row[0] != 1:
                raise RuntimeError("Не удалось определить версию хранилища профилей.")
            return
        # Each partner upgrades independently. DDL, archive conversion and marker commit together.
        rows = self.execute("""SELECT a.owner,a.state FROM pulse_accounts a
            WHERE a.tenant=? AND NOT EXISTS (
                SELECT 1 FROM pulse_profile_links l WHERE l.tenant=a.tenant AND l.owner=a.owner)""", (tenant(),))
        for owner, raw in rows:
            state = json.loads(raw)
            private, learning, projection = split_state(state)
            self._insert_profile(owner, state["id"], learning, projection)
            self.execute("UPDATE pulse_accounts SET state=? WHERE tenant=? AND owner=?", (private,tenant(),owner))

    def one(self, owner):
        query = """SELECT a.state,l.profile_id,p.state FROM pulse_accounts a
            JOIN pulse_profile_links l ON l.tenant=a.tenant AND l.owner=a.owner
            JOIN pulse_profiles p ON p.tenant=l.tenant AND p.profile_id=l.profile_id
            WHERE a.tenant=? AND a.owner=?"""
        row = self.execute(query + (" FOR UPDATE" if self.postgres and self.write else ""), (tenant(),owner)).fetchone()
        if not row:
            return None
        return {**json.loads(row[0]), "id":row[1], **json.loads(row[2])}

    def public(self):
        # No access to account data, private links or even the complete signed learning archive.
        rows = self.execute("SELECT projection FROM pulse_profiles WHERE tenant=? AND projection IS NOT NULL",
                            (tenant(),))
        for (raw,) in rows:
            card = json.loads(raw)
            # Older projections may contain repository evidence from before
            # write-access checks. Only expose the student's own claims.
            card["portfolio"] = [public_work(item) for item in card.get("portfolio", [])]
            for invite in card["invites"]:
                if invite.pop("demo_allowed",False) and invite["status"]=="accepted":
                    invite["demo_contact"] = demo_address(invite["id"])
            yield card

    def by_ref(self, ref):
        # Candidate lookup uses the unique bridge. A QR digest is private to the owner's bookings.
        if len(ref) == 16:
            rows = self.execute("SELECT owner FROM pulse_profile_links WHERE tenant=? AND profile_id=?",
                                (tenant(),ref))
        else:
            rows = self.execute("SELECT owner FROM pulse_accounts WHERE tenant=? AND state LIKE ?",
                                (tenant(), '%"' + ref + '"%'))
        for (owner,) in rows.fetchall():
            account = self.one(owner)
            if account is not None:
                yield owner, account

    def _insert_profile(self, owner, profile_id, learning, projection):
        self.execute("INSERT INTO pulse_profiles (tenant,profile_id,state,projection) VALUES (?,?,?,?)",
                     (tenant(),profile_id,learning,projection))
        self.execute("INSERT INTO pulse_profile_links (tenant,owner,profile_id) VALUES (?,?,?)",
                     (tenant(),owner,profile_id))

    def add(self, owner, state):
        private, learning, projection = split_state(state)
        self.execute("INSERT INTO pulse_accounts (tenant,owner,state) VALUES (?,?,?)",
                     (tenant(),owner,private))
        self._insert_profile(owner,state["id"],learning,projection)

    def put_private(self, owner, state):
        """Under the account lock, persist private changes without rewriting the map archive."""
        if state.get("leaderboard"):
            from leaderboard import sync_scores
            sync_scores(self, owner, state)
        private = {k:v for k,v in state.items() if k != "id" and k not in PROFILE_KEYS}
        self.execute("UPDATE pulse_accounts SET state=? WHERE tenant=? AND owner=?", (dump(private),tenant(),owner))

    def put(self, owner, state):
        if state.get("leaderboard"):
            # Keep published scores and the student's saved work in one transaction.
            from leaderboard import sync_scores
            sync_scores(self, owner, state)
        private, learning, projection = split_state(state)
        updated = self.execute("""UPDATE pulse_profiles SET state=?,projection=?
            WHERE tenant=? AND profile_id=? AND EXISTS (
                SELECT 1 FROM pulse_profile_links WHERE tenant=? AND owner=? AND profile_id=?)""",
            (learning,projection,tenant(),state["id"],tenant(),owner,state["id"]))
        if updated.rowcount != 1:
            raise ValueError("Кабинет не связан с этим профилем.")
        self.execute("UPDATE pulse_accounts SET state=? WHERE tenant=? AND owner=?", (private,tenant(),owner))

    def remove(self, owner):
        # Deleting the profile cascades to the private bridge, then delete the account.
        self.execute("""DELETE FROM pulse_profiles WHERE tenant=? AND profile_id=(
            SELECT profile_id FROM pulse_profile_links WHERE tenant=? AND owner=?)""",
            (tenant(),tenant(),owner))
        self.execute("DELETE FROM pulse_accounts WHERE tenant=? AND owner=?", (tenant(),owner))


@contextmanager
def archive(write: bool = True):
    # Single short transaction per command: ticket reuse and concurrent saves are serialized.
    dsn = os.getenv("PULSE_CABINET_POSTGRES")
    current_tenant = tenant()
    if dsn:
        db_identity = f"pg:{dsn}"
        with _prepare_lock:
            need_prepare = (db_identity, current_tenant) not in _prepared
        with postgres_conn(dsn) as conn:
            db = Store(conn, True, write=write)
            if need_prepare:
                db.prepare()
            yield db
            if hasattr(conn, "commit"):
                conn.commit()
            if need_prepare:
                with _prepare_lock:
                    _prepared.add((db_identity, current_tenant))
        return
    db_path = Path(os.getenv("PULSE_CABINET_DB", str(HOME / "cabinet.sqlite3")))
    db_identity = f"sqlite:{db_path.resolve()}"
    db_existed = db_path.is_file()
    with _prepare_lock:
        if not db_existed:
            for item in [entry for entry in _prepared if entry[0] == db_identity]:
                _prepared.discard(item)
        need_prepare = (db_identity, current_tenant) not in _prepared
    db_path.parent.mkdir(exist_ok=True, mode=0o700, parents=True)
    conn = sqlite3.connect(db_path, timeout=8)
    try:
        if write or need_prepare:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("PRAGMA secure_delete=ON")
            conn.execute("BEGIN IMMEDIATE")
        else:
            conn.execute("BEGIN")
        db = Store(conn, False, write=write)
        if need_prepare:
            db.prepare()
        yield db
        conn.commit()
        if need_prepare:
            with _prepare_lock:
                _prepared.add((db_identity, current_tenant))
    except BaseException:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()
