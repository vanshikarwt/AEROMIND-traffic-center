from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


def utc_now() -> datetime:
    """Return a timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class User(Base):
    """Application user account for database-backed RBAC authentication."""

    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(128), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, default="Viewer")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class Intersection(Base):
    """Registered intersection node in the simulated traffic network."""

    __tablename__ = "intersections"
    __table_args__ = (
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_intersections_lat_range"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_intersections_lon_range"),
    )

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    status = Column(String(32), default="active", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    logs = relationship("TrafficLog", back_populates="intersection", cascade="all, delete-orphan")
    outgoing_propagations = relationship(
        "NetworkPropagationLog",
        foreign_keys="NetworkPropagationLog.origin_intersection_id",
        back_populates="origin",
        cascade="all, delete-orphan",
    )
    incoming_propagations = relationship(
        "NetworkPropagationLog",
        foreign_keys="NetworkPropagationLog.target_intersection_id",
        back_populates="target",
        cascade="all, delete-orphan",
    )
    preemption_logs = relationship(
        "EmergencyPreemptionLog",
        back_populates="intersection",
        cascade="all, delete-orphan",
    )
    active_override = relationship(
        "SignalOverride",
        back_populates="intersection",
        uselist=False,
        cascade="all, delete-orphan",
    )


class TrafficLog(Base):
    """Measured or simulated lane telemetry snapshot for an intersection."""

    __tablename__ = "traffic_logs"
    __table_args__ = (
        Index("ix_traffic_logs_intersection_timestamp", "intersection_id", "timestamp"),
        CheckConstraint("vehicle_count >= 0", name="ck_traffic_logs_vehicle_count_nonneg"),
        CheckConstraint("density >= 0", name="ck_traffic_logs_density_nonneg"),
    )

    id = Column(Integer, primary_key=True, index=True)
    intersection_id = Column(
        Integer,
        ForeignKey("intersections.id", ondelete="CASCADE"),
        nullable=False,
    )
    vehicle_count = Column(Integer, nullable=False)
    density = Column(Float, nullable=False)
    density_percentage = Column(Float, nullable=True, default=0.0)
    queue_length_pixels = Column(Float, nullable=True, default=0.0)
    congestion_level = Column(String(32), nullable=False)
    data_source = Column(String(32), nullable=False, default="simulated")
    is_simulated = Column(Boolean, nullable=False, default=True)
    timestamp = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    intersection = relationship("Intersection", back_populates="logs")


class NetworkPropagationLog(Base):
    """Estimated downstream traffic propagation between neighboring intersections."""

    __tablename__ = "network_propagation_logs"
    __table_args__ = (
        Index("ix_network_prop_target_timestamp", "target_intersection_id", "timestamp"),
        CheckConstraint("predicted_vehicle_count >= 0", name="ck_network_prop_count_nonneg"),
        CheckConstraint("travel_time_seconds >= 0", name="ck_network_prop_time_nonneg"),
    )

    id = Column(Integer, primary_key=True, index=True)
    origin_intersection_id = Column(
        Integer,
        ForeignKey("intersections.id", ondelete="CASCADE"),
        nullable=False,
    )
    target_intersection_id = Column(
        Integer,
        ForeignKey("intersections.id", ondelete="CASCADE"),
        nullable=False,
    )
    predicted_vehicle_count = Column(Float, nullable=False)
    travel_time_seconds = Column(Integer, nullable=False)
    is_simulated = Column(Boolean, nullable=False, default=True)
    timestamp = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    origin = relationship(
        "Intersection",
        foreign_keys=[origin_intersection_id],
        back_populates="outgoing_propagations",
    )
    target = relationship(
        "Intersection",
        foreign_keys=[target_intersection_id],
        back_populates="incoming_propagations",
    )


class EmergencyPreemptionLog(Base):
    """Audit log entry for simulated emergency signal preemption overrides."""

    __tablename__ = "emergency_preemption_logs"
    __table_args__ = (
        Index("ix_emergency_preemption_intersection_timestamp", "intersection_id", "timestamp"),
    )

    id = Column(Integer, primary_key=True, index=True)
    intersection_id = Column(
        Integer,
        ForeignKey("intersections.id", ondelete="CASCADE"),
        nullable=False,
    )
    vehicle_type = Column(String(64), nullable=False)
    lane = Column(String(64), nullable=False)
    is_simulated = Column(Boolean, nullable=False, default=True)
    triggered_by = Column(String(128), nullable=True)
    notes = Column(String(255), nullable=True)
    timestamp = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    intersection = relationship("Intersection", back_populates="preemption_logs")


class SignalOverride(Base):
    """Database-backed active simulated signal override (replaces in-memory globals)."""

    __tablename__ = "signal_overrides"

    intersection_id = Column(
        Integer,
        ForeignKey("intersections.id", ondelete="CASCADE"),
        primary_key=True,
    )
    target_lane = Column(String(64), nullable=False)
    vehicle_type = Column(String(64), nullable=False)
    is_simulated = Column(Boolean, nullable=False, default=True)
    triggered_by = Column(String(128), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)

    intersection = relationship("Intersection", back_populates="active_override")


class GreenCorridor(Base):
    """Database-backed active simulated emergency green corridor route."""

    __tablename__ = "green_corridors"
    __table_args__ = (
        CheckConstraint("total_travel_time_seconds >= 0", name="ck_green_corridors_time_nonneg"),
    )

    id = Column(Integer, primary_key=True, index=True)
    start_intersection_id = Column(
        Integer,
        ForeignKey("intersections.id", ondelete="CASCADE"),
        nullable=False,
    )
    end_intersection_id = Column(
        Integer,
        ForeignKey("intersections.id", ondelete="CASCADE"),
        nullable=False,
    )
    path_json = Column(Text, nullable=False)
    total_travel_time_seconds = Column(Integer, nullable=False)
    is_simulated = Column(Boolean, nullable=False, default=True)
    triggered_by = Column(String(128), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)

    start_intersection = relationship("Intersection", foreign_keys=[start_intersection_id])
    end_intersection = relationship("Intersection", foreign_keys=[end_intersection_id])
