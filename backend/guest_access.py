"""Stateless, browser-only access to the curriculum. Never a cabinet credential."""
import hashlib
import hmac
import os
import re
import secrets
import time

from fastapi import HTTPException, Request, Response

import economy
from cabinet_store import tenant, test_hr_session


MAX_AGE = 180 * 24 * 60 * 60
_TICKET = re.compile(r"([0-9a-f]{16})\.([0-9]{1,12})\.([0-9a-f]{64})")
# A new plan endpoint must opt in explicitly. A guest has no server-side
# archive, cannot consent to sharing, and never receives a student token.
_LESSONS = {
    "GET": frozenset(("/api/v1/plan/directions", "/api/v1/ai/allowance")),
    "POST": frozenset((
        "/api/interview", "/api/v1/interview", "/api/v1/plan",
        "/api/v1/plan/extend", "/api/v1/plan/add-direction", "/api/v1/plan/admission",
        "/api/v1/plan/interpret", "/api/v1/plan/ask", "/api/v1/plan/adjust",
        "/api/v1/plan/feed", "/api/v1/plan/clarify", "/api/v1/plan/rehearse",
        "/api/v1/plan/jobs", "/api/v1/plan/vacancy",
    )),
}


def _secure(request: Request) -> bool:
    # TLS may terminate at nginx. Plain cookies are for local HTTP only.
    proxy = os.getenv("PULSE_TRUSTED_PROXY", "").strip()
    return (request.url.scheme == "https"
            or request.url.hostname not in ("localhost", "127.0.0.1", "::1", "testserver")
            or os.getenv("PULSE_PUBLIC_BASE_URL", "").strip().lower().startswith("https://")
            or bool(proxy and request.client and request.client.host == proxy))


def _cookie(scope: str, secure: bool) -> str:
    # Switching partners in two tabs must not replace the first guest.
    namespace = hashlib.sha256(scope.encode()).hexdigest()[:16]
    return ("__Host-" if secure else "") + "pulse-guest-" + namespace


def _signature(scope: str, guest: str, expiry: str) -> str:
    return economy.digest("browser-guest/v1", scope, guest, expiry)


def _read(request: Request, name: str, scope: str, now: int) -> str | None:
    match = _TICKET.fullmatch(request.cookies.get(name, ""))
    if not match:
        return None
    guest, expiry, signature = match.groups()
    if int(expiry) <= now or not hmac.compare_digest(signature, _signature(scope, guest, expiry)):
        return None
    return guest


def _requested(request: Request) -> bool:
    return (not test_hr_session.get() and "authorization" not in request.headers
            and request.headers.get("Sec-Fetch-Site") in (None, "same-origin", "none")
            and request.headers.getlist("X-Pulse-Guest") == ["1"])


def open_profile(request: Request, response: Response) -> dict[str, str]:
    if not _requested(request):
        raise HTTPException(403, "Гостевой профиль открывается отдельно от аккаунта.")
    scope, secure, now = tenant(), _secure(request), int(time.time())
    name = _cookie(scope, secure)
    guest = _read(request, name, scope, now) or secrets.token_hex(8)
    expiry = str(now + MAX_AGE)
    value = f"{guest}.{expiry}.{_signature(scope, guest, expiry)}"
    response.set_cookie(name, value, max_age=MAX_AGE, path="/", secure=secure,
                        httponly=True, samesite="lax")
    return {"id": guest}


def allows(request: Request) -> bool:
    if (not _requested(request)
            or request.url.path.rstrip("/") not in _LESSONS.get(request.method, ())):
        return False
    scope = tenant()
    return _read(request, _cookie(scope, _secure(request)), scope, int(time.time())) is not None
