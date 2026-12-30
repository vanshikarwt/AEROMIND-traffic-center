import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.traffic import TrafficLog as TrafficLogModel

METHODOLOGY_LABEL = "ordinary_least_squares_linear_extrapolation"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _clamp(value: float, min_value: float = 0.0, max_value: Optional[float] = None) -> float:
    if not math.isfinite(value):
        value = min_value
    value = max(min_value, value)
    if max_value is not None:
        value = min(value, max_value)
    return value


def predict_future_linear(
    x: Sequence[float],
    y: Sequence[float],
    future_steps: Sequence[float],
    max_value: Optional[float] = None,
) -> List[float]:
    """
    Perform ordinary least-squares linear regression (y = m*x + c) and extrapolate
    to future_steps. Guards degenerate inputs (fewer than 2 points or flat timestamps).
    """
    n = min(len(x), len(y))
    if n < 2:
        baseline = _clamp(float(y[n - 1]), 0.0, max_value) if n == 1 else 0.0
        return [baseline for _ in future_steps]

    xs = [float(x[i]) for i in range(n)]
    ys = [float(y[i]) for i in range(n)]

    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    denom = sum((xi - mean_x) ** 2 for xi in xs)

    if denom <= 1e-9 or not math.isfinite(denom):
        baseline = _clamp(ys[-1], 0.0, max_value)
        return [baseline for _ in future_steps]

    slope = sum((xi - mean_x) * (yi - mean_y) for xi, yi in zip(xs, ys)) / denom
    intercept = mean_y - slope * mean_x

    return [_clamp(slope * float(step) + intercept, 0.0, max_value) for step in future_steps]


def _build_simulated_baseline(intersection_id: int, now: datetime) -> List[Dict[str, Any]]:
    """
    Generate a deterministic simulated 60-minute baseline for demo mode when
    insufficient real traffic logs exist in the database.
    """
    points: List[Dict[str, Any]] = []
    phase_offset = (intersection_id % 6) * 0.5
    for i in range(12):
        mins_ago = 60 - i * 5
        ts = now - timedelta(minutes=mins_ago)
        wave = math.sin((i * 0.55) + phase_offset)
        density_pct = round(_clamp(34.0 + wave * 16.0 + i * 1.1, 10.0, 85.0), 2)
        vehicle_count = max(2, int(round(density_pct * 0.42)))
        points.append(
            {
                "timestamp": ts,
                "vehicle_count": vehicle_count,
                "density_percentage": density_pct,
            }
        )
    return points


def generate_traffic_forecasts(db: Session, intersection_id: int) -> Dict[str, Any]:
    """
    Fetch the last 60 minutes of TrafficLog rows for an intersection and extrapolate
    5-, 15-, and 30-minute forecasts via linear regression.

    Never presents fabricated history as real data: explicitly labels simulated
    baselines when SIMULATION_MODE=true, or returns insufficient_data otherwise.
    """
    now = _utc_now()
    one_hour_ago = now - timedelta(minutes=60)
    min_points = settings.MIN_FORECAST_HISTORY_POINTS

    logs = (
        db.query(TrafficLogModel)
        .filter(TrafficLogModel.intersection_id == intersection_id)
        .filter(TrafficLogModel.timestamp >= one_hour_ago)
        .order_by(TrafficLogModel.timestamp.asc())
        .all()
    )

    if len(logs) < min_points:
        if not settings.SIMULATION_MODE:
            historical_only = [
                {
                    "time": _ensure_utc(log.timestamp).strftime("%H:%M:%S"),
                    "vehicle_count": max(0, int(log.vehicle_count)),
                    "density": round(
                        _clamp(
                            float(log.density_percentage)
                            if log.density_percentage is not None
                            else float(log.density) * 100.0,
                            0.0,
                            100.0,
                        ),
                        2,
                    ),
                    "type": "history",
                }
                for log in logs
            ]
            return {
                "intersection_id": intersection_id,
                "historical": historical_only,
                "forecast": [],
                "combined": historical_only,
                "methodology": METHODOLOGY_LABEL,
                "data_source": "insufficient_data",
                "is_simulated": False,
                "note": (
                    f"At least {min_points} recent traffic logs in the last 60 minutes "
                    f"are required to generate a forecast (found {len(logs)})."
                ),
            }

        records = _build_simulated_baseline(intersection_id, now)
        data_source = "simulated"
        is_simulated = True
        note = (
            f"Simulated 60-minute baseline used for demo (only {len(logs)} recent log(s) "
            f"found; minimum {min_points} required for observed forecasting)."
        )
    else:
        records = [
            {
                "timestamp": _ensure_utc(log.timestamp),
                "vehicle_count": max(0, int(log.vehicle_count)),
                "density_percentage": _clamp(
                    float(log.density_percentage)
                    if log.density_percentage is not None
                    else float(log.density) * 100.0,
                    0.0,
                    100.0,
                ),
            }
            for log in logs
        ]
        any_simulated = any(bool(getattr(log, "is_simulated", True)) for log in logs)
        data_source = "simulated" if any_simulated else "yolo"
        is_simulated = any_simulated
        note = (
            "Linear trend extrapolation computed from recent logs "
            f"({'includes simulated data' if any_simulated else 'YOLO-detected observations'})."
        )

    times = [r["timestamp"].timestamp() for r in records]
    start_time = times[0]
    relative_minutes = [(t - start_time) / 60.0 for t in times]
    counts = [float(r["vehicle_count"]) for r in records]
    densities = [float(r["density_percentage"]) for r in records]

    last_min = relative_minutes[-1]
    horizons = (5, 15, 30)
    future_mins = [last_min + h for h in horizons]

    predicted_counts = predict_future_linear(relative_minutes, counts, future_mins)
    predicted_densities = predict_future_linear(
        relative_minutes, densities, future_mins, max_value=100.0
    )

    historical_points = [
        {
            "time": r["timestamp"].strftime("%H:%M:%S"),
            "vehicle_count": int(r["vehicle_count"]),
            "density": round(float(r["density_percentage"]), 2),
            "type": "history",
        }
        for r in records
    ]

    forecast_points = [
        {
            "time": (now + timedelta(minutes=h)).strftime("%H:%M:%S"),
            "label": f"Next {h} Mins",
            "vehicle_count": int(round(predicted_counts[i])),
            "density": round(float(predicted_densities[i]), 2),
            "type": "forecast",
        }
        for i, h in enumerate(horizons)
    ]

    return {
        "intersection_id": intersection_id,
        "historical": historical_points,
        "forecast": forecast_points,
        "combined": historical_points + forecast_points,
        "methodology": METHODOLOGY_LABEL,
        "data_source": data_source,
        "is_simulated": is_simulated,
        "note": note,
    }
