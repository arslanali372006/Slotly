"""Booking Service: services, staff, schedules, availability, bookings (FR3, FR4, FR5).

Tenant isolation, layer by layer:
  1. tenant_id comes from the verified token (principal.tenant_id) and never from a request body;
  2. every query below filters on it explicitly;
  3. PostgreSQL row-level security rejects anything that slips through (see migrations/).
"""
import datetime as dt
import uuid
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from common.cache import get_cache
from common.config import get_settings
from common.db import get_db
from common.events import publish
from common.cors import add_cors
from common.health import health_router
from common.models import ACTIVE_BOOKING, Booking, Branch, Service, Staff, StaffHours, User
from common.security import Principal, current_principal, require_roles
from common.timeutil import aware, day_bounds, local_date, now, tz

app = FastAPI(title="Booking Service")
app.include_router(health_router("booking"))
add_cors(app)

STAFF_ROLES = ("owner", "staff")


# ---------- schemas ----------
class BranchIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    address: str | None = Field(default=None, max_length=200)


class ServiceIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    duration_min: int = Field(gt=0, le=600)
    price_pkr: int = Field(ge=0)


class ServicePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    duration_min: int | None = Field(default=None, gt=0, le=600)
    price_pkr: int | None = Field(default=None, ge=0)
    active: bool | None = None


class StaffIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    branch_id: uuid.UUID | None = None


class HoursBlock(BaseModel):
    weekday: int = Field(ge=0, le=6, description="Monday = 0")
    start_time: dt.time
    end_time: dt.time

    @field_validator("end_time")
    @classmethod
    def _ordered(cls, v, info):
        if "start_time" in info.data and v <= info.data["start_time"]:
            raise ValueError("end_time must be after start_time")
        return v


class BookingIn(BaseModel):
    service_id: uuid.UUID
    staff_id: uuid.UUID
    start_at: dt.datetime
    customer_name: str | None = Field(default=None, max_length=80)   # walk-ins entered by staff
    customer_phone: str | None = Field(default=None, max_length=32)


class RescheduleIn(BaseModel):
    start_at: dt.datetime
    staff_id: uuid.UUID | None = None


# ---------- helpers ----------
def _owned(db: Session, model, id_: uuid.UUID, tenant_id: uuid.UUID, what: str):
    row = db.scalars(select(model).where(model.id == id_, model.tenant_id == tenant_id)).first()
    if row is None:
        raise HTTPException(404, f"{what} not found")
    return row


def _booking_out(b: Booking) -> dict:
    return {"id": b.id, "service_id": b.service_id, "staff_id": b.staff_id, "start_at": b.start_at,
            "end_at": b.end_at, "status": b.status, "price_pkr": b.price_pkr,
            "customer_name": b.customer_name, "customer_phone": b.customer_phone}


def _payload(b: Booking, service: Service, staff: Staff, **extra) -> dict:
    return {"booking_id": str(b.id), "staff_id": str(b.staff_id), "service_id": str(b.service_id),
            "service_name": service.name, "staff_name": staff.name, "customer_name": b.customer_name,
            "customer_phone": b.customer_phone, "start_at": b.start_at.isoformat(),
            "end_at": b.end_at.isoformat(), "duration_min": service.duration_min,
            "price_pkr": b.price_pkr, **extra}


def _invalidate(tenant_id, staff_id, *moments: dt.datetime) -> None:
    cache = get_cache()
    for day in {local_date(m) for m in moments}:
        cache.delete_prefix(f"slots:{tenant_id}:{staff_id}:{day.isoformat()}:")


def _compute_slots(db: Session, tenant_id, staff_id, duration: int, day: dt.date) -> list[dt.datetime]:
    """All start times on `day` at which `duration` minutes fit inside working hours and
    do not touch a live booking. Cached in Redis; the cache holds the full day and 'now' is applied on read."""
    cache = get_cache()
    key = f"slots:{tenant_id}:{staff_id}:{day.isoformat()}:{duration}"
    cached = cache.get_json(key)
    if cached is not None:
        return [dt.datetime.fromisoformat(s) for s in cached]

    hours = db.scalars(select(StaffHours).where(
        StaffHours.tenant_id == tenant_id, StaffHours.staff_id == staff_id,
        StaffHours.weekday == day.weekday()).order_by(StaffHours.start_time)).all()
    lo, hi = day_bounds(day)
    busy = db.execute(select(Booking.start_at, Booking.end_at).where(
        Booking.tenant_id == tenant_id, Booking.staff_id == staff_id,
        Booking.status.in_(ACTIVE_BOOKING), Booking.start_at < hi, Booking.end_at > lo)).all()
    length, step = dt.timedelta(minutes=duration), dt.timedelta(minutes=get_settings().slot_step_minutes)
    slots = []
    for block in hours:
        cursor = dt.datetime.combine(day, block.start_time, tzinfo=tz())
        end = dt.datetime.combine(day, block.end_time, tzinfo=tz())
        while cursor + length <= end:
            if not any(cursor < b_end and cursor + length > b_start for b_start, b_end in busy):
                slots.append(cursor)
            cursor += step
    cache.set_json(key, [s.isoformat() for s in slots], get_settings().slot_cache_ttl_s)
    return slots


