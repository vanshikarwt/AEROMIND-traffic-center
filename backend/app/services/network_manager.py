from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.traffic import Intersection, NetworkPropagationLog

# Directed simulated network graph: origin_id -> list of (target_id, travel_time_seconds)
# 1: Intersection A (Broadway & 42nd)
# 2: Intersection B (5th Ave & 34th)
# 3: Intersection C (FDR Drive & E 34th)
# 4: Intersection D (Madison Ave & 57th)
# 5: Intersection E (Lexington & 86th)
# 6: Intersection F (7th Ave & 23rd St)
NETWORK_GRAPH: Dict[int, List[Tuple[int, int]]] = {
    1: [(2, 45), (4, 60)],  # A -> B, D
    2: [(3, 45)],           # B -> C
    3: [(5, 45)],           # C -> E
    4: [(5, 60), (6, 45)],  # D -> E, F
    5: [(6, 45)],           # E -> F
    6: [(1, 45)],           # F -> A
}

CONGESTION_PROPAGATION_FACTOR: Dict[str, float] = {
    "Critical": 0.9,
    "Heavy": 0.8,
    "Medium": 0.5,
    "Low": 0.2,
}


def get_edge_weight(source_id: int, target_id: int) -> Optional[int]:
    """Return the simulated travel time (seconds) for a direct edge, or None if absent."""
    for neighbor, travel_time in NETWORK_GRAPH.get(source_id, []):
        if neighbor == target_id:
            return travel_time
    return None


def broadcast_traffic_propagation(
    db: Session,
    origin_intersection_id: int,
    vehicle_count: int,
    congestion_level: str,
    is_simulated: bool = True,
) -> List[NetworkPropagationLog]:
    """
    Estimate downstream traffic volume arriving at neighboring intersections
    and persist NetworkPropagationLog rows (skips missing target nodes safely).
    """
    downstream_edges = NETWORK_GRAPH.get(origin_intersection_id, [])
    if not downstream_edges:
        return []

    safe_count = max(0, int(vehicle_count))
    factor = CONGESTION_PROPAGATION_FACTOR.get(congestion_level, 0.3)
    total_propagated = safe_count * factor
    vehicles_per_neighbor = round(total_propagated / len(downstream_edges), 2)

    target_ids = [target_id for target_id, _ in downstream_edges]
    existing_ids = {
        row[0]
        for row in db.query(Intersection.id).filter(Intersection.id.in_(target_ids)).all()
    }

    created_logs: List[NetworkPropagationLog] = []
    for target_id, travel_time in downstream_edges:
        if target_id not in existing_ids:
            continue
        log_entry = NetworkPropagationLog(
            origin_intersection_id=origin_intersection_id,
            target_intersection_id=target_id,
            predicted_vehicle_count=vehicles_per_neighbor,
            travel_time_seconds=travel_time,
            is_simulated=is_simulated,
        )
        db.add(log_entry)
        created_logs.append(log_entry)

    if created_logs:
        db.commit()
    return created_logs


def get_recent_incoming_volume(
    db: Session,
    target_intersection_id: int,
    window_minutes: int = 5,
) -> float:
    """Sum predicted incoming vehicle flow targeting an intersection in the recent window."""
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=max(1, int(window_minutes)))
    logs = (
        db.query(NetworkPropagationLog)
        .filter(
            NetworkPropagationLog.target_intersection_id == target_intersection_id,
            NetworkPropagationLog.timestamp >= cutoff,
        )
        .all()
    )
    return round(sum(max(0.0, float(log.predicted_vehicle_count)) for log in logs), 2)
