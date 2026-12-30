import logging
import random
import time
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.traffic import Intersection, TrafficLog
from app.services.density_engine import calculate_lane_density, estimate_queue_length

try:
    import cv2  # type: ignore

    _HAS_CV2 = True
except ImportError:
    cv2 = None
    _HAS_CV2 = False

logger = logging.getLogger(__name__)

# COCO vehicle class IDs only (no non-vehicle classes disguised as emergency vehicles)
VEHICLE_CLASS_IDS = {2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}


def _load_yolo_model() -> Any:
    if not settings.ENABLE_AI_DETECTION:
        return None
    try:
        from ultralytics import YOLO  # type: ignore

        return YOLO(settings.YOLO_MODEL_PATH)
    except Exception as exc:
        logger.warning("YOLO model unavailable (%s).", exc.__class__.__name__)
        return None


def _generate_simulated_boxes(
    lane_polygon: List[List[float]],
    frame_width: int = 640,
    frame_height: int = 480,
    min_vehicles: int = 1,
    max_vehicles: int = 5,
) -> List[List[float]]:
    """Generate safely bounded simulated vehicle bounding boxes inside the lane polygon."""
    xs = [float(pt[0]) for pt in lane_polygon]
    ys = [float(pt[1]) for pt in lane_polygon]
    x_min, x_max = min(xs), max(xs)
    y_min, y_max = min(ys), max(ys)

    num_vehicles = random.randint(max(0, min_vehicles), max(min_vehicles, max_vehicles))
    boxes: List[List[float]] = []
    for _ in range(num_vehicles):
        w = random.randint(30, 70)
        h = random.randint(30, 70)
        low_x = max(0, int(x_min) - 10)
        high_x = max(low_x, min(max(0, frame_width - w), int(x_max) - w + 10))
        low_y = max(0, int(y_min) - 10)
        high_y = max(low_y, min(max(0, frame_height - h), int(y_max) - h + 10))

        x1 = random.randint(low_x, high_x)
        y1 = random.randint(low_y, high_y)
        boxes.append([float(x1), float(y1), float(x1 + w), float(y1 + h)])
    return boxes


def analyze_video_frame(
    video_path: str,
    lane_polygon: List[List[float]],
    allow_simulation: Optional[bool] = None,
) -> Dict[str, Any]:
    """
    Analyze the first readable frame of an uploaded video file.

    Returns vehicle bounding boxes along with honest provenance (`data_source`
    and `is_simulated`). Never silently presents simulated boxes as real AI detections.
    """
    if not lane_polygon or len(lane_polygon) < 3:
        raise ValueError("lane_polygon must contain at least 3 coordinate points.")

    simulate_fallback = settings.SIMULATION_MODE if allow_simulation is None else allow_simulation
    frame_width = 640
    frame_height = 480

    model = _load_yolo_model() if _HAS_CV2 else None
    if model is not None and _HAS_CV2:
        cap = cv2.VideoCapture(video_path)
        try:
            if cap.isOpened():
                frame_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 640
                frame_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480
                ret, frame = cap.read()
                if ret and frame is not None:
                    results = model(frame, verbose=False)
                    boxes: List[Dict[str, Any]] = []
                    for result in results:
                        for box in result.boxes:
                            cls_id = int(box.cls[0])
                            if cls_id in VEHICLE_CLASS_IDS:
                                xyxy = box.xyxy[0].tolist()
                                boxes.append({"box": xyxy, "label": VEHICLE_CLASS_IDS[cls_id]})
                    return {
                        "frame_width": frame_width,
                        "frame_height": frame_height,
                        "bounding_boxes": boxes,
                        "data_source": "yolo",
                        "is_simulated": False,
                    }
        finally:
            cap.release()

    if not simulate_fallback:
        raise RuntimeError(
            "AI vehicle detection is unavailable (disabled or missing CV/YOLO dependencies) "
            "and simulation mode is turned off."
        )

    return {
        "frame_width": frame_width,
        "frame_height": frame_height,
        "bounding_boxes": [
            {"box": box} for box in _generate_simulated_boxes(lane_polygon, frame_width, frame_height)
        ],
        "data_source": "simulated",
        "is_simulated": True,
    }


