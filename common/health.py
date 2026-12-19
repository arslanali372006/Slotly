from fastapi import APIRouter, HTTPException
from sqlalchemy import text

from .db import app_engine


def health_router(service: str) -> APIRouter:
    router = APIRouter(tags=["health"])

    @router.get("/health")
    def live():
        """Liveness: the process is up. Used by the load balancer health check."""
        return {"service": service, "status": "ok"}

    @router.get("/health/ready")
    def ready():
        """Readiness: the database answers."""
        try:
            with app_engine().connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception:
            raise HTTPException(503, "database unavailable")
        return {"service": service, "status": "ready"}

    return router
