"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Pinned application settings with safe offline defaults."""

    model_config = SettingsConfigDict(
        env_file=(".env",),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Property AI"
    app_version: str = "1.0.0"
    prompt_version: str = "v1.0.0"

    # AI Provider
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    ai_timeout_seconds: int = 90
    ai_max_retries: int = 1
    stale_job_grace_seconds: int = 30

    # Geo & Context Providers
    geoapify_api_key: str = ""
    maptiler_api_key: str = ""
    mapillary_access_token: str = ""
    open_elevation_api_key: str = ""
    open_meteo_enabled: bool = False

    # Database
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "property_ai"
    use_mock_db: bool = False

    # Security & Sessions
    session_secret: str = "dev-only-insecure-secret-change-me"
    session_ttl_seconds: int = 60 * 60 * 24 * 7  # 7 days
    cookie_secure: bool = False
    allowed_origins: str = "http://localhost:3000"

    # Storage, Media Limits & Retention
    media_root: str = "./data/media"
    s3_bucket: str = ""
    s3_region: str = ""
    retention_days: int = 365
    max_photos_per_inspection: int = 10
    min_photos_per_inspection: int = 1
    max_photo_size_mb: int = 10
    max_photo_pixels: int = 40_000_000
    max_concurrent_uploads: int = 4

    # Feature flags
    demo_mode_enabled: bool = True

    @property
    def max_photo_bytes(self) -> int:
        return self.max_photo_size_mb * 1024 * 1024

    @property
    def media_path(self) -> Path:
        return Path(self.media_root).resolve()

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def stale_job_seconds(self) -> int:
        return self.ai_timeout_seconds + self.stale_job_grace_seconds


@lru_cache
def get_settings() -> Settings:
    return Settings()