def _within_hours(db: Session, tenant_id, staff_id, start: dt.datetime, end: dt.datetime) -> bool:
    local_start, local_end = start.astimezone(tz()), end.astimezone(tz())
    if local_start.date() != local_end.date():
        return False
    blocks = db.scalars(select(StaffHours).where(
        StaffHours.tenant_id == tenant_id, StaffHours.staff_id == staff_id,
        StaffHours.weekday == local_start.weekday())).all()
    return any(b.start_time <= local_start.time() and local_end.time() <= b.end_time for b in blocks)


def _has_overlap(db: Session, tenant_id, staff_id, start, end, exclude_id=None) -> bool:
    q = select(Booking.id).where(Booking.tenant_id == tenant_id, Booking.staff_id == staff_id,
                                 Booking.status.in_(ACTIVE_BOOKING),
                                 Booking.start_at < end, Booking.end_at > start)
    if exclude_id:
        q = q.where(Booking.id != exclude_id)
    return db.scalars(q.limit(1)).first() is not None


def _check_start(principal: Principal, start: dt.datetime) -> None:
    grace = dt.timedelta(0) if principal.role == "customer" else dt.timedelta(minutes=15)
    if start < now() - grace:
        raise HTTPException(422, "start_at is in the past")


def _save_booking(db: Session, write) -> None:
    """Run `write` (flush + event + commit) and turn a lost race into a clean 409.

    The overlap pre-check can pass for two requests at once; the exclusion constraint in PostgreSQL is
    the final word, and it can fire at flush or at commit, so both sit inside this try."""
    try:
        write()
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23P01":  # exclusion_violation
            raise HTTPException(409, "That time was just taken. Please pick another slot.")
        raise


# ---------- branches, services, staff (FR3) ----------
@app.post("/v1/branches", status_code=201)
def create_branch(body: BranchIn, p: Principal = Depends(require_roles("owner")), db: Session = Depends(get_db)):
    branch = Branch(tenant_id=p.tenant_id, name=body.name, address=body.address)
    db.add(branch)
    db.commit()
    return {"id": branch.id, "name": branch.name, "address": branch.address}


