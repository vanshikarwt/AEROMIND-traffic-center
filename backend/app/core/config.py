import secrets
from functools import lru_cache
from typing import List, Literal, Optional

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and optional .env file."""

    # Application
    PROJECT_NAME: str = "AeroMind Traffic Center"
    API_STR: str = "/api/v1"
    ENVIRONMENT: Literal["development", "staging", "production", "test"] = "development"
    DEBUG: bool = False
    SIMULATION_MODE: bool = True

    # Database
    DATABASE_URL: str = "sqlite:///./traffic.db"
    DB_ECHO: bool = False
    DB_POOL_SIZE: int = Field(default=5, ge=1, le=50)
    DB_MAX_OVERFLOW: int = Field(default=10, ge=0, le=100)
    DB_POOL_RECYCLE_SECONDS: int = Field(default=1800, ge=60)

    # JWT / Authentication (never hardcode real secrets in source control)
    JWT_SECRET_KEY: Optional[str] = None
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60, ge=5, le=1440)
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = Field(default=5, ge=1, le=100)
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = Field(default=60, ge=10, le=3600)

    # CORS (comma-separated origins in environment variable)
    CORS_ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Optional AI / Video Processing
    ENABLE_AI_DETECTION: bool = False
    YOLO_MODEL_PATH: str = "yolov8n.pt"
    MAX_UPLOAD_SIZE_MB: int = Field(default=50, ge=1, le=250)
    ALLOWED_VIDEO_EXTENSIONS: str = ".mp4,.avi,.mov,.mkv"

    # Simulation / Forecasting defaults
    OVERRIDE_TTL_SECONDS: int = Field(default=60, ge=10, le=600)
    CORRIDOR_TTL_SECONDS: int = Field(default=60, ge=10, le=600)
    MIN_FORECAST_HISTORY_POINTS: int = Field(default=5, ge=2, le=100)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    @field_validator("API_STR")
    @classmethod
    def validate_api_prefix(cls, value: str) -> str:
        prefix = value.strip().rstrip("/")
        if not prefix.startswith("/"):
            raise ValueError("API_STR must start with '/'.")
        return prefix or "/api/v1"

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        url = value.strip()
        if not url:
            raise ValueError("DATABASE_URL must not be empty.")
        # Normalize legacy Render/Heroku postgres:// scheme for SQLAlchemy 2.x
        if url.startswith("postgres://"):
            url = "postgresql://" + url[len("postgres://") :]
        return url

    @model_validator(mode="after")
    def validate_security_settings(self) -> "Settings":
        if self.ENVIRONMENT in ("production", "staging"):
            if not self.JWT_SECRET_KEY or len(self.JWT_SECRET_KEY.strip()) < 32:
                raise ValueError(
                    "JWT_SECRET_KEY must be set via environment variable and be at least "
                    "32 characters long in staging/production."
                )
            if self.DEBUG:
                raise ValueError("DEBUG must be False in staging/production.")
            if "*" in self.cors_origins:
                raise ValueError(
                    "Wildcard '*' is not allowed in CORS_ALLOWED_ORIGINS when credentials are enabled."
                )
        elif not self.JWT_SECRET_KEY:
            # Ephemeral per-process secret for local dev/test when unset (no static secret in code)
            self.JWT_SECRET_KEY = secrets.token_urlsafe(48)
        elif len(self.JWT_SECRET_KEY.strip()) < 16:
            raise ValueError("JWT_SECRET_KEY must be at least 16 characters long when provided.")
        return self

    @property
    def cors_origins(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ALLOWED_ORIGINS.split(",") if origin.strip()]

    @property
    def allowed_video_extensions(self) -> List[str]:
        return [
            ext.strip().lower() if ext.strip().startswith(".") else f".{ext.strip().lower()}"
            for ext in self.ALLOWED_VIDEO_EXTENSIONS.split(",")
            if ext.strip()
        ]

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