def _persist_traffic_log(
    db: Any,
    intersection_id: int,
    frame_width: int,
    frame_height: int,
    bounding_boxes: List[Any],
    lane_polygon: List[List[float]],
    data_source: str,
    is_simulated: bool,
) -> TrafficLog:
    density_result = calculate_lane_density(
        frame_width=frame_width,
        frame_height=frame_height,
        bounding_boxes=bounding_boxes,
        lane_polygon=lane_polygon,
    )
    queue_length_pixels = estimate_queue_length(bounding_boxes, lane_polygon)

    log = TrafficLog(
        intersection_id=intersection_id,
        vehicle_count=density_result["vehicle_count_in_lane"],
        density=density_result["density_percentage"] / 100.0,
        density_percentage=density_result["density_percentage"],
        queue_length_pixels=queue_length_pixels,
        congestion_level=density_result["congestion_level"],
        data_source=data_source,
        is_simulated=is_simulated,
    )
    db.add(log)
    db.commit()
    return log


def run_video_processing(
    intersection_id: int,
    video_path: str,
    lane_polygon: List[List[float]],
    mock_mode: bool = False,
) -> None:
    """
    Process a video source (or explicit simulation loop) and save TrafficLog rows
    with accurate data_source and is_simulated flags.
    """
    if not lane_polygon or len(lane_polygon) < 3:
        logger.error("Invalid lane_polygon: at least 3 points required. Aborting.")
        return

    logger.info(
        "Initiating video processing for intersection_id=%s (mock_mode=%s)",
        intersection_id,
        mock_mode,
    )

    fallback_to_simulation = False
    with SessionLocal() as db:
        intersection = db.query(Intersection).filter(Intersection.id == intersection_id).first()
        if not intersection:
            logger.error("Intersection %s not found. Aborting.", intersection_id)
            return

        if mock_mode or not video_path:
            if not settings.SIMULATION_MODE and not mock_mode:
                logger.warning("No video path supplied and SIMULATION_MODE is disabled.")
                return
            for frame_idx in range(30):
                boxes = _generate_simulated_boxes(lane_polygon, 640, 480, min_vehicles=0, max_vehicles=6)
                log = _persist_traffic_log(
                    db=db,
                    intersection_id=intersection_id,
                    frame_width=640,
                    frame_height=480,
                    bounding_boxes=boxes,
                    lane_polygon=lane_polygon,
                    data_source="simulated",
                    is_simulated=True,
                )
                logger.info(
                    "Simulated frame %s/30: count=%s, density=%.2f%%",
                    frame_idx + 1,
                    log.vehicle_count,
                    log.density_percentage or 0.0,
                )
                time.sleep(0.2)
            return

        model = _load_yolo_model() if _HAS_CV2 else None
        if model is None or not _HAS_CV2:
            if settings.SIMULATION_MODE:
                logger.warning("CV/YOLO unavailable; falling back to explicitly labeled simulation.")
                fallback_to_simulation = True
            else:
                logger.error("CV/YOLO unavailable and SIMULATION_MODE is disabled. Aborting.")
                return
        else:
            cap = cv2.VideoCapture(video_path)
            try:
                if not cap.isOpened():
                    logger.error("Failed to open video file source: %s", video_path)
                    return

                frame_count = 0
                while cap.isOpened():
                    ret, frame = cap.read()
                    if not ret:
                        break
                    frame_count += 1
                    results = model(frame, verbose=False)
                    boxes_detected = []
                    for result in results:
                        for box in result.boxes:
                            cls_id = int(box.cls[0])
                            if cls_id in VEHICLE_CLASS_IDS:
                                boxes_detected.append({"box": box.xyxy[0].tolist()})

                    frame_height, frame_width = frame.shape[:2]
                    _persist_traffic_log(
                        db=db,
                        intersection_id=intersection_id,
                        frame_width=frame_width,
                        frame_height=frame_height,
                        bounding_boxes=boxes_detected,
                        lane_polygon=lane_polygon,
                        data_source="yolo",
                        is_simulated=False,
                    )
                logger.info("YOLO processing finished. Frames processed: %s", frame_count)
            finally:
                cap.release()

    # Run simulation outside the previous session context (avoids double-close/nested session)
    if fallback_to_simulation:
        run_video_processing(intersection_id, video_path, lane_polygon, mock_mode=True)
