"""Cross-origin access for the browser front-end.

The front-end runs on its own origin (for example http://localhost:5173 in development), so every
API must say which origins may call it. Origins come from CORS_ORIGINS (comma-separated). Authentication is a
bearer token in the Authorization header, not a cookie, so credentials are not enabled."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings


def add_cors(app: FastAPI) -> None:
    origins = [o.strip() for o in get_settings().cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["Content-Disposition", "Retry-After"], max_age=600)
