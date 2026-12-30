import json
from datetime import datetime, timedelta, timezone
from typing import Callable, Dict

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.traffic import Intersection, TrafficLog


def test_health_check_reports_connected_db(client: TestClient) -> None:
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"
    assert body["simulation_mode"] is True
    assert body["ai_detection_enabled"] is False


def test_list_intersections_and_404_logs(
    client: TestClient,
    seed_intersections: None,
) -> None:
    resp = client.get("/api/v1/intersections")
    assert resp.status_code == 200
    nodes = resp.json()
    assert len(nodes) == 6
    assert nodes[0]["id"] == 1

    assert client.get("/api/v1/intersections/999/logs").status_code == 404
    assert client.get("/api/v1/intersections/1/logs").json() == []


def test_grid_telemetry_never_fabricates_random_readings(
    client: TestClient,
    seed_intersections: None,
) -> None:
    resp = client.get("/api/v1/network/grid-telemetry")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["nodes"]) == 6
    assert data["network_congestion_index"] == 0.0
    assert data["active_preemption"] is None
    assert data["green_corridor_path"] is None
    for node in data["nodes"]:
        assert node["has_recent_telemetry"] is False
        assert node["data_source"] == "insufficient_data"
        assert node["density_percentage"] == 0.0
        assert node["vehicle_count"] == 0


def test_signal_state_recommendation_is_deterministic_and_labeled(
    client: TestClient,
    seed_intersections: None,
) -> None:
    r1 = client.get("/api/v1/intersections/1/signal-state")
    r2 = client.get("/api/v1/intersections/1/signal-state")
    assert r1.status_code == 200
    assert r2.status_code == 200
    d1, d2 = r1.json(), r2.json()
    assert d1 == d2
    assert d1["is_simulated"] is True
    assert d1["override_active"] is False
    assert 15 <= d1["green_time_seconds"] <= 60
    assert len(d1["lanes"]) == 4


def test_green_corridor_post_auth_validation_and_persistence(
    client: TestClient,
    seed_intersections: None,
    auth_headers: Callable[[str], Dict[str, str]],
) -> None:
    payload = {
        "start_intersection_id": 1,
        "end_intersection_id": 5,
        "vehicle_type": "Ambulance (Simulated)",
    }

    # GET is no longer allowed for state-changing corridor creation
    assert client.get("/api/v1/network/green-corridor").status_code == 405

    # RBAC checks
    assert client.post("/api/v1/network/green-corridor", json=payload).status_code == 401
    assert (
        client.post(
            "/api/v1/network/green-corridor",
            json=payload,
            headers=auth_headers("Viewer"),
        ).status_code
        == 403
    )

    # Identical origin and destination rejected
    bad = client.post(
        "/api/v1/network/green-corridor",
        json={"start_intersection_id": 1, "end_intersection_id": 1},
        headers=auth_headers("Traffic Operator"),
    )
    assert bad.status_code == 422

    # Valid corridor persists in DB and surfaces in grid telemetry & signal state
    ok = client.post(
        "/api/v1/network/green-corridor",
        json=payload,
        headers=auth_headers("Traffic Operator"),
    )
    assert ok.status_code == 201
    body = ok.json()
    assert body["path"] == [1, 4, 5]
    assert body["total_travel_time_seconds"] == 120
    assert body["is_simulated"] is True

    telemetry = client.get("/api/v1/network/grid-telemetry").json()
    assert telemetry["green_corridor_path"] == [1, 4, 5]
    assert telemetry["active_preemption"]["intersection_id"] == 1
    assert telemetry["active_preemption"]["is_simulated"] is True

    sig = client.get("/api/v1/intersections/1/signal-state").json()
    assert sig["override_active"] is True
    assert sig["override_vehicle_type"] == "Ambulance (Simulated)"


