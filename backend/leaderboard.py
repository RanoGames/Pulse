"""Opt-in student standings. Only a small score projection is queried across owners."""
import hashlib
import json
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import StrictBool, StrictStr

from cabinet import account, no_store, student
from cabinet_store import archive, latest, tenant, test_hr_session
from catalogue import BY_ID
from interview import Strict
from student_auth import LegacyOwner
from step_checks import marks


router = APIRouter(prefix="/api/v1/cabinet", tags=["progress"], dependencies=[Depends(no_store)])
TOP = 30
_SCOPES = {"all", *(str(key) for key in BY_ID)}
_PROJECT = re.compile(r"https://(?:github\.com|gitlab\.com|gitverse\.ru)/[^/?#]+/[^/?#]+")
_STARS = ("Вега", "Сириус", "Капелла", "Альтаир", "Ригель", "Мира", "Денеб", "Спика",
          "Алькор", "Регул", "Поллукс", "Кастор", "Арктур", "Мицар", "Антарес", "Альферац")


class Participation(Strict):
    enabled: StrictBool
    track: StrictStr = "all"


def _ready(db):
    if db.postgres:
        return bool(db.execute("SELECT to_regclass('pulse_ranking')").fetchone()[0])
    return bool(db.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='pulse_ranking'").fetchone())


def _prepare(db):
    if _ready(db):
        return
    if db.postgres:
        db.execute("SELECT pg_advisory_xact_lock(83891251)")
        if _ready(db):
            return
    db.execute("""CREATE TABLE IF NOT EXISTS pulse_ranking (
        tenant TEXT NOT NULL, owner TEXT NOT NULL, scope TEXT NOT NULL,
        seed TEXT NOT NULL, track TEXT NOT NULL, completed INTEGER NOT NULL,
        total INTEGER NOT NULL, projects INTEGER NOT NULL, score INTEGER NOT NULL,
        PRIMARY KEY (tenant,owner,scope),
        FOREIGN KEY (tenant,owner) REFERENCES pulse_accounts(tenant,owner) ON DELETE CASCADE)""")
    db.execute("""CREATE INDEX IF NOT EXISTS pulse_ranking_top
        ON pulse_ranking(tenant,scope,score DESC,owner)""")


def _project_points(items):
    # Mirror projectPoints.ts. Only server-verified saved reviews count.
    seen = set()
    points = 0
    for item in items:
        review = item.get("review") or {}
        amount = review.get("points")
        if (review.get("control_verified") is not True or review.get("fork")
                or type(amount) is not int or not 1 <= amount <= 5):
            continue
        repo = (item.get("url") or "").lower().removesuffix("/").removesuffix(".git")
        if repo not in seen and _PROJECT.fullmatch(repo):
            points += amount
            seen.add(repo)
    return points


def _scores(user):
    # Match startedTracks and planetScore using only the latest accepted map.
    # An unselected recommendation must never enroll someone in that profession.
    scores = {}
    journey = latest(user) or {}
    started = set(journey.get("started") or [])
    selected = journey.get("selected")
    started.add(selected)
    completed, total = set(), set()
    for track in journey.get("plan", {}).get("tracks", []):
        key = track["id"]
        done = set(marks(user, key))
        if key not in started and not (track.get("added") or done or journey["played"].get(key)
                                       or journey["done"].get(key)):
            continue
        steps = {step["id"] for step in track["steps"]}
        count, length = len(done & steps), len(steps)
        # JS Math.round for non-negative numbers, including halfway cases.
        score = (2000 * count + length) // (2 * length) if length else 0
        scores[key] = (key, count, length, 0, score)
        completed.update(done & steps)
        total.update(steps)
    projects = _project_points(user.get("portfolio", []))
    planet = selected if selected in scores else next(iter(scores), "all")
    scores["all"] = (planet, len(completed), len(total), projects, len(completed) + projects)
    return scores


def _withdraw(db, owner, user):
    user.pop("leaderboard", None)
    db.execute("DELETE FROM pulse_ranking WHERE tenant=? AND owner=?", (tenant(), owner))


def sync_scores(db, owner, user, *, force=False):
    """Called under the account lock before storing a participating student's state."""
    if not user.get("login") or (user.get("minor") and not user.get("guardian")):
        _withdraw(db, owner, user)
        return
    seed = user["planet_seed"]
    scores = _scores(user)
    # A streak, game or inbox change generally leaves this projection unchanged.
    # In that case issue no extra SQL. Otherwise update only changed directions.
    signature = hashlib.sha256(json.dumps(["verified-v1", seed, scores], sort_keys=True).encode()).hexdigest()
    if not force and user.get("leaderboard") == signature:
        return
    key = (tenant(), owner)
    existing = {row[0]:row[1:] for row in db.execute(
        "SELECT scope,seed,track,completed,total,projects,score FROM pulse_ranking WHERE tenant=? AND owner=?", key)}
    for scope in existing.keys() - scores.keys():
        db.execute("DELETE FROM pulse_ranking WHERE tenant=? AND owner=? AND scope=?", (*key, scope))
    for scope, values in scores.items():
        if existing.get(scope) != (seed, *values):
            db.execute("""INSERT INTO pulse_ranking (tenant,owner,scope,seed,track,completed,total,projects,score)
                VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (tenant,owner,scope) DO UPDATE SET
                seed=excluded.seed,track=excluded.track,completed=excluded.completed,
                total=excluded.total,projects=excluded.projects,score=excluded.score""", (*key, scope, seed, *values))
    user["leaderboard"] = signature


def _current(db):
    table = ("SELECT to_regclass('pulse_ranking_versions')" if db.postgres else
             "SELECT name FROM sqlite_master WHERE type='table' AND name='pulse_ranking_versions'")
    row = db.execute(table).fetchone()
    return bool(row and row[0] and db.execute(
        "SELECT 1 FROM pulse_ranking_versions WHERE tenant=? AND version=2", (tenant(),)).fetchone())


def _upgrade(db):
    """Rebuild legacy public counters exactly once per tenant, before serving a board."""
    if _current(db):
        return
    if db.postgres:
        db.execute("SELECT pg_advisory_xact_lock(83891251)")
        if _current(db):
            return
    _prepare(db)
    db.execute("CREATE TABLE IF NOT EXISTS pulse_ranking_versions (tenant TEXT PRIMARY KEY, version INTEGER NOT NULL)")
    owners = db.execute("SELECT owner FROM pulse_ranking WHERE tenant=? AND scope='all' ORDER BY owner",
                        (tenant(),)).fetchall()
    for (owner,) in owners:
        user = db.one(owner)
        if user and user.get("leaderboard"):
            sync_scores(db, owner, user, force=True)
            db.put_private(owner, user)
        else:
            _withdraw(db, owner, {})
    db.execute("""INSERT INTO pulse_ranking_versions (tenant,version) VALUES (?,2)
                  ON CONFLICT (tenant) DO UPDATE SET version=excluded.version""", (tenant(),))


# Rank only the indexed page. For a viewer outside that page, count strictly
# higher scores with the same index. Rankings, ties, totals and mine are read
# under a single statement snapshot even on a busy PostgreSQL installation.
_BOARD = """WITH leaders AS (
    SELECT owner,seed,track,completed,total,projects,score
    FROM pulse_ranking WHERE tenant=? AND scope=? ORDER BY score DESC,owner LIMIT ?
), ranked AS (
    SELECT *, rank() OVER (ORDER BY score DESC) AS place, 0 AS outside FROM leaders
    UNION ALL
    SELECT owner,seed,track,completed,total,projects,score,
        1+(SELECT count(*) FROM pulse_ranking WHERE tenant=? AND scope=? AND score>me.score), 1
    FROM pulse_ranking me WHERE tenant=? AND scope=? AND owner=?
        AND NOT EXISTS (SELECT 1 FROM leaders WHERE owner=?)
)
SELECT *, (SELECT count(*) FROM pulse_ranking WHERE tenant=? AND scope=?) AS participants
FROM ranked ORDER BY outside, score DESC,owner"""


def _alias(owner):
    digest = hashlib.sha256(("ranking-v1\n" + tenant() + "\n" + owner).encode()).hexdigest()
    return _STARS[int(digest[0], 16)] + " · " + digest[1:7].upper()


def _board(db, owner, enabled, scope):
    result = {"enabled": enabled, "total": 0, "entries": [], "mine": None}
    if not _ready(db):
        return result
    key = (tenant(), scope)
    rows = db.execute(_BOARD, (*key, TOP, *key, *key, owner, owner, *key))
    for ref, seed, track, completed, total, projects, score, place, outside, participants in rows:
        row = dict(name=_alias(ref), seed=seed, track=track, completed=completed, total=total,
                   score=score, place=place, self=ref == owner)
        if scope == "all":
            row["projects"] = projects
        result["total"] = participants
        if not outside:
            result["entries"].append(row)
        if ref == owner:
            result["mine"] = row
    return result


def _check(owner, track):
    if isinstance(owner, LegacyOwner) or test_hr_session.get():
        raise HTTPException(403, "Войди по логину и паролю, чтобы открыть рейтинг.")
    if track not in _SCOPES:
        raise HTTPException(422, "Выбери направление из каталога.")


@router.get("/leaderboard")
def read_board(track: str = "all", owner: str = Depends(student)):
    _check(owner, track)
    with archive(write=False) as db:
        legacy = _ready(db) and not _current(db)
    if legacy:
        with archive() as db:
            _upgrade(db)
    with archive(write=False) as db:
        # Return flags only. Polling should never transfer even the viewer's
        # login, game journal, portfolio or map archive to the ranking service.
        if db.postgres:
            flags = """SELECT login IS NOT NULL, minor, guardian, leaderboard IS NOT NULL
                       FROM pulse_accounts CROSS JOIN LATERAL json_to_record(state::json)
                       AS consent(login text, minor boolean, guardian boolean, leaderboard text)"""
        else:
            flags = """SELECT json_extract(state,'$.login') IS NOT NULL, json_extract(state,'$.minor'),
                       json_extract(state,'$.guardian'), json_extract(state,'$.leaderboard') IS NOT NULL
                       FROM pulse_accounts"""
        row = db.execute(flags + " WHERE tenant=? AND owner=?", (tenant(), owner)).fetchone()
        if not row or not row[0]:
            raise HTTPException(401, "Войди снова.")
        _, minor, guardian, enabled = row
        if minor and not guardian:
            raise HTTPException(403, "Нужно согласие законного представителя.")
        return _board(db, owner, bool(enabled), track)


@router.post("/leaderboard")
def participation(data: Participation, owner: str = Depends(student)):
    _check(owner, data.track)
    with archive() as db:
        _upgrade(db)
        user = account(db, owner)
        if not user.get("login"):
            raise HTTPException(401, "Войди снова.")
        if data.enabled and not user.get("leaderboard"):
            # Old API clients may have registered without initializing a seed.
            if not user.get("planet_seed"):
                user["planet_seed"] = secrets.token_hex(16)
            user["leaderboard"] = True
            db.put(owner, user)
        elif not data.enabled and user.get("leaderboard"):
            _withdraw(db, owner, user)
            db.put(owner, user)
        return _board(db, owner, data.enabled, data.track)
