"""Auth and Tenant Service: registration, login, roles, onboarding, data export and deletion (FR1, FR2, FR9)."""
import csv
import datetime as dt
import io
import re
import secrets
import uuid
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from common.db import get_db, get_system_db
from common.cors import add_cors
from common.health import health_router
from common.ratelimit import rate_limit
from common.models import (AuditLog, Booking, Branch, DailyStats, Invoice, Service, Staff,
                           StaffHours, Tenant, User)
from common.security import (DUMMY_HASH, Principal, create_token, current_principal, hash_password,
                             require_roles, verify_password)
from common.timeutil import now

app = FastAPI(title="Auth and Tenant Service")
app.include_router(health_router("auth"))
add_cors(app)

TRIAL_DAYS = 30


# ---------- schemas ----------
class RegisterTenantIn(BaseModel):
    salon_name: str = Field(min_length=2, max_length=80)
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9-]{2,39}$")
    plan: Literal["basic", "standard", "premium"] = "basic"
    owner_name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=32)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)
    tenant_slug: str | None = None  # omitted for platform admins


class RegisterCustomerIn(BaseModel):
    tenant_slug: str
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=32)
    password: str = Field(min_length=8, max_length=128)


class CreateStaffUserIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = None


class DeleteTenantIn(BaseModel):
    confirm_slug: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    tenant_id: uuid.UUID | None


class MeOut(BaseModel):
    user_id: uuid.UUID
    tenant_id: uuid.UUID | None
    role: str
    name: str
    email: str


# ---------- helpers ----------
def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:30]
    return slug if len(slug) >= 3 else f"salon-{slug}".strip("-")


def _token(user: User) -> TokenOut:
    return TokenOut(access_token=create_token(user.id, user.tenant_id, user.role),
                    role=user.role, tenant_id=user.tenant_id)


def _audit(db: Session, tenant_id, actor_id, action: str, **detail) -> None:
    db.add(AuditLog(tenant_id=tenant_id, actor_id=actor_id, action=action, detail=detail))


def _active_tenant_by_slug(db: Session, slug: str) -> Tenant | None:
    tenant = db.scalars(select(Tenant).where(Tenant.slug == slug)).first()
    return tenant if tenant and tenant.status == "active" else None


# ---------- endpoints ----------
@app.post("/v1/auth/register-tenant", response_model=TokenOut, status_code=201,
          dependencies=[Depends(rate_limit("signup", "rate_limit_signup_per_min"))])
def register_tenant(body: RegisterTenantIn, db: Session = Depends(get_system_db)):
    """FR1: a salon signs up, picks a plan and gets an owner account in one call."""
    base = body.slug or _slugify(body.salon_name)
    candidates = [base] if body.slug else [base] + [f"{base}-{secrets.token_hex(2)}" for _ in range(4)]
    tenant = None
    for slug in candidates:
        if db.scalars(select(Tenant).where(Tenant.slug == slug)).first():
            continue
        tenant = Tenant(id=uuid.uuid4(), slug=slug, name=body.salon_name, plan=body.plan,
                        trial_until=now() + dt.timedelta(days=TRIAL_DAYS))
        break
    if tenant is None:
        raise HTTPException(409, "That salon address is already taken")
    owner = User(id=uuid.uuid4(), tenant_id=tenant.id, email=body.email.lower(),
                 password_hash=hash_password(body.password), role="owner", name=body.owner_name,
                 phone=body.phone)
    try:
        db.add(tenant)
        db.flush()  # tenant row must exist before the owner row that points at it
        db.add(owner)
        _audit(db, tenant.id, owner.id, "tenant.registered", slug=tenant.slug, plan=tenant.plan)
        db.commit()
    except IntegrityError:  # lost a race for the same slug
        db.rollback()
        raise HTTPException(409, "That salon address is already taken")
    return _token(owner)


@app.post("/v1/auth/login", response_model=TokenOut,
          dependencies=[Depends(rate_limit("login", "rate_limit_login_per_min"))])
def login(body: LoginIn, db: Session = Depends(get_system_db)):
    user = None
    if body.tenant_slug:
        tenant = _active_tenant_by_slug(db, body.tenant_slug)
        if tenant:
            user = db.scalars(select(User).where(User.tenant_id == tenant.id,
                                                 User.email == body.email.lower())).first()
    else:
        user = db.scalars(select(User).where(User.tenant_id.is_(None), User.email == body.email.lower())).first()
    # Same work and same answer whether the account exists or not.
    if not verify_password(body.password, user.password_hash if user else DUMMY_HASH) or user is None:
        raise HTTPException(401, "Wrong email or password")
    return _token(user)


@app.get("/v1/public/salons/{slug}", dependencies=[Depends(rate_limit("public", "rate_limit_public_per_min"))])
def public_salon(slug: str, db: Session = Depends(get_system_db)):
    """No login needed: what a customer sees on a salon's booking page before signing in.
    Only the salon name, its active services and its active staff names are exposed."""
    tenant = _active_tenant_by_slug(db, slug)
    if tenant is None:
        raise HTTPException(404, "Salon not found")
    services = db.scalars(select(Service).where(Service.tenant_id == tenant.id, Service.active)
                          .order_by(Service.name)).all()
    staff = db.scalars(select(Staff).where(Staff.tenant_id == tenant.id, Staff.active).order_by(Staff.name)).all()
    return {"name": tenant.name, "slug": tenant.slug,
            "services": [{"id": s.id, "name": s.name, "duration_min": s.duration_min, "price_pkr": s.price_pkr}
                         for s in services],
            "staff": [{"id": m.id, "name": m.name} for m in staff]}


