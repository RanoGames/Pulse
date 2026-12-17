"""Server-owned partner registry. The public selector never grants HR access."""
from contextvars import ContextVar
from functools import lru_cache
import hashlib
import json
import os
import re


current = ContextVar("hr_partner", default="")


class InvalidPartners(ValueError):
    """No submitted value or secret is safe to include in a config error."""


def _unique(pairs):
    mapping = dict(pairs)
    if len(pairs) != len(mapping):
        raise InvalidPartners()
    return mapping


@lru_cache(maxsize=1)
def _parse(raw, primary):
    try:
        rows = json.loads(raw, object_pairs_hook=_unique)
    except (ValueError, RecursionError):
        raise InvalidPartners() from None
    if not isinstance(rows, dict) or len(rows) > 100:
        raise InvalidPartners()
    names = {primary.casefold()}
    tokens = set()
    for code, row in rows.items():
        if (not re.fullmatch(r"[a-z][a-z0-9-]{0,39}", code)
                or not isinstance(row, dict) or row.keys() != {"name", "token"}):
            raise InvalidPartners()
        name, token = row["name"], row["token"]
        if (not isinstance(name, str) or not name.isprintable() or not 1 <= len(name) <= 64
                or name != name.strip() or name.casefold() in names
                or not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9._~-]{24,256}", token)
                or token in tokens):
            raise InvalidPartners()
        names.add(name.casefold())
        tokens.add(token)
    labels = [*rows, primary, *(r["name"] for r in rows.values())]
    if any(key in public for key in tokens for public in labels):
        raise InvalidPartners()
    return rows


def primary_name():
    return os.getenv("PULSE_HR_NAME", "").strip() or "Основной партнёр"


def registry():
    return _parse(os.getenv("PULSE_HR_PARTNERS") or "{}", primary_name())


def directory():
    return [{"id": "", "name": primary_name()},
            *({"id": code, "name": row["name"]} for code, row in registry().items())]


def identity():
    code = current.get()
    return {"id": code, "name": registry()[code]["name"] if code else primary_name()}


def workspace(primary):
    code = current.get()
    if not code:
        return primary
    # Keep the original deployment and test namespaces intact. A partner code is
    # a stable per-deployment identifier, independent of key rotation / renames.
    digest = hashlib.sha256(json.dumps([primary, code]).encode()).hexdigest()
    return "hr-partner-v1:" + digest
