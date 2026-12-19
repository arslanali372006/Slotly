"""Database sessions.

Layer 3 of tenant isolation lives here: every tenant session sets `app.tenant_id` at the start of
every transaction, and PostgreSQL row-level security filters on it. The setting is transaction-local,
so a pooled connection can never carry one tenant's context into another request.
"""
import uuid
from functools import lru_cache

from fastapi import Depends, HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from .config import get_settings
from .security import Principal, current_principal


@lru_cache
def app_engine():
    return create_engine(get_settings().database_url, pool_size=5, max_overflow=10, pool_pre_ping=True)


@lru_cache
def system_engine():
    return create_engine(get_settings().system_database_url, pool_size=3, max_overflow=5, pool_pre_ping=True)


def reset_engines() -> None:
    """Drop cached engines (used by tests)."""
    for fn in (app_engine, system_engine):
        if fn.cache_info().currsize:
            fn().dispose()
        fn.cache_clear()


def tenant_session(tenant_id: uuid.UUID) -> Session:
    """A session for the salon_app role, pinned to one tenant."""
    session = Session(app_engine(), expire_on_commit=False)
    tid = str(uuid.UUID(str(tenant_id)))  # validates the value before it reaches SQL

    @event.listens_for(session, "after_begin")
    def _pin_tenant(_session, _txn, connection):
        connection.exec_driver_sql("SELECT set_config('app.tenant_id', %s, true)", (tid,))

    return session


def system_session() -> Session:
    """A session for the salon_system role. Only for code that legitimately crosses tenants."""
    return Session(system_engine(), expire_on_commit=False)


def get_db(principal: Principal = Depends(current_principal)):
    """FastAPI dependency: a tenant-pinned session. The tenant comes from the verified token only."""
    if principal.tenant_id is None:
        raise HTTPException(403, "This endpoint is for salon accounts")
    session = tenant_session(principal.tenant_id)
    try:
        yield session
    finally:
        session.close()


def get_system_db():
    session = system_session()
    try:
        yield session
    finally:
        session.close()
