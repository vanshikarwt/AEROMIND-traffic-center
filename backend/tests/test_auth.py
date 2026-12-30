from datetime import timedelta
from typing import Callable, Dict

from fastapi.testclient import TestClient

from app.api.auth import (
    create_access_token,
    hash_password,
    verify_password,
)


def test_password_hashing_uses_unique_salts() -> None:
    sample = "EphemeralTestSecret#1"
    h1 = hash_password(sample)
    h2 = hash_password(sample)
    assert h1 != h2
    assert h1.startswith("pbkdf2_sha256$")
    assert verify_password(sample, h1) is True
    assert verify_password("WrongSecret", h1) is False
    assert verify_password(sample, "malformed_hash") is False


def test_login_success_and_me_endpoint(
    client: TestClient,
    configure_auth_users: Dict[str, Dict[str, str]],
) -> None:
    creds = configure_auth_users["Traffic Operator"]
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"username": creds["username"], "password": creds["password"]},
    )
    assert login_resp.status_code == 200
    data = login_resp.json()
    assert data["token_type"] == "bearer"
    assert data["username"] == creds["username"]
    assert data["role"] == "Traffic Operator"
    assert data["expires_in"] > 0

    me_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json() == {"username": creds["username"], "role": "Traffic Operator"}


def test_login_invalid_credentials_returns_401(
    client: TestClient,
    configure_auth_users: Dict[str, Dict[str, str]],
) -> None:
    creds = configure_auth_users["Viewer"]
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": creds["username"], "password": "incorrect-password"},
    )
    assert resp.status_code == 401
    assert resp.headers.get("WWW-Authenticate") == "Bearer"


def test_login_rate_limiting_returns_429(
    client: TestClient,
    configure_auth_users: Dict[str, Dict[str, str]],
) -> None:
    creds = configure_auth_users["Admin"]
    for _ in range(5):
        resp = client.post(
            "/api/v1/auth/login",
            json={"username": creds["username"], "password": "wrong-password"},
        )
        assert resp.status_code == 401

    limited = client.post(
        "/api/v1/auth/login",
        json={"username": creds["username"], "password": creds["password"]},
    )
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers


def test_expired_and_tampered_tokens_rejected(
    client: TestClient,
    configure_auth_users: Dict[str, Dict[str, str]],
) -> None:
    creds = configure_auth_users["Admin"]
    expired_token = create_access_token(
        data={"sub": creds["username"], "role": creds["role"]},
        expires_delta=timedelta(seconds=-10),
    )
    resp_expired = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert resp_expired.status_code == 401

    resp_tampered = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}tampered"},
    )
    assert resp_tampered.status_code == 401


def test_missing_or_invalid_scheme_rejected(client: TestClient) -> None:
    assert client.get("/api/v1/auth/me").status_code == 401
    resp = client.get("/api/v1/auth/me", headers={"Authorization": "Basic abc123"})
    assert resp.status_code == 401


def test_rbac_create_intersection_authorization(
    client: TestClient,
    auth_headers: Callable[[str], Dict[str, str]],
) -> None:
    payload = {
        "name": "Intersection Z (Test)",
        "latitude": 40.75,
        "longitude": -73.99,
        "status": "active",
    }

    assert client.post("/api/v1/intersections", json=payload).status_code == 401
    assert (
        client.post(
            "/api/v1/intersections",
            json=payload,
            headers=auth_headers("Viewer"),
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/intersections",
            json=payload,
            headers=auth_headers("Traffic Operator"),
        ).status_code
        == 403
    )
    created = client.post(
        "/api/v1/intersections",
        json=payload,
        headers=auth_headers("Admin"),
    )
    assert created.status_code == 201
    assert created.json()["name"] == "Intersection Z (Test)"
