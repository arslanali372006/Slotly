"""Dashboard figures, kept up to date by consuming booking events (FR7).

Each event moves a few counters on one or two days of the daily_stats table:
  created      bookings +1, booked minutes +duration            (on the booking's day)
  cancelled    cancelled +1, booked minutes -duration
  rescheduled  old day: bookings -1, minutes -duration;  new day: bookings +1, minutes +duration
  completed    completed +1, revenue +price
  no_show      no_shows +1  (the staff member's time was still held, so minutes stay)
"""
import datetime as dt

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from common.models import DailyStats, Event
from common.timeutil import local_date

COLUMNS = ("bookings", "cancelled", "completed", "no_shows", "revenue_pkr", "booked_minutes")


def _bump(db: Session, tenant_id, day: dt.date, **delta: int) -> None:
    stmt = insert(DailyStats).values(tenant_id=tenant_id, day=day, **{c: delta.get(c, 0) for c in COLUMNS})
    stmt = stmt.on_conflict_do_update(
        index_elements=[DailyStats.tenant_id, DailyStats.day],
        set_={c: getattr(DailyStats, c) + delta[c] for c in delta})
    db.execute(stmt)


def apply_event(db: Session, event: Event) -> None:
    p, t = event.payload, event.type
    day = local_date(dt.datetime.fromisoformat(p["start_at"]))
    minutes = p["duration_min"]
    if t == "booking.created":
        _bump(db, event.tenant_id, day, bookings=1, booked_minutes=minutes)
    elif t == "booking.cancelled":
        _bump(db, event.tenant_id, day, cancelled=1, booked_minutes=-minutes)
    elif t == "booking.rescheduled":
        old_day = local_date(dt.datetime.fromisoformat(p["old_start_at"]))
        _bump(db, event.tenant_id, old_day, bookings=-1, booked_minutes=-minutes)
        _bump(db, event.tenant_id, day, bookings=1, booked_minutes=minutes)
    elif t == "booking.completed":
        _bump(db, event.tenant_id, day, completed=1, revenue_pkr=p["price_pkr"])
    elif t == "booking.no_show":
        _bump(db, event.tenant_id, day, no_shows=1)
