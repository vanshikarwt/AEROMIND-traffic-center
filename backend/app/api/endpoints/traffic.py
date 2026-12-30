import json
import logging
import math
import os
import tempfile
from typing import Any, Dict, List

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Path,
    Query,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from app.api.auth import get_current_active_operator
from app.core.config import settings
from app.core.database import get_db
from app.models.traffic import (
    Intersection as IntersectionModel,
    TrafficLog as TrafficLogModel,
)
from app.schemas.traffic import (
    ForecastAnalyticsResponse,
    GreenCorridorRequest,
    GreenCorridorResponse,
    GridTelemetryResponse,
    Intersection,
    IntersectionCreate,
    SignalStateResponse,
    TrafficLog,
)
from app.services.density_engine import calculate_lane_density, estimate_queue_length
from app.services.forecasting_engine import generate_traffic_forecasts
from app.services.network_manager import (
    broadcast_traffic_propagation,
    get_recent_incoming_volume,
)
from app.services.priority_engine import (
    activate_green_corridor,
    get_active_corridor,
    get_active_override,
    get_first_active_override,
)
from app.services.signal_intelligence import DEFAULT_LANES, recommend_signal_phase
from app.services.video_processor import analyze_video_frame

logger = logging.getLogger(__name__)
router = APIRouter()

_ALLOWED_MIME_PREFIXES = ("video/",)
_ALLOWED_GENERIC_MIMES = {"application/octet-stream", ""}
_UPLOAD_CHUNK_BYTES = 1024 * 1024  # 1 MB


def _parse_lane_polygon(lane_polygon_raw: str) -> List[List[float]]:
    try:
        poly = json.loads(lane_polygon_raw)
    except json.JSONDecodeError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid lane_polygon format. Must be a JSON list of 4 [x, y] coordinate pairs.",
        )

    if not isinstance(poly, list) or len(poly) != 4:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The lane_polygon must contain exactly 4 [x, y] coordinate points.",
        )

    normalized: List[List[float]] = []
    for pt in poly:
        if not isinstance(pt, (list, tuple)) or len(pt) != 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Each lane_polygon point must be a [x, y] numeric pair.",
            )
        try:
            x, y = float(pt[0]), float(pt[1])
        except (TypeError, ValueError):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Each lane_polygon coordinate must be numeric.",
            )
        if not (math.isfinite(x) and math.isfinite(y)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="lane_polygon coordinates must be finite numbers.",
            )
        normalized.append([x, y])
    return normalized


def _validate_and_save_upload(upload: UploadFile) -> str:
    safe_name = os.path.basename(upload.filename or "")
    _, ext = os.path.splitext(safe_name)
    ext_lower = ext.lower()

    if ext_lower not in settings.allowed_video_extensions:
        allowed = ", ".join(settings.allowed_video_extensions)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported video file extension. Allowed formats: {allowed}.",
        )

    content_type = (upload.content_type or "").lower().strip()
    if (
        content_type not in _ALLOWED_GENERIC_MIMES
        and not content_type.startswith(_ALLOWED_MIME_PREFIXES)
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported content type. Please upload a valid video file.",
        )

    temp_fd, temp_path = tempfile.mkstemp(suffix=ext_lower)
    total_bytes = 0
    max_bytes = settings.max_upload_size_bytes

    try:
        with os.fdopen(temp_fd, "wb") as out_file:
            while True:
                chunk = upload.file.read(_UPLOAD_CHUNK_BYTES)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File size exceeds the {settings.MAX_UPLOAD_SIZE_MB}MB upload limit.",
                    )
                out_file.write(chunk)
        if total_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded video file is empty.",
            )
        return temp_path
    except Exception:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass
        raise


def _resolve_density_percentage(log: TrafficLogModel) -> float:
    if log.density_percentage is not None:
        return max(0.0, min(100.0, float(log.density_percentage)))
    return max(0.0, min(100.0, float(log.density) * 100.0))


