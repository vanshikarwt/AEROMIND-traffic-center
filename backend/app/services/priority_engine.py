import asyncio
import heapq
import threading
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from app.services.network_manager import NETWORK_GRAPH

# Global dictionary to store emergency overrides
# Key: intersection_id (int) -> Value: dict with keys "target_lane", "vehicle_type", "timestamp"
EMERGENCY_OVERRIDES = {}

# Keep strong references to scheduled asyncio tasks so they are not garbage-collected
_BACKGROUND_TASKS = set()

def cleanup_expired_overrides(ttl_seconds: int = 60):
    """Remove expired emergency override entries older than ttl_seconds."""
    now = datetime.utcnow()
    expired_ids = [
        int_id for int_id, override in list(EMERGENCY_OVERRIDES.items())
        if now - override["timestamp"] >= timedelta(seconds=ttl_seconds)
    ]
    for int_id in expired_ids:
        EMERGENCY_OVERRIDES.pop(int_id, None)

def activate_emergency_override(db: Session, intersection_id: int, target_lane: str, vehicle_type: str):
    """
    Override current signal state for the given intersection.
    Set target_lane to green, force all conflicting lanes to red, and log to DB.
    """
    from app.models.traffic import EmergencyPreemptionLog
    
    # Store in the global override dictionary
    EMERGENCY_OVERRIDES[intersection_id] = {
        "target_lane": target_lane,
        "vehicle_type": vehicle_type,
        "timestamp": datetime.utcnow()
    }
    
    # Write log entry to database
    log_entry = EmergencyPreemptionLog(
        intersection_id=intersection_id,
        vehicle_type=vehicle_type,
        lane=target_lane,
        timestamp=datetime.utcnow()
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)
    
    return log_entry

def get_edge_weight(source: int, target: int) -> int:
    for neighbor, weight in NETWORK_GRAPH.get(source, []):
        if neighbor == target:
            return weight
    return 45

def find_shortest_path(start: int, end: int):
    queue = [(0, start, [start])]
    visited = set()
    
    while queue:
        (cost, node, path) = heapq.heappop(queue)
        if node in visited:
            continue
        visited.add(node)
        
        if node == end:
            return path, cost
            
        for neighbor, weight in NETWORK_GRAPH.get(node, []):
            if neighbor not in visited:
                heapq.heappush(queue, (cost + weight, neighbor, path + [neighbor]))
                
    return [], 0

def _apply_pre_clearance(intersection_id: int):
    EMERGENCY_OVERRIDES[intersection_id] = {
        "target_lane": "Northbound (L1)",  # default corridor lane to flush
        "vehicle_type": "Pre-Clearance Corridor",
        "timestamp": datetime.utcnow()
    }
    print(f"[PRE-CLEARANCE] Flushing queues at intersection {intersection_id}")

async def trigger_pre_clearance(intersection_id: int):
    """
    Force downstream signal to flush out queues by setting target_lane to green.
    """
    _apply_pre_clearance(intersection_id)

async def schedule_pre_clearance(intersection_id: int, delay_seconds: float):
    if delay_seconds > 0:
        await asyncio.sleep(delay_seconds)
    await trigger_pre_clearance(intersection_id)

# Global variables for active green corridor
ACTIVE_CORRIDOR_PATH = None
ACTIVE_CORRIDOR_TIMESTAMP = None

def predict_green_corridor_route(current_intersection_id: int, destination_intersection_id: int):
    """
    Calculate shortest route between two intersections and schedule pre-clearance
    along downstream nodes 30 seconds before expected arrival.
    """
    global ACTIVE_CORRIDOR_PATH, ACTIVE_CORRIDOR_TIMESTAMP
    path, cost = find_shortest_path(current_intersection_id, destination_intersection_id)
    if not path or len(path) <= 1:
        return {
            "path": path,
            "total_travel_time_seconds": cost,
            "scheduled_pre_clearances": []
        }
    
    ACTIVE_CORRIDOR_PATH = path
    ACTIVE_CORRIDOR_TIMESTAMP = datetime.utcnow()
    
    scheduled = []
    accumulated_time = 0
    
    try:
        running_loop = asyncio.get_running_loop()
    except RuntimeError:
        running_loop = None
    
    for i in range(1, len(path)):
        node_id = path[i]
        weight = get_edge_weight(path[i-1], node_id)
        accumulated_time += weight
        
        # Schedule 30 seconds before estimated arrival
        trigger_delay = max(0.0, accumulated_time - 30)
        
        if running_loop is not None:
            task = running_loop.create_task(schedule_pre_clearance(node_id, trigger_delay))
            _BACKGROUND_TASKS.add(task)
            task.add_done_callback(_BACKGROUND_TASKS.discard)
        else:
            timer = threading.Timer(trigger_delay, _apply_pre_clearance, args=(node_id,))
            timer.daemon = True
            timer.start()
            
        scheduled.append({
            "intersection_id": node_id,
            "estimated_arrival_seconds": accumulated_time,
            "pre_clearance_trigger_delay_seconds": trigger_delay
        })
        
    return {
        "path": path,
        "total_travel_time_seconds": cost,
        "scheduled_pre_clearances": scheduled
    }