def test_video_upload_validation_and_simulated_provenance(
    client: TestClient,
    seed_intersections: None,
    auth_headers: Callable[[str], Dict[str, str]],
) -> None:
    valid_polygon = json.dumps([[50, 50], [300, 50], [300, 300], [50, 300]])

    # Unauthorized upload
    unauth = client.post(
        "/api/v1/intersections/1/process",
        files={"file": ("clip.mp4", b"fake-video-bytes", "video/mp4")},
        data={"lane_polygon": valid_polygon},
    )
    assert unauth.status_code == 401

    headers = auth_headers("Traffic Operator")

    # Unsupported extension
    bad_ext = client.post(
        "/api/v1/intersections/1/process",
        files={"file": ("malware.exe", b"bytes", "application/octet-stream")},
        data={"lane_polygon": valid_polygon},
        headers=headers,
    )
    assert bad_ext.status_code == 400

    # Empty video
    empty_file = client.post(
        "/api/v1/intersections/1/process",
        files={"file": ("empty.mp4", b"", "video/mp4")},
        data={"lane_polygon": valid_polygon},
        headers=headers,
    )
    assert empty_file.status_code == 400

    # Bad MIME type
    bad_mime = client.post(
        "/api/v1/intersections/1/process",
        files={"file": ("clip.mp4", b"<html></html>", "text/html")},
        data={"lane_polygon": valid_polygon},
        headers=headers,
    )
    assert bad_mime.status_code == 400

    # Invalid polygon
    bad_poly = client.post(
        "/api/v1/intersections/1/process",
        files={"file": ("clip.mp4", b"video-data", "video/mp4")},
        data={"lane_polygon": json.dumps({"not": "a list"})},
        headers=headers,
    )
    assert bad_poly.status_code == 400

    # Valid upload (SIMULATION_MODE=true, AI disabled) -> honestly marked simulated
    ok = client.post(
        "/api/v1/intersections/1/process",
        files={"file": ("emergency_ambulance.mp4", b"sample-bytes", "video/mp4")},
        data={"lane_polygon": valid_polygon},
        headers=headers,
    )
    assert ok.status_code == 201
    log = ok.json()
    assert log["data_source"] == "simulated"
    assert log["is_simulated"] is True

    # Ensure filename keyword "emergency_ambulance" does NOT trigger fake override
    sig = client.get("/api/v1/intersections/1/signal-state").json()
    assert sig["override_active"] is False


def test_forecast_respects_simulation_mode_and_real_logs(
    client: TestClient,
    db_session: Session,
    seed_intersections: None,
) -> None:
    # With simulation enabled and empty DB -> explicitly labeled simulated baseline
    sim = client.get("/api/v1/analytics/forecast/1")
    assert sim.status_code == 200
    assert sim.json()["is_simulated"] is True
    assert sim.json()["data_source"] == "simulated"
    assert len(sim.json()["forecast"]) == 3

    # With simulation disabled and empty DB -> no fabricated points
    prev = settings.SIMULATION_MODE
    settings.SIMULATION_MODE = False
    try:
        insuff = client.get("/api/v1/analytics/forecast/1")
        assert insuff.status_code == 200
        assert insuff.json()["data_source"] == "insufficient_data"
        assert insuff.json()["forecast"] == []
    finally:
        settings.SIMULATION_MODE = prev

    # With >= 5 non-simulated logs -> real forecast with density capped at 100
    now = datetime.now(timezone.utc)
    for i in range(6):
        db_session.add(
            TrafficLog(
                intersection_id=1,
                vehicle_count=10 + i * 3,
                density=(40 + i * 10) / 100.0,
                density_percentage=float(min(100, 40 + i * 10)),
                queue_length_pixels=120.0,
                congestion_level="Medium",
                data_source="yolo",
                is_simulated=False,
                timestamp=now - timedelta(minutes=(6 - i) * 5),
            )
        )
    db_session.commit()

    real = client.get("/api/v1/analytics/forecast/1").json()
    assert real["data_source"] == "yolo"
    assert real["is_simulated"] is False
    assert all(0.0 <= pt["density"] <= 100.0 for pt in real["forecast"])


def test_database_cascade_delete_enforced_on_sqlite(
    db_session: Session,
    seed_intersections: None,
) -> None:
    db_session.add(
        TrafficLog(
            intersection_id=1,
            vehicle_count=5,
            density=0.2,
            density_percentage=20.0,
            queue_length_pixels=10.0,
            congestion_level="Low",
            data_source="simulated",
            is_simulated=True,
        )
    )
    db_session.commit()
    assert db_session.query(TrafficLog).filter(TrafficLog.intersection_id == 1).count() == 1

    intersection = db_session.query(Intersection).filter(Intersection.id == 1).first()
    assert intersection is not None
    db_session.delete(intersection)
    db_session.commit()

    assert db_session.query(TrafficLog).filter(TrafficLog.intersection_id == 1).count() == 0
