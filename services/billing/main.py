"""Billing and Analytics Service: plans, invoices, payment callbacks, owner dashboard, operator console
(FR7, FR8, FR10)."""
import datetime as dt
import hashlib
import hmac
import json
import uuid
from calendar import monthrange

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from common.config import get_settings
from common.db import get_db, get_system_db, system_session
from common.events import publish
from common.cors import add_cors
from common.health import health_router
from common.models import (Booking, DailyStats, EventDelivery, Invoice, NotificationLog, Staff,
                           StaffHours, Tenant)
from common.security import Principal, require_roles
from common.timeutil import day_bounds, local_date, now, tz

app = FastAPI(title="Billing and Analytics Service")
app.include_router(health_router("billing"))
add_cors(app)

PLAN_PRICE_PKR = {"basic": 3000, "standard": 6000, "premium": 12000}


# ---------- owner: invoices, dashboard, message usage ----------
@app.get("/v1/invoices")
def my_invoices(p: Principal = Depends(require_roles("owner")), db: Session = Depends(get_db)):
    rows = db.scalars(select(Invoice).where(Invoice.tenant_id == p.tenant_id).order_by(Invoice.period.desc()))
    return [{"id": i.id, "period": i.period, "plan": i.plan, "amount_pkr": i.amount_pkr, "status": i.status,
             "paid_at": i.paid_at} for i in rows]


def _available_minutes(db: Session, tenant_id, start: dt.date, end: dt.date) -> int:
    """Working minutes of all active staff over start..end inclusive."""
    per_weekday = dict.fromkeys(range(7), 0)
    rows = db.execute(select(StaffHours.weekday, StaffHours.start_time, StaffHours.end_time)
                      .join(Staff, (Staff.id == StaffHours.staff_id) & (Staff.tenant_id == StaffHours.tenant_id))
                      .where(StaffHours.tenant_id == tenant_id, Staff.active)).all()
    for weekday, s, e in rows:
        per_weekday[weekday] += (e.hour * 60 + e.minute) - (s.hour * 60 + s.minute)
    total, day = 0, start
    while day <= end:
        total += per_weekday[day.weekday()]
        day += dt.timedelta(days=1)
    return total


@app.get("/v1/dashboard")
def dashboard(from_date: dt.date = Query(alias="from"), to_date: dt.date = Query(alias="to"),
              p: Principal = Depends(require_roles("owner", "staff")), db: Session = Depends(get_db)):
    """FR7: bookings, revenue, utilisation and no-shows for a date range (at most 366 days)."""
    if to_date < from_date or (to_date - from_date).days > 365:
        raise HTTPException(422, "Choose a range of 1 to 366 days")
    days = db.scalars(select(DailyStats).where(
        DailyStats.tenant_id == p.tenant_id, DailyStats.day >= from_date, DailyStats.day <= to_date)
        .order_by(DailyStats.day)).all()
    total = {c: sum(getattr(d, c) for d in days)
             for c in ("bookings", "cancelled", "completed", "no_shows", "revenue_pkr", "booked_minutes")}
    available = _available_minutes(db, p.tenant_id, from_date, to_date)
    finished = total["completed"] + total["no_shows"]
    return {
        "from": from_date, "to": to_date, **total,
        "no_show_rate": round(total["no_shows"] / finished, 4) if finished else 0.0,
        "utilisation": round(min(total["booked_minutes"] / available, 1.0), 4) if available else 0.0,
        "per_day": [{"day": d.day, "bookings": d.bookings, "cancelled": d.cancelled, "completed": d.completed,
                     "no_shows": d.no_shows, "revenue_pkr": d.revenue_pkr} for d in days],
    }


def _month_range(month: dt.date) -> tuple[dt.datetime, dt.datetime]:
    first = month.replace(day=1)
    nxt = first.replace(year=first.year + (first.month == 12), month=first.month % 12 + 1)
    return day_bounds(first)[0], day_bounds(nxt)[0]


def _message_usage(db: Session, tenant_id, month: dt.date) -> dict:
    lo, hi = _month_range(month)
    rows = db.execute(select(NotificationLog.channel, func.count()).where(
        NotificationLog.tenant_id == tenant_id, NotificationLog.created_at >= lo,
        NotificationLog.created_at < hi).group_by(NotificationLog.channel)).all()
    return dict(rows)


@app.get("/v1/usage/messages")
def message_usage(month: dt.date | None = None, p: Principal = Depends(require_roles("owner")),
                  db: Session = Depends(get_db)):
    """Messages sent this month against the plan allowance. SMS beyond it is passed through at cost."""
    month = (month or local_date(now())).replace(day=1)
    tenant = db.get(Tenant, p.tenant_id)
    by_channel = _message_usage(db, p.tenant_id, month)
    allowance = get_settings().allowance(tenant.plan)
    total = sum(by_channel.values())
    return {"month": month, "plan": tenant.plan, "allowance": allowance, "by_channel": by_channel,
            "total": total, "over_allowance": max(0, total - allowance),
            "billable_sms": min(by_channel.get("sms", 0), max(0, total - allowance))}