@app.get("/v1/branches")
def list_branches(p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    rows = db.scalars(select(Branch).where(Branch.tenant_id == p.tenant_id).order_by(Branch.name)).all()
    return [{"id": r.id, "name": r.name, "address": r.address} for r in rows]


@app.post("/v1/services", status_code=201)
def create_service(body: ServiceIn, p: Principal = Depends(require_roles("owner")), db: Session = Depends(get_db)):
    svc = Service(tenant_id=p.tenant_id, name=body.name, duration_min=body.duration_min, price_pkr=body.price_pkr)
    db.add(svc)
    db.commit()
    return {"id": svc.id, "name": svc.name, "duration_min": svc.duration_min, "price_pkr": svc.price_pkr,
            "active": svc.active}


@app.get("/v1/services")
def list_services(p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    q = select(Service).where(Service.tenant_id == p.tenant_id).order_by(Service.name)
    if p.role == "customer":
        q = q.where(Service.active)
    return [{"id": s.id, "name": s.name, "duration_min": s.duration_min, "price_pkr": s.price_pkr,
             "active": s.active} for s in db.scalars(q)]


@app.patch("/v1/services/{service_id}")
def update_service(service_id: uuid.UUID, body: ServicePatch, p: Principal = Depends(require_roles("owner")),
                   db: Session = Depends(get_db)):
    svc = _owned(db, Service, service_id, p.tenant_id, "Service")
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(svc, field, value)
    db.commit()
    return {"id": svc.id, "name": svc.name, "duration_min": svc.duration_min, "price_pkr": svc.price_pkr,
            "active": svc.active}


@app.post("/v1/staff", status_code=201)
def create_staff(body: StaffIn, p: Principal = Depends(require_roles("owner")), db: Session = Depends(get_db)):
    if body.branch_id:
        _owned(db, Branch, body.branch_id, p.tenant_id, "Branch")
    member = Staff(tenant_id=p.tenant_id, name=body.name, branch_id=body.branch_id)
    db.add(member)
    db.commit()
    return {"id": member.id, "name": member.name, "branch_id": member.branch_id, "active": member.active}


@app.get("/v1/staff")
def list_staff(p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    rows = db.scalars(select(Staff).where(Staff.tenant_id == p.tenant_id, Staff.active).order_by(Staff.name)).all()
    return [{"id": r.id, "name": r.name, "branch_id": r.branch_id} for r in rows]


@app.get("/v1/staff/{staff_id}/hours")
def get_staff_hours(staff_id: uuid.UUID, p: Principal = Depends(require_roles(*STAFF_ROLES)),
                    db: Session = Depends(get_db)):
    """A staff member's weekly working hours (Monday = 0), for the schedule editor."""
    _owned(db, Staff, staff_id, p.tenant_id, "Staff member")
    rows = db.scalars(select(StaffHours).where(StaffHours.tenant_id == p.tenant_id, StaffHours.staff_id == staff_id)
                      .order_by(StaffHours.weekday, StaffHours.start_time)).all()
    return [{"weekday": r.weekday, "start_time": r.start_time, "end_time": r.end_time} for r in rows]


@app.put("/v1/staff/{staff_id}/hours")
def set_staff_hours(staff_id: uuid.UUID, blocks: list[HoursBlock], p: Principal = Depends(require_roles("owner")),
                    db: Session = Depends(get_db)):
    """Replace a staff member's weekly working hours."""
    _owned(db, Staff, staff_id, p.tenant_id, "Staff member")
    for old in db.scalars(select(StaffHours).where(StaffHours.tenant_id == p.tenant_id,
                                                  StaffHours.staff_id == staff_id)):
        db.delete(old)
    db.flush()
    for b in blocks:
        db.add(StaffHours(tenant_id=p.tenant_id, staff_id=staff_id, weekday=b.weekday,
                          start_time=b.start_time, end_time=b.end_time))
    db.commit()
    get_cache().delete_prefix(f"slots:{p.tenant_id}:{staff_id}:")
    return {"staff_id": staff_id, "blocks": len(blocks)}


# ---------- availability (FR4) ----------
@app.get("/v1/availability")
def availability(service_id: uuid.UUID, date: dt.date, staff_id: uuid.UUID | None = None,
                 p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    svc = _owned(db, Service, service_id, p.tenant_id, "Service")
    if staff_id:
        members = [_owned(db, Staff, staff_id, p.tenant_id, "Staff member")]
    else:
        members = db.scalars(select(Staff).where(Staff.tenant_id == p.tenant_id, Staff.active)).all()
    cutoff = now()
    out = []
    for m in members:
        slots = [s for s in _compute_slots(db, p.tenant_id, m.id, svc.duration_min, date) if s > cutoff]
        out.append({"staff_id": m.id, "staff_name": m.name, "slots": slots})
    return out


# ---------- bookings (FR5) ----------
@app.post("/v1/bookings", status_code=201)
def create_booking(body: BookingIn, p: Principal = Depends(require_roles("owner", "staff", "customer")),
                   db: Session = Depends(get_db)):
    svc = _owned(db, Service, body.service_id, p.tenant_id, "Service")
    member = _owned(db, Staff, body.staff_id, p.tenant_id, "Staff member")
    if not svc.active or not member.active:
        raise HTTPException(422, "Service or staff member is not available")
    start = aware(body.start_at)
    end = start + dt.timedelta(minutes=svc.duration_min)
    _check_start(p, start)

    if p.role == "customer":
        user = _owned(db, User, p.user_id, p.tenant_id, "Account")
        name, phone, customer_id = user.name, user.phone, user.id
    else:
        name, phone, customer_id = body.customer_name, body.customer_phone, None
    if not name or not phone:
        raise HTTPException(422, "customer_name and customer_phone are required")

    if not _within_hours(db, p.tenant_id, member.id, start, end):
        raise HTTPException(422, "Outside this staff member's working hours")
    if _has_overlap(db, p.tenant_id, member.id, start, end):
        raise HTTPException(409, "That time is not available")

    booking = Booking(id=uuid.uuid4(), tenant_id=p.tenant_id, staff_id=member.id, service_id=svc.id,
                      customer_user_id=customer_id, customer_name=name, customer_phone=phone,
                      start_at=start, end_at=end, price_pkr=svc.price_pkr)
    def write():
        db.add(booking)
        db.flush()
        publish(db, p.tenant_id, "booking.created", _payload(booking, svc, member))

    _save_booking(db, write)
    _invalidate(p.tenant_id, member.id, start, end)
    return _booking_out(booking)


@app.get("/v1/bookings")
def list_bookings(date: dt.date | None = None, staff_id: uuid.UUID | None = None, status: str | None = None,
                  limit: int = Query(100, ge=1, le=500), p: Principal = Depends(current_principal),
                  db: Session = Depends(get_db)):
    q = select(Booking).where(Booking.tenant_id == p.tenant_id)
    if p.role == "customer":
        q = q.where(Booking.customer_user_id == p.user_id)
    if date:
        lo, hi = day_bounds(date)
        q = q.where(Booking.start_at >= lo, Booking.start_at < hi)
    if staff_id:
        q = q.where(Booking.staff_id == staff_id)
    if status:
        q = q.where(Booking.status == status)
    return [_booking_out(b) for b in db.scalars(q.order_by(Booking.start_at).limit(limit))]


def _visible_booking(db: Session, p: Principal, booking_id: uuid.UUID) -> Booking:
    b = _owned(db, Booking, booking_id, p.tenant_id, "Booking")
    if p.role == "customer" and b.customer_user_id != p.user_id:
        raise HTTPException(404, "Booking not found")
    return b


@app.get("/v1/bookings/{booking_id}")
def get_booking(booking_id: uuid.UUID, p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    return _booking_out(_visible_booking(db, p, booking_id))


@app.post("/v1/bookings/{booking_id}/cancel")
def cancel_booking(booking_id: uuid.UUID, p: Principal = Depends(require_roles("owner", "staff", "customer")),
                   db: Session = Depends(get_db)):
    b = _visible_booking(db, p, booking_id)
    if b.status != "confirmed":
        raise HTTPException(409, f"A {b.status} booking cannot be cancelled")
    svc, member = db.get(Service, b.service_id), db.get(Staff, b.staff_id)
    b.status, b.updated_at = "cancelled", now()
    publish(db, p.tenant_id, "booking.cancelled", _payload(b, svc, member))
    db.commit()
    _invalidate(p.tenant_id, b.staff_id, b.start_at, b.end_at)
    return _booking_out(b)


@app.post("/v1/bookings/{booking_id}/reschedule")
def reschedule_booking(booking_id: uuid.UUID, body: RescheduleIn,
                       p: Principal = Depends(require_roles("owner", "staff", "customer")),
                       db: Session = Depends(get_db)):
    b = _visible_booking(db, p, booking_id)
    if b.status != "confirmed":
        raise HTTPException(409, f"A {b.status} booking cannot be rescheduled")
    svc = db.get(Service, b.service_id)
    member = _owned(db, Staff, body.staff_id or b.staff_id, p.tenant_id, "Staff member")
    start = aware(body.start_at)
    end = start + dt.timedelta(minutes=svc.duration_min)
    _check_start(p, start)
    if not _within_hours(db, p.tenant_id, member.id, start, end):
        raise HTTPException(422, "Outside this staff member's working hours")
    if _has_overlap(db, p.tenant_id, member.id, start, end, exclude_id=b.id):
        raise HTTPException(409, "That time is not available")

    old = {"old_start_at": b.start_at.isoformat(), "old_end_at": b.end_at.isoformat(),
           "old_staff_id": str(b.staff_id)}
    old_staff, old_start, old_end = b.staff_id, b.start_at, b.end_at
    b.staff_id, b.start_at, b.end_at, b.updated_at, b.reminder_sent_at = member.id, start, end, now(), None

    def write():
        db.flush()
        publish(db, p.tenant_id, "booking.rescheduled", _payload(b, svc, member, **old))

    _save_booking(db, write)
    _invalidate(p.tenant_id, old_staff, old_start, old_end)
    _invalidate(p.tenant_id, member.id, start, end)
    return _booking_out(b)


def _transition(db: Session, p: Principal, booking_id: uuid.UUID, allowed: tuple[str, ...], new_status: str,
                event: str | None):
    b = _owned(db, Booking, booking_id, p.tenant_id, "Booking")
    if b.status not in allowed:
        raise HTTPException(409, f"A {b.status} booking cannot move to {new_status}")
    b.status, b.updated_at = new_status, now()
    if event:
        publish(db, p.tenant_id, event, _payload(b, db.get(Service, b.service_id), db.get(Staff, b.staff_id)))
    db.commit()
    _invalidate(p.tenant_id, b.staff_id, b.start_at, b.end_at)
    return _booking_out(b)


@app.post("/v1/bookings/{booking_id}/check-in")
def check_in(booking_id: uuid.UUID, p: Principal = Depends(require_roles(*STAFF_ROLES)),
             db: Session = Depends(get_db)):
    return _transition(db, p, booking_id, ("confirmed",), "checked_in", None)


@app.post("/v1/bookings/{booking_id}/complete")
def complete(booking_id: uuid.UUID, p: Principal = Depends(require_roles(*STAFF_ROLES)),
             db: Session = Depends(get_db)):
    return _transition(db, p, booking_id, ("confirmed", "checked_in"), "completed", "booking.completed")


@app.post("/v1/bookings/{booking_id}/no-show")
def no_show(booking_id: uuid.UUID, p: Principal = Depends(require_roles(*STAFF_ROLES)),
            db: Session = Depends(get_db)):
    return _transition(db, p, booking_id, ("confirmed",), "no_show", "booking.no_show")
