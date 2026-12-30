import math
from typing import Any, Dict, List, Sequence, Tuple

DEFAULT_LANES: Tuple[str, ...] = (
    "Northbound (L1)",
    "Southbound (L2)",
    "Eastbound (L3)",
    "Westbound (L4)",
)

# Deterministic relative lane demand multipliers for simulated intersection breakdowns
# when only a single aggregate lane measurement is stored in TrafficLog.
_SIMULATED_LANE_PROFILES: Dict[str, Dict[str, float]] = {
    "Northbound (L1)": {"density_factor": 1.00, "count_factor": 1.00, "wait_seconds": 52.0},
    "Southbound (L2)": {"density_factor": 0.86, "count_factor": 0.88, "wait_seconds": 38.0},
    "Eastbound (L3)": {"density_factor": 1.10, "count_factor": 1.12, "wait_seconds": 64.0},
    "Westbound (L4)": {"density_factor": 0.72, "count_factor": 0.75, "wait_seconds": 28.0},
}


def _safe_nonneg(value: float, max_value: float = float("inf")) -> float:
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(numeric):
        return 0.0
    return max(0.0, min(numeric, max_value))


def calculate_priority_score(
    density: float,
    vehicle_count: int,
    waiting_time: float,
    historical_traffic: float,
    predicted_incoming: float = 0.0,
) -> float:
    """
    Calculate a simulated intersection lane priority score.

    Formula:
        (0.4 * density) + (0.3 * vehicle_count) + (0.2 * waiting_time)
        + (0.1 * (historical_traffic + predicted_incoming))
    """
    safe_density = _safe_nonneg(density, max_value=100.0)
    safe_count = _safe_nonneg(vehicle_count)
    safe_wait = _safe_nonneg(waiting_time)
    safe_hist = _safe_nonneg(historical_traffic)
    safe_incoming = _safe_nonneg(predicted_incoming)

    boosted_historical = safe_hist + safe_incoming
    return (
        (0.4 * safe_density)
        + (0.3 * safe_count)
        + (0.2 * safe_wait)
        + (0.1 * boosted_historical)
    )


def allocate_green_time(priority_score: float) -> int:
    """
    Allocate a simulated dynamic green light duration mapped linearly to priority_score.

    Mapping: 15 + (priority_score * 0.45), clamped between 15 and 60 seconds.
    """
    safe_score = _safe_nonneg(priority_score)
    calculated_time = 15.0 + (safe_score * 0.45)
    capped_time = max(15.0, min(calculated_time, 60.0))
    return int(round(capped_time))


def recommend_signal_phase(
    base_density: float,
    base_vehicle_count: int,
    predicted_incoming: float = 0.0,
    lane_names: Sequence[str] = DEFAULT_LANES,
) -> Dict[str, Any]:
    """
    Produce a deterministic, simulated signal phase recommendation across lanes.

    NOTE: This is an advisory simulation only; it does not connect to live signal hardware.
    """
    safe_base_density = _safe_nonneg(base_density, max_value=100.0)
    safe_base_count = int(round(_safe_nonneg(base_vehicle_count)))
    safe_incoming = _safe_nonneg(predicted_incoming)

    lanes_data: List[Dict[str, Any]] = []
    for name in lane_names:
        profile = _SIMULATED_LANE_PROFILES.get(
            name,
            {"density_factor": 1.0, "count_factor": 1.0, "wait_seconds": 35.0},
        )
        density = min(100.0, round(safe_base_density * profile["density_factor"], 2))
        vehicle_count = max(0, int(round(safe_base_count * profile["count_factor"])))
        waiting_time = round(profile["wait_seconds"] + (density * 0.35), 2)
        historical_traffic = round(max(0.0, vehicle_count * 1.1), 2)

        priority_score = calculate_priority_score(
            density=density,
            vehicle_count=vehicle_count,
            waiting_time=waiting_time,
            historical_traffic=historical_traffic,
            predicted_incoming=safe_incoming,
        )

        lanes_data.append(
            {
                "lane_name": name,
                "density": density,
                "vehicle_count": vehicle_count,
                "waiting_time": waiting_time,
                "historical_traffic": historical_traffic,
                "priority_score": round(priority_score, 2),
            }
        )

    recommended_lane = max(lanes_data, key=lambda lane: lane["priority_score"])
    return {
        "current_green_lane": recommended_lane["lane_name"],
        "green_time_seconds": allocate_green_time(recommended_lane["priority_score"]),
        "lanes": lanes_data,
    }
