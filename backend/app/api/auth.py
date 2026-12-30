import hashlib
import hmac
import json
import logging
import os
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Deque, Dict, Optional, Tuple

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from app.core.config import settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Authentication"])

bearer_scheme = HTTPBearer(auto_error=False)

PBKDF2_ALGORITHM = "sha256"
PBKDF2_ITERATIONS = 310_000
PBKDF2_SCHEME = "pbkdf2_sha256"

ROLE_HIERARCHY: Dict[str, int] = {
    "Admin": 3,
    "Traffic Operator": 2,
    "Viewer": 1,
}


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a unique random per-user salt."""
    if not password:
        raise ValueError("Password must not be empty.")
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        PBKDF2_ALGORITHM,
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
    )
    return f"{PBKDF2_SCHEME}${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Verify a plain password against a salted PBKDF2 hash in constant time."""
    if not plain_password or not stored_hash:
        return False
    try:
        scheme, iterations_str, salt_hex, expected_hex = stored_hash.split("$", 3)
        if scheme != PBKDF2_SCHEME:
            return False
        iterations = int(iterations_str)
        if iterations < 100_000:
            return False
        salt = bytes.fromhex(salt_hex)
        expected_digest = bytes.fromhex(expected_hex)
    except (ValueError, TypeError):
        return False

    actual_digest = hashlib.pbkdf2_hmac(
        PBKDF2_ALGORITHM,
        plain_password.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(actual_digest, expected_digest)


def _load_users_from_env() -> Dict[str, Dict[str, str]]:
    """
    Load pre-hashed user accounts from AUTH_USERS_JSON environment variable.

    Expected format (JSON object keyed by username):
      {"alice": {"password_hash": "pbkdf2_sha256$...", "role": "Admin"}}

    No credentials or plain-text passwords are ever hardcoded in source control.
    This interim store will be backed by a SQLAlchemy User table in Phase 3.
    """
    raw = os.getenv("AUTH_USERS_JSON", "").strip()
    if not raw:
        logger.warning(
            "AUTH_USERS_JSON is not configured; authentication will reject logins until configured."
        )
        return {}

    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        logger.error("AUTH_USERS_JSON is not valid JSON; ignoring user configuration.")
        return {}

    if not isinstance(parsed, dict):
        logger.error("AUTH_USERS_JSON must be a JSON object keyed by username.")
        return {}

    loaded: Dict[str, Dict[str, str]] = {}
    for username, record in parsed.items():
        if not isinstance(username, str) or not isinstance(record, dict):
            continue
        password_hash = record.get("password_hash")
        role = record.get("role")
        if (
            not isinstance(password_hash, str)
            or not password_hash.startswith(f"{PBKDF2_SCHEME}$")
            or role not in ROLE_HIERARCHY
        ):
            logger.warning("Skipping invalid user entry in AUTH_USERS_JSON for username=%r.", username)
            continue
        loaded[username] = {
            "username": username,
            "password_hash": password_hash,
            "role": role,
        }
    return loaded


USERS: Dict[str, Dict[str, str]] = _load_users_from_env()


class LoginRateLimiter:
    """
    Thread-safe in-memory sliding-window rate limiter for login attempts.
    NOTE: For multi-worker production deployments, replace with a shared store (e.g., Redis).
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._attempts: Dict[Tuple[str, str], Deque[float]] = defaultdict(deque)

    def _prune(self, queue: Deque[float], now: float, window_seconds: int) -> None:
        cutoff = now - window_seconds
        while queue and queue[0] <= cutoff:
            queue.popleft()

    def check_allowed(self, key: Tuple[str, str]) -> Optional[int]:
        """Return None if allowed, or retry-after seconds if rate-limited."""
        now = time.monotonic()
        window = settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS
        limit = settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS

        with self._lock:
            queue = self._attempts[key]
            self._prune(queue, now, window)
            if len(queue) >= limit:
                retry_after = max(1, int(window - (now - queue[0])) + 1)
                return retry_after
            return None

    def record_failure(self, key: Tuple[str, str]) -> None:
        now = time.monotonic()
        window = settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS
        with self._lock:
            queue = self._attempts[key]
            self._prune(queue, now, window)
            queue.append(now)

    def reset(self, key: Tuple[str, str]) -> None:
        with self._lock:
            self._attempts.pop(key, None)


login_rate_limiter = LoginRateLimiter()


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=128)
    password: str = Field(..., min_length=1, max_length=256)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    username: str
    role: str


class CurrentUserResponse(BaseModel):
    username: str
    role: str


def _get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _public_user(user: Dict[str, str]) -> Dict[str, str]:
    """Return a sanitized user dict excluding sensitive fields like password_hash."""
    return {"username": user["username"], "role": user["role"]}


def create_access_token(
    data: Dict[str, Any],
    expires_delta: Optional[timedelta] = None,
) -> str:
    """Create a signed JWT with expiration, issued-at, issuer, and unique token ID."""
    now = datetime.now(timezone.utc)
    delta = expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    expire = now + delta

    to_encode = {
        **data,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "iss": settings.PROJECT_NAME,
        "jti": secrets.token_hex(16),
    }
    return jwt.encode(
        to_encode,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def _decode_access_token(token: str) -> Dict[str, Any]:
    return jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
        issuer=settings.PROJECT_NAME,
        options={"require": ["sub", "role", "exp", "iat"]},
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request) -> TokenResponse:
    """Authenticate a user and return a short-lived signed JWT bearer token."""
    username = payload.username.strip()
    rate_key = (_get_client_ip(request), username.lower())

    retry_after = login_rate_limiter.check_allowed(rate_key)
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = USERS.get(username)
    if not user or not verify_password(payload.password, user["password_hash"]):
        login_rate_limiter.record_failure(rate_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    login_rate_limiter.reset(rate_key)
    expires_delta = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user["username"], "role": user["role"]},
        expires_delta=expires_delta,
    )
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=int(expires_delta.total_seconds()),
        username=user["username"],
        role=user["role"],
    )


def get_current_active_operator(required_role: str) -> Callable[..., Dict[str, str]]:
    """FastAPI dependency enforcing valid JWT authentication and minimum RBAC role."""
    if required_role not in ROLE_HIERARCHY:
        raise ValueError(f"Unknown required_role: {required_role!r}")

    def dependency(
        credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    ) -> Dict[str, str]:
        if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication credentials missing or invalid scheme",
                headers={"WWW-Authenticate": "Bearer"},
            )

        try:
            payload = _decode_access_token(credentials.credentials)
            username = payload.get("sub")
            role = payload.get("role")
            if not isinstance(username, str) or not isinstance(role, str):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid credentials payload",
                    headers={"WWW-Authenticate": "Bearer"},
                )
        except jwt.ExpiredSignatureError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication token has expired",
                headers={"WWW-Authenticate": "Bearer"},
            )
        except jwt.PyJWTError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not validate credentials",
                headers={"WWW-Authenticate": "Bearer"},
            )

        user = USERS.get(username)
        if not user or user["role"] != role:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found or role mismatch",
                headers={"WWW-Authenticate": "Bearer"},
            )

        if ROLE_HIERARCHY.get(role, 0) < ROLE_HIERARCHY[required_role]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Forbidden: Insufficient privileges",
            )

        return _public_user(user)

    return dependency


@router.get("/me", response_model=CurrentUserResponse)
def get_current_user_info(
    current_user: Dict[str, str] = Depends(get_current_active_operator("Viewer")),
) -> CurrentUserResponse:
    """Return the authenticated user's username and role."""
    return CurrentUserResponse(**current_user)
