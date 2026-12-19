"""Transactional-outbox event queue on PostgreSQL.

publish() writes the event and one delivery row per subscribed consumer in the SAME transaction as
the business change, so a booking and its event either both exist or neither does. Consumers claim
deliveries with FOR UPDATE SKIP LOCKED, retry with exponential back-off, and park a message as
'dead' (the dead-letter queue) after too many attempts.

In AWS this table is the outbox: a small relay can forward rows to SQS without changing any
producer or consumer code, because both only use publish() and run_once().
"""
import datetime as dt
import logging
import uuid
from typing import Callable

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .config import get_settings
from .models import Event, EventDelivery

log = logging.getLogger("events")

SUBSCRIPTIONS: dict[str, list[str]] = {
    "booking.created": ["notification", "billing"],
    "booking.rescheduled": ["notification", "billing"],
    "booking.cancelled": ["notification", "billing"],
    "booking.completed": ["billing"],
    "booking.no_show": ["billing"],
    "invoice.paid": ["notification"],
}


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def publish(db: Session, tenant_id: uuid.UUID, type_: str, payload: dict) -> uuid.UUID:
    """Add an event to the caller's open transaction. The caller commits."""
    event = Event(id=uuid.uuid4(), tenant_id=tenant_id, type=type_, payload=payload)
    db.add(event)
    db.flush()
    for consumer in SUBSCRIPTIONS[type_]:
        db.add(EventDelivery(event_id=event.id, tenant_id=tenant_id, consumer=consumer))
    db.flush()
    return event.id


def run_once(db: Session, consumer: str, handler: Callable[[Session, Event], None]) -> bool:
    """Process at most one pending delivery. Returns True if one was claimed (done or failed).

    The handler runs inside the same transaction that marks the delivery done, so database effects
    (e.g. statistics) are applied exactly once. Anything the handler does outside the database,
    such as sending a message, can repeat if the commit fails, so those handlers must be idempotent.
    """
    s = get_settings()
    delivery = db.scalars(
        select(EventDelivery)
        .where(EventDelivery.consumer == consumer, EventDelivery.status == "pending",
               EventDelivery.available_at <= _now())
        .order_by(EventDelivery.available_at, EventDelivery.id)
        .limit(1).with_for_update(skip_locked=True)
    ).first()
    if delivery is None:
        db.rollback()
        return False
    delivery_id = delivery.id
    event = db.get(Event, delivery.event_id)
    try:
        with db.begin_nested():
            handler(db, event)
        delivery.status = "done"
        delivery.updated_at = _now()
        db.commit()
    except Exception as exc:  # handler failed: undo its writes, record the failure, schedule a retry
        db.rollback()
        log.warning("delivery %s (%s) failed: %s", delivery_id, consumer, exc)
        _record_failure(db, delivery_id, str(exc)[:500], s.queue_max_attempts, s.queue_backoff_base_s)
    return True


def _record_failure(db: Session, delivery_id: int, error: str, max_attempts: int, base_s: int) -> None:
    delivery = db.scalars(select(EventDelivery).where(EventDelivery.id == delivery_id)
                          .with_for_update()).one()
    attempts = delivery.attempts + 1
    values = {"attempts": attempts, "last_error": error, "updated_at": _now()}
    if attempts >= max_attempts:
        values["status"] = "dead"
    else:
        values["available_at"] = _now() + dt.timedelta(seconds=base_s * 2 ** (attempts - 1))
    db.execute(update(EventDelivery).where(EventDelivery.id == delivery_id).values(**values))
    db.commit()


def drain(db: Session, consumer: str, handler, limit: int = 100) -> int:
    n = 0
    while n < limit and run_once(db, consumer, handler):
        n += 1
    return n
