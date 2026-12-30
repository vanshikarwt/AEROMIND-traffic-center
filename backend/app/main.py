import logging
import os
import sys
from contextlib import asynccontextmanager
from typing import AsyncGenerator

# Allow running from monorepo root (e.g., uvicorn backend.app.main:app)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

import app.models.traffic  # noqa: F401 - register all SQLAlchemy models
from app.api.auth import router as auth_router
from app.api.endpoints.traffic import router as traffic_router
from app.core.config import settings
from app.core.database import Base, SessionLocal, check_database_connection, engine
from app.models.traffic import Intersection
from app.schemas.traffic import HealthCheckResponse

logger = logging.getLogger(__name__)

DEFAULT_INTERSECTIONS = (
    {"id": 1, "name": "Intersection A (Broadway & 42nd)", "latitude": 40.7580, "longitude": -73.9855, "status": "active"},
    {"id": 2, "name": "Intersection B (5th Ave & 34th)", "latitude": 40.7484, "longitude": -73.9857, "status": "active"},
    {"id": 3, "name": "Intersection C (FDR Drive & E 34th)", "latitude": 40.7431, "longitude": -73.9717, "status": "congested"},
    {"id": 4, "name": "Intersection D (Madison Ave & 57th)", "latitude": 40.7624, "longitude": -73.9723, "status": "active"},
    {"id": 5, "name": "Intersection E (Lexington & 86th)", "latitude": 40.7794, "longitude": -73.9556, "status": "maintenance"},
    {"id": 6, "name": "Intersection F (7th Ave & 23rd St)", "latitude": 40.7441, "longitude": -73.9961, "status": "active"},
)


def init_database() -> None:
    """Create missing tables and idempotently seed default demo intersections."""
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        try:
            inserted = False
            for item in DEFAULT_INTERSECTIONS:
                exists = db.query(Intersection).filter(Intersection.id == item["id"]).first()
                if not exists:
                    db.add(Intersection(**item))
                    inserted = True
            if inserted:
                db.commit()

            # Sync PostgreSQL serial sequence after inserting explicit IDs
            if not settings.is_sqlite and settings.DATABASE_URL.startswith("postgresql"):
                db.execute(
                    text(
                        "SELECT setval(pg_get_serial_sequence('intersections', 'id'), "
                        "COALESCE((SELECT MAX(id) FROM intersections), 1), true)"
                    )
                )
                db.commit()
        except Exception as exc:
            db.rollback()
            logger.error("Database initialization/seeding failed: %s", exc.__class__.__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    logging.basicConfig(
        level=logging.DEBUG if settings.DEBUG else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    if settings.ENVIRONMENT != "test":
        init_database()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version="1.1.0",
    openapi_url=f"{settings.API_STR}/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled server exception: %s", exc.__class__.__name__)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal server error occurred."},
    )


app.include_router(traffic_router, prefix=settings.API_STR)
app.include_router(auth_router, prefix=settings.API_STR)


@app.get(
    f"{settings.API_STR}/health",
    response_model=HealthCheckResponse,
    tags=["Health"],
)
def health_check() -> JSONResponse:
    """Verify API availability and live database connectivity."""
    db_ok = check_database_connection()
    payload = HealthCheckResponse(
        status="healthy" if db_ok else "degraded",
        project=settings.PROJECT_NAME,
        environment=settings.ENVIRONMENT,
        database="connected" if db_ok else "disconnected",
        simulation_mode=settings.SIMULATION_MODE,
        ai_detection_enabled=settings.ENABLE_AI_DETECTION,
    )
    http_status = status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(status_code=http_status, content=payload.model_dump())
