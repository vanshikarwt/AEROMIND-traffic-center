from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

IntersectionStatus = Literal["active", "congested", "maintenance"]
CongestionLevel = Literal["Low", "Medium", "Heavy", "Critical"]
DataSource = Literal["yolo", "simulated", "manual", "insufficient_data"]
LaneName = Literal[
    "Northbound (L1)",
    "Southbound (L2)",
    "Eastbound (L3)",
    "Westbound (L4)",
]


class HealthCheckResponse(BaseModel):
    status: Literal["healthy", "degraded"]
    project: str
    environment: str
    database: Literal["connected", "disconnected"]
    simulation_mode: bool
    ai_detection_enabled: bool


# Intersection Schemas
class IntersectionBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=200, description="Name of the intersection")
    latitude: float = Field(..., ge=-90.0, le=90.0, description="Latitude coordinate (-90 to 90)")
    longitude: float = Field(..., ge=-180.0, le=180.0, description="Longitude coordinate (-180 to 180)")
    status: IntersectionStatus = Field(
        default="active",
        description="Operational status: active, congested, or maintenance",
    )


class IntersectionCreate(IntersectionBase):
    pass


class Intersection(IntersectionBase):
    id: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# TrafficLog Schemas
class TrafficLogBase(BaseModel):
    intersection_id: int = Field(..., ge=1, description="ID of the associated intersection")
    vehicle_count: int = Field(..., ge=0, description="Total count of vehicles detected in the lane")
    density: float = Field(..., ge=0.0, le=1.0, description="Fractional density representation (0-1)")
    density_percentage: Optional[float] = Field(
        default=0.0,
        ge=0.0,
        le=100.0,
        description="Calculated density percentage (0-100%)",
    )
    queue_length_pixels: Optional[float] = Field(
        default=0.0,
        ge=0.0,
        description="Euclidean distance estimate of the queue in pixels",
    )
    congestion_level: CongestionLevel = Field(
        ...,
        description="Congestion category: Low, Medium, Heavy, or Critical",
    )
    data_source: DataSource = Field(
        default="simulated",
        description="Origin of the measurement: yolo, simulated, manual, or insufficient_data",
    )
    is_simulated: bool = Field(
        default=True,
        description="True if any portion of the record was generated via simulation",
    )


class TrafficLogCreate(TrafficLogBase):
    pass


class TrafficLog(TrafficLogBase):
    id: int
    timestamp: datetime

    model_config = ConfigDict(from_attributes=True)


# Signal Recommendation Schemas (Simulated)
class LaneState(BaseModel):
    lane_name: LaneName = Field(..., description="Name/direction of the lane")
    density: float = Field(..., ge=0.0, le=100.0, description="Traffic density percentage (0-100%)")
    vehicle_count: int = Field(..., ge=0, description="Number of vehicles in the lane")
    waiting_time: float = Field(..., ge=0.0, description="Estimated waiting time in seconds")
    historical_traffic: float = Field(..., ge=0.0, description="Recent baseline traffic count")
    priority_score: float = Field(..., ge=0.0, description="Calculated priority score")


class SignalStateResponse(BaseModel):
    intersection_id: int = Field(..., ge=1, description="ID of the target intersection")
    intersection_name: str = Field(..., description="Name of the target intersection")
    current_green_lane: LaneName = Field(..., description="Recommended green lane (simulated)")
    green_time_seconds: int = Field(..., ge=15, le=60, description="Recommended green duration (15-60s)")
    lanes: List[LaneState] = Field(..., description="Detailed metrics and scores for all lanes")
    override_active: bool = Field(default=False, description="True if an emergency override is active")
    override_vehicle_type: Optional[str] = Field(
        default=None,
        description="Vehicle type for active simulated override",
    )
    data_source: DataSource = Field(
        default="simulated",
        description="Source of underlying metrics",
    )
    is_simulated: bool = Field(
        default=True,
        description="Signal state is always a simulation recommendation",
    )
    recommendation_note: str = Field(
        default="Simulated recommendation only; not connected to live signal hardware.",
        description="Clear disclaimer for simulated signal controls",
    )


# Grid Telemetry Schemas
class PreemptionStatus(BaseModel):
    intersection_id: int = Field(..., ge=1, description="ID of the overridden intersection")
    vehicle_type: str = Field(..., min_length=1, max_length=64, description="Simulated emergency vehicle type")
    lane: LaneName = Field(..., description="Prioritized target green lane")
    timestamp: datetime = Field(..., description="When the simulated override was activated")
    expires_at: Optional[datetime] = Field(default=None, description="When the override expires")
    triggered_by: Optional[str] = Field(default=None, description="Username that triggered the override")
    is_simulated: bool = Field(default=True, description="True for simulated preemption overrides")


