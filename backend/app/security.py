"""Password hashing, HttpOnly signed sessions, CSRF protection, and rate limiting."""

import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from .config import get_settings
from .db import get_db
from .models import UserPublic

SESSION_COOKIE_NAME = "property_ai_session"
CSRF_COOKIE_NAME = "property_ai_csrf"
CSRF_HEADER_NAME = "x-csrf-token"
DEFAULT_WORKSPACE_USER_ID = "workspace_default"

# Simple in-process sliding-window rate limiter (per IP + route bucket)
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def hash_password(password: str) -> str:
    """Hash a password with scrypt and a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(derived).decode()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored scrypt hash in constant time."""
    try:
        algo, salt_b64, hash_b64 = stored_hash.split("$", 2)
        if algo != "scrypt":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(hash_b64)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _serializer() -> URLSafeTimedSerializer:
    settings = get_settings()
    return URLSafeTimedSerializer(settings.session_secret, salt="property-ai-session")


def create_session_token(user_id: str, csrf_token: str) -> str:
    return _serializer().dumps({"uid": user_id, "csrf": csrf_token})


def decode_session_token(token: str) -> dict[str, Any] | None:
    settings = get_settings()
    try:
        data = _serializer().loads(token, max_age=settings.session_ttl_seconds)
        if isinstance(data, dict) and "uid" in data and "csrf" in data:
            return data
        return None
    except (BadSignature, SignatureExpired):
        return None


def enforce_rate_limit(request: Request, bucket: str, max_requests: int, window_seconds: int) -> None:
    """Sliding-window rate limiter keyed by client IP and bucket."""
    client_ip = request.client.host if request.client else "unknown"
    key = f"{bucket}:{client_ip}"
    now = time.monotonic()
    q = _rate_buckets[key]
    while q and (now - q[0]) > window_seconds:
        q.popleft()
    if len(q) >= max_requests:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please wait a moment and try again.",
        )
    q.append(now)


def get_current_session(request: Request) -> dict[str, Any]:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    payload = decode_session_token(token)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired or invalid.")
    return payload


def get_current_user(request: Request) -> UserPublic:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return UserPublic(
            id=DEFAULT_WORKSPACE_USER_ID,
            email="inspector@property.local",
            full_name="Property Inspector",
            created_at="2026-01-01T00:00:00+00:00",
        )
    payload = decode_session_token(token)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired or invalid.")
    db = get_db()
    user_doc = db.users.find_one({"id": payload["uid"]}, {"_id": 0, "password_hash": 0})
    if not user_doc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account not found.")
    return UserPublic(**user_doc)


def verify_csrf(request: Request) -> None:
    """Validate double-submit CSRF token when a signed session cookie is present."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return
    session = decode_session_token(token)
    if not session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired or invalid.")
    header_token = request.headers.get(CSRF_HEADER_NAME)
    cookie_token = request.cookies.get(CSRF_COOKIE_NAME)
    session_csrf = session.get("csrf")
    if (
        not header_token
        or not cookie_token
        or not session_csrf
        or not hmac.compare_digest(header_token, session_csrf)
        or not hmac.compare_digest(cookie_token, session_csrf)
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid or missing CSRF token.")
