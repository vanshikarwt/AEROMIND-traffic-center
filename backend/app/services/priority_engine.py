import heapq
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.traffic import (
    EmergencyPreemptionLog,
    GreenCorridor,
    SignalOverride,
)
from app.services.network_manager import NETWORK_GRAPH, get_edge_weight

DEFAULT_CORRIDOR_LANE = "Northbound (L1)"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(value: datetime) -> datetime:
    """Normalize naive datetimes returned by SQLite back to timezone-aware UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def find_shortest_path(start: int, end: int) -> Tuple[List[int], int]:
    """Compute the shortest directed route and travel time (seconds) via Dijkstra."""
    if start not in NETWORK_GRAPH and start != end:
        return [], 0

    queue: List[Tuple[int, int, List[int]]] = [(0, start, [start])]
    visited = set()

    while queue:
        cost, node, path = heapq.heappop(queue)
        if node in visited:
            continue
        visited.add(node)

        if node == end:
            return path, cost

        for neighbor, weight in NETWORK_GRAPH.get(node, []):
            if neighbor not in visited:
                heapq.heappush(queue, (cost + weight, neighbor, path + [neighbor]))

    return [], 0


def cleanup_expired_state(db: Session) -> None:
    """Remove expired simulated overrides and green corridors from the database."""
    now = _utc_now()
    db.query(SignalOverride).filter(SignalOverride.expires_at <= now).delete(
        synchronize_session=False
    )
    db.query(GreenCorridor).filter(GreenCorridor.expires_at <= now).delete(
        synchronize_session=False
    )
    db.commit()


def get_active_override(db: Session, intersection_id: int) -> Optional[SignalOverride]:
    """Return the active (non-expired) simulated SignalOverride for an intersection."""
    override = (
        db.query(SignalOverride)
        .filter(SignalOverride.intersection_id == intersection_id)
        .first()
    )
    if override is None:
        return None
    if _ensure_utc(override.expires_at) <= _utc_now():
        db.delete(override)
        db.commit()
        return None
    return override


def get_first_active_override(db: Session) -> Optional[SignalOverride]:
    """Return the most recently created active simulated override, if any."""
    cleanup_expired_state(db)
    return (
        db.query(SignalOverride)
        .order_by(SignalOverride.created_at.desc())
        .first()
    )


def get_active_corridor(db: Session) -> Optional[Dict[str, Any]]:
    """Return the active simulated green corridor metadata from the database."""
    cleanup_expired_state(db)
    corridor = (
        db.query(GreenCorridor)
        .order_by(GreenCorridor.created_at.desc())
        .first()
    )
    if corridor is None:
        return None
    try:
        path = json.loads(corridor.path_json)
        if not isinstance(path, list):
            return None
    except json.JSONDecodeError:
        return None

    return {
        "id": corridor.id,
        "path": [int(node_id) for node_id in path],
        "total_travel_time_seconds": corridor.total_travel_time_seconds,
        "is_simulated": corridor.is_simulated,
        "triggered_by": corridor.triggered_by,
        "created_at": _ensure_utc(corridor.created_at),
        "expires_at": _ensure_utc(corridor.expires_at),
    }


def activate_emergency_override(
    db: Session,
    intersection_id: int,
    target_lane: str,
    vehicle_type: str,
    triggered_by: Optional[str] = None,
    is_simulated: bool = True,
    notes: Optional[str] = None,
    ttl_seconds: Optional[int] = None,
) -> EmergencyPreemptionLog:
    """
    Persist a simulated emergency signal override and write an audit log entry.

    NOTE: Simulation only; does not control physical traffic signal infrastructure.
    """
    now = _utc_now()
    ttl = ttl_seconds if ttl_seconds is not None else settings.OVERRIDE_TTL_SECONDS
    expires_at = now + timedelta(seconds=max(10, int(ttl)))

    existing = (
        db.query(SignalOverride)
        .filter(SignalOverride.intersection_id == intersection_id)
        .first()
    )
    if existing:
        existing.target_lane = target_lane
        existing.vehicle_type = vehicle_type
        existing.is_simulated = is_simulated
        existing.triggered_by = triggered_by
        existing.created_at = now
        existing.expires_at = expires_at
    else:
        db.add(
            SignalOverride(
                intersection_id=intersection_id,
                target_lane=target_lane,
                vehicle_type=vehicle_type,
                is_simulated=is_simulated,
                triggered_by=triggered_by,
                created_at=now,
                expires_at=expires_at,
            )
        )

    log_entry = EmergencyPreemptionLog(
        intersection_id=intersection_id,
        vehicle_type=vehicle_type,
        lane=target_lane,
        is_simulated=is_simulated,
        triggered_by=triggered_by,
        notes=notes,
        timestamp=now,
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)
    return log_entry


def activate_green_corridor(
    db: Session,
    start_intersection_id: int,
    end_intersection_id: int,
    vehicle_type: str = "Emergency Vehicle (Simulated)",
    triggered_by: Optional[str] = None,
    is_simulated: bool = True,
    ttl_seconds: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Compute the shortest simulated emergency corridor route, persist it to the
    database, and activate simulated overrides along the corridor nodes.

    NOTE: Simulation only; does not connect to live traffic infrastructure.
    """
    path, total_cost = find_shortest_path(start_intersection_id, end_intersection_id)
    if not path or len(path) <= 1:
        return {
            "path": path,
            "total_travel_time_seconds": total_cost,
            "scheduled_pre_clearances": [],
            "expires_at": None,
            "is_simulated": is_simulated,
        }

    now = _utc_now()
    ttl = ttl_seconds if ttl_seconds is not None else settings.CORRIDOR_TTL_SECONDS
    expires_at = now + timedelta(seconds=max(10, int(ttl)))

    cleanup_expired_state(db)
    corridor = GreenCorridor(
        start_intersection_id=start_intersection_id,
        end_intersection_id=end_intersection_id,
        path_json=json.dumps(path),
        total_travel_time_seconds=total_cost,
        is_simulated=is_simulated,
        triggered_by=triggered_by,
        created_at=now,
        expires_at=expires_at,
    )
    db.add(corridor)

    scheduled: List[Dict[str, Any]] = []
    accumulated_time = 0
    for idx in range(1, len(path)):
        node_id = path[idx]
        weight = get_edge_weight(path[idx - 1], node_id) or 45
        accumulated_time += weight
        trigger_delay = max(0.0, float(accumulated_time - 30))

        scheduled.append(
            {
                "intersection_id": node_id,
                "estimated_arrival_seconds": accumulated_time,
                "pre_clearance_trigger_delay_seconds": trigger_delay,
            }
        )

    # Persist the immediate corridor override at the origin and audit log entry
    activate_emergency_override(
        db=db,
        intersection_id=path[0],
        target_lane=DEFAULT_CORRIDOR_LANE,
        vehicle_type=vehicle_type,
        triggered_by=triggered_by,
        is_simulated=is_simulated,
        notes=f"Simulated green corridor {' -> '.join(str(n) for n in path)}",
        ttl_seconds=ttl,
    )

    return {
        "path": path,
        "total_travel_time_seconds": total_cost,
        "scheduled_pre_clearances": scheduled,
        "expires_at": expires_at,
        "is_simulated": is_simulated,
    }