class GridNodeTelemetry(BaseModel):
    intersection_id: int = Field(..., ge=1, description="ID of the intersection")
    name: str = Field(..., description="Name of the intersection")
    density_percentage: float = Field(..., ge=0.0, le=100.0, description="Latest density percentage (0-100%)")
    vehicle_count: int = Field(..., ge=0, description="Latest vehicle count")
    congestion_level: CongestionLevel = Field(..., description="Latest congestion level status")
    status: IntersectionStatus = Field(..., description="Intersection operational status")
    predicted_incoming_vehicles: float = Field(
        ...,
        ge=0.0,
        description="Estimated incoming vehicle flow targeting this intersection",
    )
    has_recent_telemetry: bool = Field(
        default=False,
        description="False when no TrafficLog rows exist for this intersection",
    )
    data_source: DataSource = Field(default="simulated", description="Origin of this node's telemetry")
    is_simulated: bool = Field(default=True, description="True when telemetry is simulated or missing")


class GridTelemetryResponse(BaseModel):
    nodes: List[GridNodeTelemetry] = Field(..., description="All intersection nodes in the grid")
    network_congestion_index: float = Field(
        ...,
        ge=0.0,
        le=100.0,
        description="Average network congestion index percentage",
    )
    active_preemption: Optional[PreemptionStatus] = Field(
        default=None,
        description="Current active simulated emergency preemption override",
    )
    green_corridor_path: Optional[List[int]] = Field(
        default=None,
        description="Intersection IDs along the active simulated green corridor",
    )
    is_simulated: bool = Field(
        default=True,
        description="True when any node telemetry or active corridor is simulated",
    )


# Emergency Green Corridor Schemas (Simulated)
class GreenCorridorRequest(BaseModel):
    start_intersection_id: int = Field(..., ge=1, description="Origin intersection ID")
    end_intersection_id: int = Field(..., ge=1, description="Destination intersection ID")
    vehicle_type: str = Field(
        default="Emergency Vehicle (Simulated)",
        min_length=1,
        max_length=64,
        description="Simulated emergency vehicle label",
    )

    @model_validator(mode="after")
    def validate_distinct_nodes(self) -> "GreenCorridorRequest":
        if self.start_intersection_id == self.end_intersection_id:
            raise ValueError("start_intersection_id and end_intersection_id must be different.")
        return self


class PreClearanceScheduleItem(BaseModel):
    intersection_id: int = Field(..., ge=1)
    estimated_arrival_seconds: int = Field(..., ge=0)
    pre_clearance_trigger_delay_seconds: float = Field(..., ge=0.0)


class GreenCorridorResponse(BaseModel):
    path: List[int]
    total_travel_time_seconds: int = Field(..., ge=0)
    scheduled_pre_clearances: List[PreClearanceScheduleItem]
    expires_at: Optional[datetime] = None
    is_simulated: bool = True
    note: str = "Simulated green corridor routing only; not connected to live traffic infrastructure."


# Forecasting Schemas
class AnalyticsDataPoint(BaseModel):
    time: str = Field(..., description="Timestamp label (HH:MM:SS UTC)")
    label: Optional[str] = Field(default=None, description="Future step label (e.g. Next 5 Mins)")
    vehicle_count: int = Field(..., ge=0, description="Number of vehicles")
    density: float = Field(..., ge=0.0, le=100.0, description="Density percentage (0-100%)")
    type: Literal["history", "forecast"] = Field(..., description="Point type: history or forecast")


class ForecastAnalyticsResponse(BaseModel):
    intersection_id: int = Field(..., ge=1, description="Target intersection ID")
    historical: List[AnalyticsDataPoint] = Field(..., description="Historical data points")
    forecast: List[AnalyticsDataPoint] = Field(..., description="Predicted future data points")
    combined: List[AnalyticsDataPoint] = Field(..., description="Historical + forecast series")
    methodology: str = Field(
        default="ordinary_least_squares_linear_extrapolation",
        description="Forecast algorithm used",
    )
    data_source: DataSource = Field(
        default="insufficient_data",
        description="Whether baseline came from logged data or insufficient history",
    )
    is_simulated: bool = Field(
        default=False,
        description="True when baseline includes synthetic/simulated records",
    )
    note: Optional[str] = Field(
        default=None,
        description="Explanation of forecast limitations or missing history",
    )