@app.get("/v1/tenant")
def my_tenant(principal: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    """The signed-in user's own salon: name, plan, status and when the free month ends."""
    t = db.get(Tenant, principal.tenant_id)
    return {"id": t.id, "slug": t.slug, "name": t.name, "plan": t.plan, "status": t.status,
            "trial_until": t.trial_until, "created_at": t.created_at}


@app.post("/v1/auth/register-customer", response_model=TokenOut, status_code=201,
          dependencies=[Depends(rate_limit("signup", "rate_limit_signup_per_min"))])
def register_customer(body: RegisterCustomerIn, db: Session = Depends(get_system_db)):
    tenant = _active_tenant_by_slug(db, body.tenant_slug)
    if tenant is None:
        raise HTTPException(404, "Salon not found")
    user = User(tenant_id=tenant.id, email=body.email.lower(), password_hash=hash_password(body.password),
                role="customer", name=body.name, phone=body.phone)
    try:
        db.add(user)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists at this salon")
    return _token(user)


@app.get("/v1/auth/me", response_model=MeOut)
def me(principal: Principal = Depends(current_principal), db: Session = Depends(get_system_db)):
    user = db.get(User, principal.user_id)
    if user is None:
        raise HTTPException(401, "Account no longer exists")
    return MeOut(user_id=user.id, tenant_id=user.tenant_id, role=user.role, name=user.name, email=user.email)


@app.post("/v1/users", status_code=201)
def create_staff_user(body: CreateStaffUserIn, principal: Principal = Depends(require_roles("owner")),
                      db: Session = Depends(get_db)):
    """The owner gives a stylist or front-desk person a login."""
    user = User(tenant_id=principal.tenant_id, email=body.email.lower(),
                password_hash=hash_password(body.password), role="staff", name=body.name, phone=body.phone)
    try:
        db.add(user)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists")
    return {"id": user.id, "email": user.email, "role": user.role, "name": user.name}


EXPORT_TABLES = [("branches", Branch), ("services", Service), ("staff", Staff), ("staff_hours", StaffHours),
                 ("bookings", Booking), ("invoices", Invoice), ("daily_stats", DailyStats)]


def _row(obj, skip=()) -> dict:
    return {c.key: getattr(obj, c.key) for c in inspect(obj).mapper.column_attrs if c.key not in skip}


@app.get("/v1/tenant/export")
def export_tenant(principal: Principal = Depends(require_roles("owner")), db: Session = Depends(get_db)):
    """FR9: everything the salon owns, in an open format. Password hashes are never exported."""
    tenant = db.get(Tenant, principal.tenant_id)
    data = {"exported_at": now(), "tenant": _row(tenant),
            "users": [_row(u, skip=("password_hash",)) for u in db.scalars(select(User).where(User.tenant_id == principal.tenant_id))]}
    for name, model in EXPORT_TABLES:
        data[name] = [_row(r) for r in db.scalars(select(model).where(model.tenant_id == principal.tenant_id))]
    return Response(content=_dump(data), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{tenant.slug}-export.json"'})


CSV_TABLES = {"customers": None, "services": Service, "staff": Staff, "bookings": Booking, "invoices": Invoice}


@app.get("/v1/tenant/export/{table}.csv")
def export_csv(table: str, principal: Principal = Depends(require_roles("owner")), db: Session = Depends(get_db)):
    """FR9: one table as CSV, for salons that want to open their data in a spreadsheet."""
    if table not in CSV_TABLES:
        raise HTTPException(404, f"Choose one of: {', '.join(CSV_TABLES)}")
    if table == "customers":
        rows = [_row(u, skip=("password_hash", "tenant_id", "role")) for u in db.scalars(
            select(User).where(User.tenant_id == principal.tenant_id, User.role == "customer"))]
        fields = ["id", "name", "email", "phone", "created_at"]
    else:
        model = CSV_TABLES[table]
        rows = [_row(r) for r in db.scalars(select(model).where(model.tenant_id == principal.tenant_id))]
        fields = [c.key for c in inspect(model).column_attrs]
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for r in rows:
        # a cell starting with = + - @ would run as a formula in Excel: prefix it with a quote
        writer.writerow({k: ("'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v)
                         for k, v in jsonable_encoder(r).items()})
    return Response(content=out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{table}.csv"'})


def _dump(data) -> bytes:
    import json
    return json.dumps(jsonable_encoder(data), indent=2).encode()


def _delete_tenant(db: Session, tenant_id: uuid.UUID, actor_id: uuid.UUID, reason: str) -> None:
    tenant = db.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(404, "Tenant not found")
    _audit(db, tenant_id, actor_id, "tenant.deleted", slug=tenant.slug, reason=reason)
    db.execute(delete(Tenant).where(Tenant.id == tenant_id))  # ON DELETE CASCADE removes every tenant row
    db.commit()


@app.delete("/v1/tenant", status_code=204)
def delete_my_tenant(body: DeleteTenantIn, principal: Principal = Depends(require_roles("owner")),
                     db: Session = Depends(get_system_db)):
    """FR9: the owner deletes the salon and all its data. Needs the salon address typed as confirmation."""
    tenant = db.get(Tenant, principal.tenant_id)
    if tenant is None or tenant.slug != body.confirm_slug:
        raise HTTPException(422, "confirm_slug does not match this salon")
    _delete_tenant(db, principal.tenant_id, principal.user_id, "owner request")
    return Response(status_code=204)


@app.delete("/v1/operator/tenants/{tenant_id}", status_code=204)
def operator_delete_tenant(tenant_id: uuid.UUID, principal: Principal = Depends(require_roles("admin")),
                           db: Session = Depends(get_system_db)):
    """End of contract or termination: the operator removes a tenant."""
    _delete_tenant(db, tenant_id, principal.user_id, "operator")
    return Response(status_code=204)
