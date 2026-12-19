"""Notification Service logic (FR6): confirmations, reschedules, cancellations and reminders, sent over
WhatsApp first with SMS as fallback. Failures raise so the queue retries with back-off and finally parks
the message in the dead-letter state; a failing provider never touches the booking itself."""
import datetime as dt
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from common.config import get_settings
from common.models import Booking, Event, NotificationLog, Service, Staff, User
from common.timeutil import now, tz

from . import providers

log = logging.getLogger("notification")

CUSTOMER_CHANNELS = ("whatsapp", "sms")


def _when(iso: str) -> str:
    return dt.datetime.fromisoformat(iso).astimezone(tz()).strftime("%a %d %b, %I:%M %p")


def build_message(kind: str, p: dict) -> str:
    who, svc, staff, when = p["customer_name"], p["service_name"], p["staff_name"], _when(p["start_at"])
    if kind == "confirmation":
        return f"Hi {who}, your {svc} with {staff} is confirmed for {when}."
    if kind == "reschedule":
        return f"Hi {who}, your {svc} has moved to {when} with {staff}."
    if kind == "cancellation":
        return f"Hi {who}, your {svc} booking for {when} has been cancelled."
    if kind == "reminder":
        return f"Reminder: {who}, your {svc} with {staff} is at {when}. Reply to this message to reschedule."
    raise ValueError(kind)


def send_with_fallback(provider: providers.Provider, to: str, text: str,
                       channels: tuple[str, ...] = CUSTOMER_CHANNELS) -> str:
    """Try each channel in order. Returns the channel that worked; raises if all fail."""
    errors = []
    for channel in channels:
        try:
            provider.send(channel, to, text)
            return channel
        except providers.ProviderError as exc:
            errors.append(f"{channel}: {exc}")
    raise providers.ProviderError("; ".join(errors))


EVENT_KIND = {"booking.created": "confirmation", "booking.rescheduled": "reschedule",
              "booking.cancelled": "cancellation"}


def handle_event(db: Session, event: Event) -> None:
    """Queue handler. Safe to run twice for the same event: notification_log dedupes on (event, recipient)."""
    if event.type == "invoice.paid":
        return _send_receipt(db, event)
    kind = EVENT_KIND[event.type]
    to = event.payload["customer_phone"]
    already = db.scalars(select(NotificationLog.id).where(
        NotificationLog.event_id == event.id, NotificationLog.recipient == to)).first()
    if already:
        return
    channel = send_with_fallback(providers.get_provider(), to, build_message(kind, event.payload))
    db.add(NotificationLog(tenant_id=event.tenant_id, event_id=event.id,
                           booking_id=event.payload["booking_id"], kind=kind, channel=channel, recipient=to))


def _send_receipt(db: Session, event: Event) -> None:
    owner = db.scalars(select(User).where(User.tenant_id == event.tenant_id, User.role == "owner")
                       .order_by(User.created_at).limit(1)).first()
    if owner is None:
        return
    if db.scalars(select(NotificationLog.id).where(NotificationLog.event_id == event.id,
                                                   NotificationLog.recipient == owner.email)).first():
        return
    p = event.payload
    text = f"Payment received: PKR {p['amount_pkr']:,} for {p['period']}. Thank you."
    channel = send_with_fallback(providers.get_provider(), owner.email, text, channels=("email",))
    db.add(NotificationLog(tenant_id=event.tenant_id, event_id=event.id, kind="receipt",
                           channel=channel, recipient=owner.email))


def send_due_reminders(db: Session, limit: int = 50) -> int:
    """Remind customers whose booking starts within the lead time. Runs on the worker's polling loop."""
    s = get_settings()
    horizon = now() + dt.timedelta(hours=s.reminder_lead_hours)
    due = db.scalars(select(Booking).where(
        Booking.status == "confirmed", Booking.reminder_sent_at.is_(None),
        Booking.start_at > now(), Booking.start_at <= horizon)
        .order_by(Booking.start_at).limit(limit).with_for_update(skip_locked=True)).all()
    sent = 0
    for b in due:
        svc, staff = db.get(Service, b.service_id), db.get(Staff, b.staff_id)
        payload = {"customer_name": b.customer_name, "service_name": svc.name, "staff_name": staff.name,
                   "start_at": b.start_at.isoformat()}
        try:
            channel = send_with_fallback(providers.get_provider(), b.customer_phone,
                                         build_message("reminder", payload))
        except providers.ProviderError as exc:
            log.warning("reminder for booking %s failed, will retry: %s", b.id, exc)
            continue  # reminder_sent_at stays empty, so the next loop tries again
        b.reminder_sent_at = now()
        db.add(NotificationLog(tenant_id=b.tenant_id, booking_id=b.id, kind="reminder", channel=channel,
                               recipient=b.customer_phone))
        sent += 1
    db.commit()
    return sent
