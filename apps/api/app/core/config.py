"""Application settings, read once from the environment (and `.env` locally)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "development"

    # Supabase Postgres through the pooler (transaction mode, port 6543).
    database_url: str = ""

    # Supabase Auth: tokens are verified against the project's JWKS.
    supabase_url: str = ""
    supabase_jwks_url: str = ""
    jwt_audience: str = "authenticated"
    # Server-side Storage uploads (Notion import images). Empty: images are skipped.
    supabase_secret_key: str = ""

    # Optional: when unset, rate limiting and caching are no-ops.
    upstash_redis_url: str | None = None
    write_rate_limit_per_minute: int = Field(default=30, ge=1)

    # Comma-separated list. Only needed for cross-origin calls; the web app
    # normally proxies /api through its own origin.
    allowed_origins: str = ""

    # Phase 6: reminders. Empty values switch the matching channel off.
    cron_secret: str = ""
    vapid_private_key: str = ""
    vapid_public_key: str = ""
    vapid_subject: str = "mailto:admin@example.com"
    telegram_bot_token: str = ""
    telegram_webhook_secret: str = ""
    telegram_bot_username: str = ""

    # Two-way Google Calendar sync. Empty: the Settings card says it isn't set up.
    google_client_id: str = ""
    google_client_secret: str = ""

    @property
    def jwt_issuer(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
