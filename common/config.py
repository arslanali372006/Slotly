"""Runtime settings, read from environment variables (Secrets Manager injects them in AWS)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_JWT_SECRET = "dev-only-change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"

    # Two database roles. Tenant-scoped services use salon_app (RLS enforced by tenant).
    # Only code that must work across tenants (login, webhooks, queue workers,
    # operator console) gets salon_system.
    database_url: str = "postgresql+psycopg://salon_app:salon_app@localhost:5432/salon"
    system_database_url: str = "postgresql+psycopg://salon_system:salon_system@localhost:5432/salon"

    jwt_secret: str = DEV_JWT_SECRET
    jwt_issuer: str = "salon-platform"
    jwt_ttl_minutes: int = 15

    redis_url: str = "redis://localhost:6379/0"  # "memory://" = in-process cache (tests)
    slot_cache_ttl_s: int = 60

    tenant_tz: str = "Asia/Karachi"
    slot_step_minutes: int = 15
    reminder_lead_hours: int = 24

    cors_origins: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"
    rate_limit_public_per_min: int = 120
    rate_limit_login_per_min: int = 10
    rate_limit_signup_per_min: int = 20

    payment_webhook_secret: str = "dev-webhook-secret"

    queue_max_attempts: int = 5
    queue_backoff_base_s: int = 10
    worker_poll_s: float = 2.0

    notification_provider: str = "log"  # "log" prints messages; plug WhatsApp/SMS adapters in providers.py

    # Message allowance per plan per month (assumption: tune against real pricing).
    allowance_basic: int = 300
    allowance_standard: int = 600
    allowance_premium: int = 1500

    def allowance(self, plan: str) -> int:
        return {"basic": self.allowance_basic, "standard": self.allowance_standard,
                "premium": self.allowance_premium}[plan]


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if s.app_env == "production" and (s.jwt_secret == DEV_JWT_SECRET or len(s.jwt_secret) < 32):
        raise RuntimeError("JWT_SECRET must be set to a random value of at least 32 characters in production")
    return s
