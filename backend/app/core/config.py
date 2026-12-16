from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ATHAR AI2 | منصة — أثر"
    DATABASE_URL: str = "sqlite:///./athar_ai2_local.db"

    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7

    TOKEN_ENCRYPTION_KEY: str = ""

    AI_PROVIDER: str = "mock"  # mock | gemini | openai_compatible
    GEMINI_API_KEY: str = ""
    OPENAI_COMPATIBLE_BASE_URL: str = ""
    OPENAI_COMPATIBLE_API_KEY: str = ""
    OPENAI_COMPATIBLE_MODEL: str = "gpt-4o-mini"

    STORAGE_PROVIDER: str = "local"
    META_GRAPH_API_VERSION: str = "v21.0"

    SCHEDULER_INTERVAL_SECONDS: int = 60
    CRON_SECRET_KEY: str = ""

    CORS_ORIGINS: str = "http://localhost:3000,http://localhost:8080"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()