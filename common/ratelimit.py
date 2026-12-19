"""Per-client rate limiting with Redis counters (the plan's second use of Redis).

Fixed one-minute window per client address. If Redis is down the limiter lets requests through:
the WAF still rate-limits at the edge, and login stays available.
Behind a load balancer, run uvicorn with --proxy-headers so request.client is the real client."""
from fastapi import HTTPException, Request

from .cache import get_cache
from .config import get_settings


def rate_limit(name: str, setting: str):
    def dep(request: Request) -> None:
        limit = getattr(get_settings(), setting)
        client = request.client.host if request.client else "unknown"
        count = get_cache().incr(f"rl:{name}:{client}", 60)
        if count is not None and count > limit:
            raise HTTPException(429, "Too many attempts. Please wait a minute and try again.",
                                headers={"Retry-After": "60"})
    return dep
