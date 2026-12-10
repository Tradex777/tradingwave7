"""Runtime configuration (12-factor: everything from environment variables)."""

from __future__ import annotations

import logging
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

log = logging.getLogger("tw_api")

_DEV_JWT_SECRET = "dev-only-insecure-jwt-secret-change-me-0123456789"
# 32 bytes, base64. Dev/test only; production must set DATA_ENCRYPTION_KEY (KMS-managed).
_DEV_DATA_KEY = "ZGV2LW9ubHktZGF0YS1rZXktMzItYnl0ZXMtbG9uZyE="


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    env: str = Field("development", alias="TW_ENV")
    api_prefix: str = "/api/v1"
    database_url: str = Field("sqlite:///./tradingwave-dev.db", alias="DATABASE_URL")
    auto_create_schema: bool = Field(True, alias="AUTO_CREATE_SCHEMA")  # dev convenience; prod runs Alembic
    jwt_secret: str = Field(_DEV_JWT_SECRET, alias="JWT_SECRET")
    jwt_ttl_minutes: int = Field(60, alias="JWT_TTL_MINUTES")
    mfa_token_ttl_minutes: int = Field(5, alias="MFA_TOKEN_TTL_MINUTES")
    data_encryption_key: str = Field(_DEV_DATA_KEY, alias="DATA_ENCRYPTION_KEY")
    cors_origins: str = Field("http://localhost:3000,http://127.0.0.1:3000", alias="CORS_ORIGINS")
    redis_url: str | None = Field(None, alias="REDIS_URL")
    rate_limit_enabled: bool = Field(True, alias="RATE_LIMIT_ENABLED")
    rate_limit_default: int = Field(600, alias="RATE_LIMIT_PER_MINUTE")
    rate_limit_auth: int = Field(20, alias="RATE_LIMIT_AUTH_PER_MINUTE")
    max_backtest_bars: int = Field(250_000, alias="MAX_BACKTEST_BARS")
    max_api_bars: int = Field(20_000, alias="MAX_API_BARS")
    paper_lookback_days: int = Field(5, alias="PAPER_LOOKBACK_TRADING_DAYS")

    @property
    def is_production(self) -> bool:
        return self.env.lower() in ("production", "prod", "staging")

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def check(self) -> None:
        insecure = self.jwt_secret == _DEV_JWT_SECRET or self.data_encryption_key == _DEV_DATA_KEY
        if self.is_production:
            if insecure:
                raise RuntimeError("JWT_SECRET and DATA_ENCRYPTION_KEY must be set in production")
            if self.database_url.startswith("sqlite"):
                raise RuntimeError("SQLite is for development/tests only")
            if len(self.jwt_secret) < 32:
                raise RuntimeError("JWT_SECRET must be at least 32 characters")
        elif insecure:
            log.warning("Using development secrets. Never use this configuration outside local development.")


@lru_cache
def get_settings() -> Settings:
    s = Settings()  # type: ignore[call-arg]
    s.check()
    return s