@router.post(
    "/intersections",
    response_model=Intersection,
    status_code=status.HTTP_201_CREATED,
    tags=["Intersections"],
)
def create_intersection(
    intersection: IntersectionCreate,
    db: Session = Depends(get_db),
    current_user: Dict[str, str] = Depends(get_current_active_operator("Admin")),
) -> IntersectionModel:
    """Register a new simulated traffic intersection (Admin only)."""
    db_intersection = IntersectionModel(
        name=intersection.name.strip(),
        latitude=intersection.latitude,
        longitude=intersection.longitude,
        status=intersection.status,
    )
    db.add(db_intersection)
    db.commit()
    db.refresh(db_intersection)
    logger.info("Intersection created id=%s by user=%s", db_intersection.id, current_user["username"])
    return db_intersection


@router.get("/intersections", response_model=List[Intersection], tags=["Intersections"])
def list_intersections(db: Session = Depends(get_db)) -> List[IntersectionModel]:
    """Retrieve all registered traffic intersections ordered by ID."""
    return db.query(IntersectionModel).order_by(IntersectionModel.id.asc()).all()


@router.get(
    "/intersections/{intersection_id}/logs",
    response_model=List[TrafficLog],
    tags=["Traffic Logs"],
)
def get_traffic_logs(
    intersection_id: int = Path(..., ge=1),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> List[TrafficLogModel]:
    """Retrieve recent traffic metrics logs for a specific intersection."""
    intersection = (
        db.query(IntersectionModel).filter(IntersectionModel.id == intersection_id).first()
    )
    if not intersection:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Intersection not found")

    return (
        db.query(TrafficLogModel)
        .filter(TrafficLogModel.intersection_id == intersection_id)
        .order_by(TrafficLogModel.timestamp.desc())
        .limit(limit)
        .all()
    )


@router.post(
    "/intersections/{intersection_id}/process",
    response_model=TrafficLog,
    status_code=status.HTTP_201_CREATED,
    tags=["Video Processing"],
)
def process_video(
    intersection_id: int = Path(..., ge=1),
    file: UploadFile = File(...),
    lane_polygon: str = Form(...),
    db: Session = Depends(get_db),
    current_user: Dict[str, str] = Depends(get_current_active_operator("Traffic Operator")),
) -> TrafficLogModel:
    """
    Validate and analyze an uploaded traffic video file and persist a TrafficLog
    with honest data_source / is_simulated provenance (Traffic Operator or Admin).
    """
    intersection = (
        db.query(IntersectionModel).filter(IntersectionModel.id == intersection_id).first()
    )
    if not intersection:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Intersection not found")

    poly_list = _parse_lane_polygon(lane_polygon)
    temp_file_path = _validate_and_save_upload(file)

    try:
        try:
            analysis = analyze_video_frame(temp_file_path, poly_list)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
        except RuntimeError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

        metrics = calculate_lane_density(
            frame_width=analysis["frame_width"],
            frame_height=analysis["frame_height"],
            bounding_boxes=analysis["bounding_boxes"],
            lane_polygon=poly_list,
        )
        queue_length = estimate_queue_length(
            bounding_boxes=analysis["bounding_boxes"],
            lane_polygon=poly_list,
        )

        db_log = TrafficLogModel(
            intersection_id=intersection_id,
            vehicle_count=metrics["vehicle_count_in_lane"],
            density=metrics["density_percentage"] / 100.0,
            density_percentage=metrics["density_percentage"],
            queue_length_pixels=queue_length,
            congestion_level=metrics["congestion_level"],
            data_source=analysis["data_source"],
            is_simulated=analysis["is_simulated"],
        )
        db.add(db_log)
        db.commit()
        db.refresh(db_log)

        try:
            broadcast_traffic_propagation(
                db=db,
                origin_intersection_id=intersection_id,
                vehicle_count=db_log.vehicle_count,
                congestion_level=db_log.congestion_level,
                is_simulated=True,
            )
        except Exception as exc:
            logger.warning(
                "Downstream traffic propagation failed for intersection_id=%s (%s)",
                intersection_id,
                exc.__class__.__name__,
            )

        logger.info(
            "Processed upload for intersection_id=%s user=%s source=%s simulated=%s",
            intersection_id,
            current_user["username"],
            db_log.data_source,
            db_log.is_simulated,
        )
        return db_log
    finally:
        if os.path.exists(temp_file_path):
            try:
                os.remove(temp_file_path)
            except OSError:
                pass


@router.get(
    "/intersections/{intersection_id}/signal-state",
    response_model=SignalStateResponse,
    tags=["Signal Intelligence"],
)
def get_signal_state(
    intersection_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Return the simulated signal phase recommendation (or active simulated override)
    for an intersection. Advisory simulation only; does not control live hardware.
    """
    intersection = (
        db.query(IntersectionModel).filter(IntersectionModel.id == intersection_id).first()
    )
    if not intersection:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Intersection not found")

    override = get_active_override(db, intersection_id)
    if override is not None:
        lanes_data = [
            {
                "lane_name": name,
                "density": 100.0 if name == override.target_lane else 0.0,
                "vehicle_count": 20 if name == override.target_lane else 0,
                "waiting_time": 0.0,
                "historical_traffic": 0.0,
                "priority_score": 999.0 if name == override.target_lane else 0.0,
            }
            for name in DEFAULT_LANES
        ]
        return {
            "intersection_id": intersection_id,
            "intersection_name": intersection.name,
            "current_green_lane": override.target_lane,
            "green_time_seconds": 60,
            "lanes": lanes_data,
            "override_active": True,
            "override_vehicle_type": override.vehicle_type,
            "data_source": "simulated",
            "is_simulated": True,
            "recommendation_note": (
                "Simulated emergency override active; not connected to live signal hardware."
            ),
        }

    latest_log = (
        db.query(TrafficLogModel)
        .filter(TrafficLogModel.intersection_id == intersection_id)
        .order_by(TrafficLogModel.timestamp.desc())
        .first()
    )

    if latest_log is not None:
        base_density = _resolve_density_percentage(latest_log)
        base_count = max(0, int(latest_log.vehicle_count))
        source = getattr(latest_log, "data_source", "simulated")
    else:
        base_density = 0.0
        base_count = 0
        source = "insufficient_data"

    predicted_incoming = get_recent_incoming_volume(db, intersection_id)
    recommendation = recommend_signal_phase(
        base_density=base_density,
        base_vehicle_count=base_count,
        predicted_incoming=predicted_incoming,
    )

    return {
        "intersection_id": intersection_id,
        "intersection_name": intersection.name,
        "current_green_lane": recommendation["current_green_lane"],
        "green_time_seconds": recommendation["green_time_seconds"],
        "lanes": recommendation["lanes"],
        "override_active": False,
        "override_vehicle_type": None,
        "data_source": source,
        "is_simulated": True,
        "recommendation_note": (
            "Simulated recommendation based on aggregate lane telemetry; "
            "not connected to live signal hardware."
        ),
    }


@router.get(
    "/network/grid-telemetry",
    response_model=GridTelemetryResponse,
    tags=["Network Management"],
)
def get_grid_telemetry(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """
    Return the latest telemetry for all registered intersections plus any active
    database-backed simulated preemption override or green corridor.
    Never fabricates random node readings when no logs exist.
    """
    intersections = db.query(IntersectionModel).order_by(IntersectionModel.id.asc()).all()
    nodes_telemetry: List[Dict[str, Any]] = []
    density_samples: List[float] = []
    any_simulated = False

    for intersection in intersections:
        predicted_incoming = get_recent_incoming_volume(db, intersection.id)
        latest_log = (
            db.query(TrafficLogModel)
            .filter(TrafficLogModel.intersection_id == intersection.id)
            .order_by(TrafficLogModel.timestamp.desc())
            .first()
        )

        if latest_log is not None:
            density_pct = _resolve_density_percentage(latest_log)
            vehicle_count = max(0, int(latest_log.vehicle_count))
            congestion_level = latest_log.congestion_level
            has_recent = True
            source = getattr(latest_log, "data_source", "simulated")
            node_simulated = bool(getattr(latest_log, "is_simulated", True))
            density_samples.append(density_pct)
        else:
            density_pct = 0.0
            vehicle_count = 0
            congestion_level = "Low"
            has_recent = False
            source = "insufficient_data"
            node_simulated = True

        if node_simulated:
            any_simulated = True

        nodes_telemetry.append(
            {
                "intersection_id": intersection.id,
                "name": intersection.name,
                "density_percentage": round(density_pct, 2),
                "vehicle_count": vehicle_count,
                "congestion_level": congestion_level,
                "status": intersection.status,
                "predicted_incoming_vehicles": predicted_incoming,
                "has_recent_telemetry": has_recent,
                "data_source": source,
                "is_simulated": node_simulated,
            }
        )

    network_congestion_index = (
        round(sum(density_samples) / len(density_samples), 2) if density_samples else 0.0
    )

    override = get_first_active_override(db)
    active_preemption = None
    if override is not None:
        any_simulated = any_simulated or bool(override.is_simulated)
        active_preemption = {
            "intersection_id": override.intersection_id,
            "vehicle_type": override.vehicle_type,
            "lane": override.target_lane,
            "timestamp": override.created_at,
            "expires_at": override.expires_at,
            "triggered_by": override.triggered_by,
            "is_simulated": override.is_simulated,
        }

    corridor = get_active_corridor(db)
    green_corridor_path = corridor["path"] if corridor else None
    if corridor:
        any_simulated = any_simulated or bool(corridor.get("is_simulated", True))

    return {
        "nodes": nodes_telemetry,
        "network_congestion_index": network_congestion_index,
        "active_preemption": active_preemption,
        "green_corridor_path": green_corridor_path,
        "is_simulated": any_simulated or not intersections,
    }


@router.post(
    "/network/green-corridor",
    response_model=GreenCorridorResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Network Management"],
)
def create_green_corridor(
    payload: GreenCorridorRequest,
    db: Session = Depends(get_db),
    current_user: Dict[str, str] = Depends(get_current_active_operator("Traffic Operator")),
) -> Dict[str, Any]:
    """
    Compute the shortest simulated emergency corridor between two intersections
    and persist the active corridor and origin override (Traffic Operator or Admin).
    """
    start_node = (
        db.query(IntersectionModel)
        .filter(IntersectionModel.id == payload.start_intersection_id)
        .first()
    )
    end_node = (
        db.query(IntersectionModel)
        .filter(IntersectionModel.id == payload.end_intersection_id)
        .first()
    )
    if not start_node or not end_node:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Origin or destination intersection not found.",
        )

    result = activate_green_corridor(
        db=db,
        start_intersection_id=payload.start_intersection_id,
        end_intersection_id=payload.end_intersection_id,
        vehicle_type=payload.vehicle_type,
        triggered_by=current_user["username"],
        is_simulated=True,
    )
    if not result["path"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No valid directed corridor route exists between the selected intersections.",
        )

    logger.info(
        "Simulated green corridor activated path=%s user=%s",
        result["path"],
        current_user["username"],
    )
    return {
        **result,
        "note": "Simulated green corridor routing only; not connected to live traffic infrastructure.",
    }


@router.get(
    "/analytics/forecast/{intersection_id}",
    response_model=ForecastAnalyticsResponse,
    tags=["Analytics"],
)
def get_traffic_forecast(
    intersection_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Generate 5-, 15-, and 30-minute congestion forecasts for an intersection."""
    intersection = (
        db.query(IntersectionModel).filter(IntersectionModel.id == intersection_id).first()
    )
    if not intersection:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Intersection not found")

    return generate_traffic_forecasts(db, intersection_id)
