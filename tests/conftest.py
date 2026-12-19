"""Test harness. Tests run against a REAL PostgreSQL, because row-level security and the no-overlap
constraint are database features that a mock would not exercise.

Two ways to get a database:
  * TEST_ADMIN_URL=postgresql://user:pass@host:port/postgres   (a superuser on any running server,
    for example `docker compose up -d db`); or
  * if PostgreSQL server binaries are installed, a throwaway cluster is started automatically.
"""
import os
import shutil
import socket
import subprocess
import tempfile
import uuid
from pathlib import Path

import psycopg
import pytest

ROOT = Path(__file__).resolve().parent.parent
DB = "salon_test"
ADMIN_URL = os.environ.get("TEST_ADMIN_URL")
PORT = None

if not ADMIN_URL:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        PORT = s.getsockname()[1]
    ADMIN_URL = f"postgresql://postgres@127.0.0.1:{PORT}/postgres"


def _hostport(url: str) -> str:
    from urllib.parse import urlparse
    u = urlparse(url)
    return f"{u.hostname}:{u.port or 5432}"


HP = _hostport(ADMIN_URL)
os.environ.update({
    "APP_ENV": "test",
    "DATABASE_URL": f"postgresql+psycopg://salon_app:salon_app@{HP}/{DB}",
    "SYSTEM_DATABASE_URL": f"postgresql+psycopg://salon_system:salon_system@{HP}/{DB}",
    "ADMIN_DATABASE_URL": f"postgresql+psycopg://postgres@{HP}/{DB}" if PORT else
        ADMIN_URL.replace("postgresql://", "postgresql+psycopg://").rsplit("/", 1)[0] + f"/{DB}",
    "REDIS_URL": "memory://",
    "JWT_SECRET": "test-secret-0123456789-0123456789-abcdef",
    "PAYMENT_WEBHOOK_SECRET": "test-webhook-secret",
    "QUEUE_BACKOFF_BASE_S": "1",
    "QUEUE_MAX_ATTEMPTS": "3",
})


def _find_pg_bin() -> Path | None:
    for base in sorted(Path("/usr/lib/postgresql").glob("*/bin"), reverse=True):
        if (base / "initdb").exists():
            return base
    which = shutil.which("initdb")
    return Path(which).parent if which else None


