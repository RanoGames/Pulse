"""Password authentication for personal cabinets. HR and demo credentials stay separate."""
import hashlib
import hmac
import re
import secrets
from threading import BoundedSemaphore
import time

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StrictStr

from cabinet_store import archive, owner_id, tenant, test_hr_session

SESSION_PREFIX = "ps1."
SESSION_TTL = 30 * 24 * 3600
MAX_SESSIONS = 12
MAX_ATTEMPTS = 8
WINDOW = 60
# Limit concurrent password work to ~64 MiB per application process.
_KDF_SLOTS = BoundedSemaphore(2)
_LOGIN = re.compile(r"[A-Za-zА-Яа-яЁё0-9._-]{3,32}")
_INVALID = "Неверный логин или пароль."
_EXPIRED = "Сессия истекла. Войди снова."

# Credential records and sessions are never part of a journey, a published
# profile or the exported private archive. Removing the owner removes both.
_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS pulse_student_logins (
        tenant TEXT NOT NULL, identity_key TEXT NOT NULL, owner TEXT NOT NULL,
        password_record TEXT NOT NULL,
        PRIMARY KEY (tenant,identity_key), UNIQUE (tenant,owner),
        FOREIGN KEY (tenant,owner) REFERENCES pulse_accounts(tenant,owner) ON DELETE CASCADE)""",
    """CREATE TABLE IF NOT EXISTS pulse_student_sessions (
        tenant TEXT NOT NULL, digest TEXT NOT NULL, owner TEXT NOT NULL,
        issued BIGINT NOT NULL, expires BIGINT NOT NULL,
        PRIMARY KEY (tenant,digest),
        FOREIGN KEY (tenant,owner) REFERENCES pulse_student_logins(tenant,owner) ON DELETE CASCADE)""",
    """CREATE INDEX IF NOT EXISTS pulse_sessions_by_owner
        ON pulse_student_sessions(tenant,owner,issued)""",
    """CREATE TABLE IF NOT EXISTS pulse_auth_limits (
        tenant TEXT NOT NULL, bucket TEXT NOT NULL, attempts INTEGER NOT NULL,
        expires BIGINT NOT NULL, PRIMARY KEY (tenant,bucket))""",
)


class Credentials(BaseModel):
    # The general interview models trim answers. A password must survive verbatim.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False, hide_input_in_errors=True)
    login: StrictStr = Field(repr=False, max_length=32)
    password: StrictStr = Field(repr=False, max_length=128)


class LegacyOwner(str):
    """Distinguish a pre-login key from a verified session inside the account lock."""


def _digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _ready(db):
    if db.postgres:
        return bool(db.execute("SELECT to_regclass('pulse_auth_limits')").fetchone()[0])
    return bool(db.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='pulse_auth_limits'").fetchone())


def _prepare(db):
    if _ready(db):
        return
    if db.postgres:
        db.execute("SELECT pg_advisory_xact_lock(83891250)")
        if _ready(db):
            return
    for sql in _SCHEMA:
        db.execute(sql)


def _busy(retry):
    raise HTTPException(429, "Слишком много попыток. Попробуй чуть позже.", headers={"Retry-After": str(retry)})


def reserve(request: Request, data: Credentials, *, registering: bool):
    if test_hr_session.get():
        raise HTTPException(403, "В тестовой анкете вход по паролю недоступен.")
    if not _LOGIN.fullmatch(data.login):
        raise HTTPException(422, "Логин — от 3 до 32 символов. Подойдут русские и латинские буквы, цифры, точка, дефис и подчёркивание.")
    if len(data.password) < 8 or not data.password.strip():
        raise HTTPException(422, "Пароль — от 8 до 128 символов. Одних пробелов недостаточно.")
    # Reserve before hashing and commit independently of the sign-in outcome.
    # Do not trust a client-supplied forwarding header or store usernames/IPs.
    scope = tenant()
    identity = _digest(scope + "\n" + data.login.casefold())
    from site_stats import client_ip
    host = client_ip(request) or ""
    action = "new:" if registering else "in:"
    now = int(time.time())
    with archive() as db:
        _prepare(db)
        db.execute("DELETE FROM pulse_auth_limits WHERE tenant=? AND expires<=?", (scope,now))
        for bucket, limit in ((action + _digest(host), 120), (action + identity, MAX_ATTEMPTS)):
            attempt = db.execute("""INSERT INTO pulse_auth_limits (tenant,bucket,attempts,expires)
                VALUES (?,?,1,?) ON CONFLICT (tenant,bucket) DO UPDATE
                SET attempts=pulse_auth_limits.attempts+1 WHERE pulse_auth_limits.attempts<?""",
                (scope,bucket,now+WINDOW,limit))
            if attempt.rowcount != 1:
                _busy(WINDOW)
    return identity


def _derive(password, salt):
    if not _KDF_SLOTS.acquire(timeout=3):
        _busy(3)
    try:
        return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=1 << 15, r=8, p=3,
                              maxmem=64 * 1024 * 1024, dklen=32).hex()
    finally:
        _KDF_SLOTS.release()


def password_record(password):
    salt = secrets.token_bytes(16)
    return "scrypt-v1:" + salt.hex() + ":" + _derive(password, salt)


def bind(db, identity, owner, record):
    result = db.execute("""INSERT INTO pulse_student_logins (tenant,identity_key,owner,password_record)
        VALUES (?,?,?,?) ON CONFLICT DO NOTHING""", (tenant(),identity,owner,record))
    if result.rowcount != 1:
        raise HTTPException(409, "Этот логин уже занят. Выбери другой или войди.")


def _lookup(db, identity):
    return db.execute("""SELECT owner,password_record FROM pulse_student_logins
        WHERE tenant=? AND identity_key=?""", (tenant(),identity)).fetchone()


def verify(identity, password):
    # No database lock during scrypt. Missing names incur the same password work.
    with archive(write=False) as db:
        row = _lookup(db, identity)
    record = row[1] if row else ""
    if not re.fullmatch(r"scrypt-v1:[0-9a-f]{32}:[0-9a-f]{64}",record):
        record = "scrypt-v1:" + secrets.token_hex(16) + ":" + "0"*64
    _, salt, expected = record.split(":")
    if not hmac.compare_digest(_derive(password, bytes.fromhex(salt)), expected) or not row:
        raise HTTPException(401, _INVALID)
    return row


def issue(db, owner, identity, record):
    # Caller holds the account lock. A deleted / re-created login must not
    # inherit an in-flight sign-in made with the old password.
    if _lookup(db,identity) != (owner,record):
        raise HTTPException(401, _INVALID)
    token = SESSION_PREFIX + secrets.token_urlsafe(32)
    scope = tenant()
    now = int(time.time())
    db.execute("""DELETE FROM pulse_student_sessions WHERE tenant=? AND owner=? AND
        (expires<=? OR digest NOT IN (SELECT digest FROM pulse_student_sessions
        WHERE tenant=? AND owner=? ORDER BY issued DESC, digest LIMIT ?))""",
        (scope,owner,now,scope,owner,MAX_SESSIONS-1))
    db.execute("""INSERT INTO pulse_student_sessions (tenant,digest,owner,issued,expires)
        VALUES (?,?,?,?,?)""", (scope,_digest(token),owner,time.time_ns(),now+SESSION_TTL))
    return token


def resolve(token):
    if not token.startswith(SESSION_PREFIX):
        return LegacyOwner(owner_id(token))
    with archive(write=False) as db:
        if _ready(db):
            row = db.execute("""SELECT owner FROM pulse_student_sessions
                WHERE tenant=? AND digest=? AND expires>?""",
                (tenant(),_digest(token),int(time.time()))).fetchone()
            if row:
                return row[0]
    raise HTTPException(401, _EXPIRED)


def revoke(token):
    if not token.startswith(SESSION_PREFIX):
        raise HTTPException(401, _EXPIRED)
    with archive() as db:
        if _ready(db):
            db.execute("DELETE FROM pulse_student_sessions WHERE tenant=? AND digest=?",
                       (tenant(),_digest(token)))
