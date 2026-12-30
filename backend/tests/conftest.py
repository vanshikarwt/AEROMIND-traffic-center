import os
import secrets
from typing import Callable, Dict, Generator

import pytest

# Configure isolated test environment before importing application modules
os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["SIMULATION_MODE"] = "true"
os.environ["ENABLE_AI_DETECTION"] = "false"
os.environ["JWT_SECRET_KEY"] = secrets.token_urlsafe(48)
os.environ["LOGIN_RATE_LIMIT_MAX_ATTEMPTS"] = "5"
os.environ["LOGIN_RATE_LIMIT_WINDOW_SECONDS"] = "60"

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

import app.models.traffic  # noqa: E402, F401 - register all SQLAlchemy models
from app.api import auth as auth_module  # noqa: E402
from app.core.database import Base, SessionLocal, engine, get_db  # noqa: E402
from app.main import DEFAULT_INTERSECTIONS, app  # noqa: E402
from app.models.traffic import Intersection  # noqa: E402


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide an isolated in-memory SQLite session per test."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to the isolated test DB session."""

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def seed_intersections(db_session: Session) -> None:
    """Seed the six default demo intersections into the isolated test database."""
    for item in DEFAULT_INTERSECTIONS:
        db_session.add(Intersection(**item))
    db_session.commit()


@pytest.fixture()
def test_credentials() -> Dict[str, Dict[str, str]]:
    """Generate ephemeral runtime-only test credentials (no static secrets in code)."""
    return {
        "Admin": {"username": "test_admin", "password": secrets.token_urlsafe(12), "role": "Admin"},
        "Traffic Operator": {
            "username": "test_operator",
            "password": secrets.token_urlsafe(12),
            "role": "Traffic Operator",
        },
        "Viewer": {"username": "test_viewer", "password": secrets.token_urlsafe(12), "role": "Viewer"},
    }


@pytest.fixture()
def configure_auth_users(
    test_credentials: Dict[str, Dict[str, str]],
) -> Generator[Dict[str, Dict[str, str]], None, None]:
    """Temporarily populate auth.USERS with hashed ephemeral test accounts and clear rate limits."""
    original_users = auth_module.USERS.copy()
    auth_module.USERS.clear()
    for entry in test_credentials.values():
        auth_module.USERS[entry["username"]] = {
            "username": entry["username"],
            "password_hash": auth_module.hash_password(entry["password"]),
            "role": entry["role"],
        }
    auth_module.login_rate_limiter._attempts.clear()
    try:
        yield test_credentials
    finally:
        auth_module.USERS.clear()
        auth_module.USERS.update(original_users)
        auth_module.login_rate_limiter._attempts.clear()


@pytest.fixture()
def auth_headers(
    configure_auth_users: Dict[str, Dict[str, str]],
) -> Callable[[str], Dict[str, str]]:
    """Return a helper that creates valid Bearer Authorization headers for a given role."""

    def _make_headers(role: str = "Admin") -> Dict[str, str]:
        entry = configure_auth_users[role]
        token = auth_module.create_access_token(
            data={"sub": entry["username"], "role": entry["role"]}
        )
        return {"Authorization": f"Bearer {token}"}

    return _make_headers
