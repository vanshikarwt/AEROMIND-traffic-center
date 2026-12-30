import math
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore

    _HAS_CV2 = True
except ImportError:
    cv2 = None
    np = None
    _HAS_CV2 = False

BoundingBoxInput = Union[Dict[str, Any], List[float], Tuple[float, ...]]


def _extract_box_coords(bbox: BoundingBoxInput) -> Optional[Tuple[float, float, float, float]]:
    """Extract and normalize (x1, y1, x2, y2) coordinates from a supported bbox representation."""
    coords: Any = None
    if isinstance(bbox, dict):
        if "box" in bbox:
            coords = bbox["box"]
        elif "bbox" in bbox:
            coords = bbox["bbox"]
        elif all(k in bbox for k in ("x1", "y1", "x2", "y2")):
            coords = (bbox["x1"], bbox["y1"], bbox["x2"], bbox["y2"])
    elif isinstance(bbox, (list, tuple)):
        coords = bbox

    if not coords or len(coords) < 4:
        return None

    try:
        x1, y1, x2, y2 = (float(c) for c in coords[:4])
    except (TypeError, ValueError):
        return None

    if not all(math.isfinite(v) for v in (x1, y1, x2, y2)):
        return None

    # Normalize inverted bounding box corners
    return min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2)


def _normalize_polygon(lane_polygon: Sequence[Sequence[float]]) -> List[Tuple[float, float]]:
    if not lane_polygon or len(lane_polygon) < 3:
        return []
    points: List[Tuple[float, float]] = []
    for pt in lane_polygon:
        if not isinstance(pt, (list, tuple)) or len(pt) < 2:
            return []
        try:
            x, y = float(pt[0]), float(pt[1])
        except (TypeError, ValueError):
            return []
        if not (math.isfinite(x) and math.isfinite(y)):
            return []
        points.append((x, y))
    return points


def _polygon_area_shoelace(points: List[Tuple[float, float]]) -> float:
    area = 0.0
    n = len(points)
    for i in range(n):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % n]
        area += x1 * y2 - x2 * y1
    return abs(area) * 0.5


def _point_on_segment(
    px: float,
    py: float,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    eps: float = 1e-9,
) -> bool:
    cross = abs((py - y1) * (x2 - x1) - (px - x1) * (y2 - y1))
    if cross > eps * max(1.0, abs(x2 - x1) + abs(y2 - y1)):
        return False
    return (
        min(x1, x2) - eps <= px <= max(x1, x2) + eps
        and min(y1, y2) - eps <= py <= max(y1, y2) + eps
    )


def _point_in_polygon_fallback(point: Tuple[float, float], points: List[Tuple[float, float]]) -> bool:
    px, py = point
    inside = False
    n = len(points)
    for i in range(n):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % n]
        if _point_on_segment(px, py, x1, y1, x2, y2):
            return True
        if (y1 > py) != (y2 > py):
            intersect_x = (x2 - x1) * (py - y1) / (y2 - y1) + x1
            if px < intersect_x:
                inside = not inside
    return inside


def _polygon_area(points: List[Tuple[float, float]]) -> float:
    if _HAS_CV2:
        poly_np = np.array(points, dtype=np.float32)
        return abs(float(cv2.contourArea(poly_np)))
    return _polygon_area_shoelace(points)


def _is_inside_polygon(point: Tuple[float, float], points: List[Tuple[float, float]]) -> bool:
    if _HAS_CV2:
        poly_np = np.array(points, dtype=np.float32)
        return cv2.pointPolygonTest(poly_np, (float(point[0]), float(point[1])), False) >= 0
    return _point_in_polygon_fallback(point, points)


def classify_congestion(density_percentage: float) -> str:
    """Assign congestion category: Low (<30%), Medium (30%-70%), or Heavy (>70%)."""
    if density_percentage < 30.0:
        return "Low"
    if density_percentage <= 70.0:
        return "Medium"
    return "Heavy"


def calculate_lane_density(
    frame_width: int,
    frame_height: int,
    bounding_boxes: Sequence[BoundingBoxInput],
    lane_polygon: List[List[float]],
) -> Dict[str, Any]:
    """
    Calculate the traffic density of a lane polygon from detected bounding boxes.

    Uses OpenCV when installed and falls back cleanly to exact pure-Python geometry
    so core API/tests work without heavy CV dependencies.
    """
    points = _normalize_polygon(lane_polygon)
    if not points:
        return {
            "density_percentage": 0.0,
            "congestion_level": "Low",
            "vehicle_count_in_lane": 0,
        }

    polygon_area = _polygon_area(points)
    vehicle_count_in_lane = 0
    total_vehicle_area = 0.0

    for bbox in bounding_boxes:
        coords = _extract_box_coords(bbox)
        if coords is None:
            continue

        x1, y1, x2, y2 = coords
        if frame_width > 0:
            x1 = max(0.0, min(x1, float(frame_width)))
            x2 = max(0.0, min(x2, float(frame_width)))
        if frame_height > 0:
            y1 = max(0.0, min(y1, float(frame_height)))
            y2 = max(0.0, min(y2, float(frame_height)))

        x_center = (x1 + x2) / 2.0
        y_bottom = y2

        if _is_inside_polygon((x_center, y_bottom), points):
            vehicle_count_in_lane += 1
            total_vehicle_area += abs(x2 - x1) * abs(y2 - y1)

    if polygon_area > 0.0:
        density_percentage = (total_vehicle_area / polygon_area) * 100.0
    else:
        density_percentage = 0.0

    density_percentage = min(max(density_percentage, 0.0), 100.0)

    return {
        "density_percentage": round(density_percentage, 4),
        "congestion_level": classify_congestion(density_percentage),
        "vehicle_count_in_lane": vehicle_count_in_lane,
    }


def estimate_queue_length(
    bounding_boxes: Sequence[BoundingBoxInput],
    lane_polygon: List[List[float]],
) -> float:
    """
    Estimate queue length in pixels as the Euclidean distance between the
    furthest-apart vehicle bottom-centers along the y-axis inside the polygon.
    """
    points = _normalize_polygon(lane_polygon)
    if not points:
        return 0.0

    vehicles_inside: List[Tuple[float, float]] = []
    for bbox in bounding_boxes:
        coords = _extract_box_coords(bbox)
        if coords is None:
            continue

        x1, y1, x2, y2 = coords
        x_center = (x1 + x2) / 2.0
        y_bottom = y2

        if _is_inside_polygon((x_center, y_bottom), points):
            vehicles_inside.append((x_center, y_bottom))

    if len(vehicles_inside) < 2:
        return 0.0

    highest_y_vehicle = max(vehicles_inside, key=lambda pt: pt[1])
    lowest_y_vehicle = min(vehicles_inside, key=lambda pt: pt[1])

    dx = highest_y_vehicle[0] - lowest_y_vehicle[0]
    dy = highest_y_vehicle[1] - lowest_y_vehicle[1]
    return math.hypot(dx, dy)