@pytest.fixture(scope="session", autouse=True)
def database():
    proc_dir = None
    if PORT:  # start our own cluster
        pg_bin = _find_pg_bin()
        if pg_bin is None:
            pytest.skip("No PostgreSQL available: set TEST_ADMIN_URL or install the server binaries")
        proc_dir = Path(tempfile.mkdtemp(prefix="salon-pg-"))
        os.chmod(proc_dir, 0o755)
        data = proc_dir / "data"
        prefix = []
        if os.geteuid() == 0:  # PostgreSQL refuses to run as root
            shutil.chown(proc_dir, "postgres")
            prefix = ["runuser", "-u", "postgres", "--"]
        run = lambda *a: subprocess.run([*prefix, *a], check=True, capture_output=True)
        run(str(pg_bin / "initdb"), "-D", str(data), "-A", "trust", "-U", "postgres", "-E", "UTF8", "--locale=C.UTF-8")
        run(str(pg_bin / "pg_ctl"), "-D", str(data), "-o", f"-p {PORT} -k {proc_dir} -c listen_addresses=127.0.0.1",
            "-l", str(proc_dir / "log"), "-w", "start")

    with psycopg.connect(ADMIN_URL, autocommit=True) as c:
        c.execute(f"DROP DATABASE IF EXISTS {DB} WITH (FORCE)")
        c.execute(f"CREATE DATABASE {DB} ENCODING 'UTF8' TEMPLATE template0")
        for role in ("salon_app", "salon_system"):
            c.execute(f"DROP ROLE IF EXISTS {role}") if False else None
            exists = c.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,)).fetchone()
            if not exists:
                c.execute(f"CREATE ROLE {role} LOGIN PASSWORD '{role}'")
    with psycopg.connect(ADMIN_URL.rsplit("/", 1)[0] + f"/{DB}", autocommit=True) as c:
        c.execute("GRANT USAGE ON SCHEMA public TO salon_app, salon_system")

    from alembic import command
    from alembic.config import Config
    cfg = Config(str(ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(ROOT / "migrations"))
    command.upgrade(cfg, "head")

    yield

    from common.db import reset_engines
    reset_engines()
    if proc_dir:
        pg_bin = _find_pg_bin()
        prefix = ["runuser", "-u", "postgres", "--"] if os.geteuid() == 0 else []
        subprocess.run([*prefix, str(pg_bin / "pg_ctl"), "-D", str(proc_dir / "data"), "-m", "immediate", "stop"],
                       capture_output=True)
        shutil.rmtree(proc_dir, ignore_errors=True)


@pytest.fixture(autouse=True)
def clean_state(database):
    """Empty every table before each test and reset caches."""
    from common.cache import get_cache
    with psycopg.connect(ADMIN_URL.rsplit("/", 1)[0] + f"/{DB}", autocommit=True) as c:
        c.execute("TRUNCATE tenants, audit_log CASCADE")
    get_cache.cache_clear()
    yield


# ---------------- helpers shared by tests ----------------
from fastapi.testclient import TestClient  # noqa: E402


class Api:
    """Thin wrapper holding one TestClient per service plus a bearer token."""

    def __init__(self):
        from services.auth.main import app as auth
        from services.billing.main import app as billing
        from services.booking.main import app as booking
        self.auth, self.booking, self.billing = TestClient(auth), TestClient(booking), TestClient(billing)


@pytest.fixture(scope="session")
def api():
    return Api()


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


class Salon:
    """A registered salon with an owner token, one service, one stylist working Mon-Sat 10:00-18:00."""

    def __init__(self, api: Api, name: str, slug: str | None = None):
        self.api = api
        r = api.auth.post("/v1/auth/register-tenant", json={
            "salon_name": name, "slug": slug, "plan": "standard", "owner_name": f"Owner of {name}",
            "email": f"owner@{(slug or name).replace(' ', '')}.pk", "password": "correct-horse-1"})
        assert r.status_code == 201, r.text
        self.token = r.json()["access_token"]
        self.tenant_id = r.json()["tenant_id"]
        self.slug = slug
        self.h = bearer(self.token)
        self.service = api.booking.post("/v1/services", headers=self.h, json={
            "name": "Haircut", "duration_min": 60, "price_pkr": 2000}).json()
        self.staff = api.booking.post("/v1/staff", headers=self.h, json={"name": "Sana"}).json()
        hours = [{"weekday": d, "start_time": "10:00:00", "end_time": "18:00:00"} for d in range(6)]
        assert api.booking.put(f"/v1/staff/{self.staff['id']}/hours", headers=self.h, json=hours).status_code == 200

    def book(self, start, headers=None, **extra):
        body = {"service_id": self.service["id"], "staff_id": self.staff["id"], "start_at": start.isoformat(),
                "customer_name": "Ayesha", "customer_phone": "03001234567", **extra}
        return self.api.booking.post("/v1/bookings", headers=headers or self.h, json=body)

    def customer(self, email="cust@example.com", phone="03111234567"):
        r = self.api.auth.post("/v1/auth/register-customer", json={
            "tenant_slug": self.slug, "name": "Customer", "email": email, "phone": phone,
            "password": "customer-pass-1"})
        assert r.status_code == 201, r.text
        return bearer(r.json()["access_token"])


def next_weekday_at(hour: int, minute: int = 0, days_ahead: int = 2):
    """A future Mon-Sat datetime in salon-local time."""
    import datetime as dt
    from common.timeutil import now, tz
    day = (now().astimezone(tz()) + dt.timedelta(days=days_ahead)).date()
    while day.weekday() == 6:
        day += dt.timedelta(days=1)
    return dt.datetime.combine(day, dt.time(hour, minute), tzinfo=tz())


@pytest.fixture
def salon_a(api):
    return Salon(api, "Glow Studio", slug="glow-studio")


@pytest.fixture
def salon_b(api):
    return Salon(api, "Bella Parlour", slug="bella-parlour")


def make_admin(api: Api) -> dict:
    """Create a platform admin directly in the database and log in."""
    from common.db import system_session
    from common.models import User
    from common.security import hash_password
    with system_session() as db:
        db.add(User(tenant_id=None, email="ops@platform.pk", password_hash=hash_password("admin-pass-123"),
                    role="admin", name="Ops"))
        db.commit()
    r = api.auth.post("/v1/auth/login", json={"email": "ops@platform.pk", "password": "admin-pass-123"})
    assert r.status_code == 200, r.text
    return bearer(r.json()["access_token"])