# ---------- invoices and payment callback (FR8) ----------
def run_invoices(db: Session, period: dt.date) -> int:
    """Issue invoices for `period` (a month). Re-running is harmless: one invoice per tenant per month."""
    period = period.replace(day=1)
    period_end = _month_range(period)[1]
    created = 0
    for tenant in db.scalars(select(Tenant).where(Tenant.status == "active")):
        if tenant.trial_until and tenant.trial_until >= period_end:
            continue  # still in the free first month
        stmt = insert(Invoice).values(id=uuid.uuid4(), tenant_id=tenant.id, period=period, plan=tenant.plan,
                                      amount_pkr=PLAN_PRICE_PKR[tenant.plan], status="open"
                                      ).on_conflict_do_nothing(index_elements=["tenant_id", "period"]
                                                               ).returning(Invoice.id)
        created += db.execute(stmt).first() is not None
    db.commit()
    return created


class PaymentCallback(BaseModel):
    invoice_id: uuid.UUID
    status: str
    amount_pkr: int
    reference: str


def process_payment(data: dict) -> dict:
    cb = PaymentCallback(**data)
    with system_session() as db:
        invoice = db.scalars(select(Invoice).where(Invoice.id == cb.invoice_id).with_for_update()).first()
        if invoice is None:
            raise HTTPException(404, "Unknown invoice")
        if invoice.status == "paid":
            return {"status": "already_processed"}  # gateways retry; paying twice must be harmless
        if cb.status != "paid":
            return {"status": "ignored"}
        if cb.amount_pkr != invoice.amount_pkr:
            raise HTTPException(422, "Amount does not match the invoice")
        invoice.status, invoice.paid_at, invoice.payment_ref = "paid", now(), cb.reference
        publish(db, invoice.tenant_id, "invoice.paid",
                {"invoice_id": str(invoice.id), "amount_pkr": invoice.amount_pkr,
                 "period": invoice.period.isoformat()})
        db.commit()
        return {"status": "paid"}


def sign(body: bytes, secret: str | None = None) -> str:
    return hmac.new((secret or get_settings().payment_webhook_secret).encode(), body, hashlib.sha256).hexdigest()


@app.post("/v1/webhooks/payments/{provider}")
async def payment_webhook(provider: str, request: Request):
    """Payment-gateway callback. Authenticated by an HMAC-SHA256 signature of the raw body in X-Signature.
    Real JazzCash / Easypaisa / card gateways each sign differently: put an adapter in front of process_payment."""
    body = await request.body()
    if not hmac.compare_digest(request.headers.get("X-Signature", ""), sign(body)):
        raise HTTPException(401, "Bad signature")
    try:
        data = json.loads(body)
        return await run_in_threadpool(process_payment, data)
    except (json.JSONDecodeError, ValidationError, TypeError):
        raise HTTPException(422, "Malformed callback")


# ---------- operator console (FR10) ----------
@app.post("/v1/operator/invoices/run")
def operator_run_invoices(month: dt.date, p: Principal = Depends(require_roles("admin")),
                          db: Session = Depends(get_system_db)):
    return {"month": month.replace(day=1), "created": run_invoices(db, month)}


@app.get("/v1/operator/tenants")
def operator_tenants(p: Principal = Depends(require_roles("admin")), db: Session = Depends(get_system_db)):
    """Every salon with its plan, bookings this month and message usage."""
    month = local_date(now()).replace(day=1)
    lo, hi = _month_range(month)
    bookings = dict(db.execute(select(Booking.tenant_id, func.count()).where(
        Booking.start_at >= lo, Booking.start_at < hi).group_by(Booking.tenant_id)).all())
    messages = dict(db.execute(select(NotificationLog.tenant_id, func.count()).where(
        NotificationLog.created_at >= lo, NotificationLog.created_at < hi)
        .group_by(NotificationLog.tenant_id)).all())
    return [{"id": t.id, "slug": t.slug, "name": t.name, "plan": t.plan, "status": t.status,
             "in_trial": bool(t.trial_until and t.trial_until > now()),
             "bookings_this_month": bookings.get(t.id, 0), "messages_this_month": messages.get(t.id, 0),
             "allowance": get_settings().allowance(t.plan)}
            for t in db.scalars(select(Tenant).order_by(Tenant.created_at))]


@app.get("/v1/operator/summary")
def operator_summary(p: Principal = Depends(require_roles("admin")), db: Session = Depends(get_system_db)):
    """Platform health at a glance: tenants, recurring revenue and queue depth (dead messages need a person)."""
    tenants = db.scalars(select(Tenant).where(Tenant.status == "active")).all()
    queue = dict(db.execute(select(EventDelivery.status, func.count()).group_by(EventDelivery.status)).all())
    oldest = db.scalar(select(func.min(EventDelivery.available_at)).where(EventDelivery.status == "pending"))
    return {"active_tenants": len(tenants),
            "monthly_recurring_revenue_pkr": sum(PLAN_PRICE_PKR[t.plan] for t in tenants if not (
                t.trial_until and t.trial_until > now())),
            "queue": {"pending": queue.get("pending", 0), "dead": queue.get("dead", 0), "done": queue.get("done", 0),
                      "oldest_pending_age_s": int((now() - oldest).total_seconds()) if oldest else 0}}


@app.get("/v1/operator/dead-letters")
def operator_dead_letters(p: Principal = Depends(require_roles("admin")), db: Session = Depends(get_system_db)):
    rows = db.scalars(select(EventDelivery).where(EventDelivery.status == "dead")
                      .order_by(EventDelivery.updated_at.desc()).limit(100))
    return [{"id": r.id, "event_id": r.event_id, "tenant_id": r.tenant_id, "consumer": r.consumer,
             "attempts": r.attempts, "last_error": r.last_error} for r in rows]
