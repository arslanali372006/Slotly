"""Event queue and Notification Service (FR6): retries, dead-letter, fallback, idempotency, reminders."""
import datetime as dt

import pytest
from sqlalchemy import select, update

from common.db import system_session
from common.events import drain, run_once
from common.models import Booking, EventDelivery, NotificationLog
from services.notification import handlers, providers
from services.notification.worker import tick

from .conftest import next_weekday_at


class FakeProvider:
    def __init__(self, fail_channels=()):
        self.sent, self.fail_channels = [], set(fail_channels)

    def send(self, channel, to, text):
        if channel in self.fail_channels:
            raise providers.ProviderError(f"{channel} gateway down")
        self.sent.append((channel, to, text))


@pytest.fixture
def provider(monkeypatch):
    p = FakeProvider()
    monkeypatch.setattr(providers, "get_provider", lambda: p)
    return p


def deliveries(consumer="notification"):
    with system_session() as db:
        return list(db.scalars(select(EventDelivery).where(EventDelivery.consumer == consumer)
                               .order_by(EventDelivery.id)))


def test_confirmation_is_sent_over_whatsapp(api, salon_a, provider):
    salon_a.book(next_weekday_at(12))
    assert tick() >= 1
    assert len(provider.sent) == 1
    channel, to, text = provider.sent[0]
    assert channel == "whatsapp" and to == "03001234567"
    assert "confirmed" in text and "Haircut" in text and "Sana" in text
    assert deliveries()[0].status == "done"


def test_falls_back_to_sms_when_whatsapp_is_down(api, salon_a, provider):
    provider.fail_channels = {"whatsapp"}
    salon_a.book(next_weekday_at(12))
    tick()
    assert [c for c, *_ in provider.sent] == ["sms"]
    with system_session() as db:
        assert db.scalars(select(NotificationLog.channel)).one() == "sms"


def test_provider_outage_never_blocks_a_booking_and_is_retried_with_backoff(api, salon_a, provider):
    provider.fail_channels = {"whatsapp", "sms"}
    r = salon_a.book(next_weekday_at(12))
    assert r.status_code == 201                      # booking succeeds regardless of messaging
    tick()
    d = deliveries()[0]
    assert d.status == "pending" and d.attempts == 1 and "gateway down" in d.last_error
    assert d.available_at > dt.datetime.now(dt.timezone.utc)          # waits before the next try
    assert tick() == 0                                                # not due yet, nothing happens
    # provider recovers; once the back-off passes the message goes out
    provider.fail_channels = set()
    with system_session() as db:
        db.execute(update(EventDelivery).values(available_at=dt.datetime.now(dt.timezone.utc)))
        db.commit()
    tick()
    assert deliveries()[0].status == "done" and len(provider.sent) == 1


def test_message_moves_to_dead_letter_after_max_attempts(api, salon_a, provider):
    provider.fail_channels = {"whatsapp", "sms"}
    salon_a.book(next_weekday_at(12))
    for _ in range(3):                                # QUEUE_MAX_ATTEMPTS=3 in tests
        tick()
        with system_session() as db:
            db.execute(update(EventDelivery).where(EventDelivery.status == "pending")
                       .values(available_at=dt.datetime.now(dt.timezone.utc)))
            db.commit()
    d = deliveries()[0]
    assert d.status == "dead" and d.attempts == 3
    assert tick() == 0                                # dead messages are not retried


def test_same_event_delivered_twice_sends_one_message(api, salon_a, provider):
    salon_a.book(next_weekday_at(12))
    tick()
    with system_session() as db:    # simulate the queue redelivering after a crash
        db.execute(update(EventDelivery).where(EventDelivery.consumer == "notification")
                   .values(status="pending"))
        db.commit()
    tick()
    assert len(provider.sent) == 1


def test_cancel_and_reschedule_messages(api, salon_a, provider):
    start = next_weekday_at(12)
    b = salon_a.book(start).json()
    api.booking.post(f"/v1/bookings/{b['id']}/reschedule", headers=salon_a.h,
                     json={"start_at": (start + dt.timedelta(hours=2)).isoformat()})
    api.booking.post(f"/v1/bookings/{b['id']}/cancel", headers=salon_a.h)
    tick()
    texts = [t for *_, t in provider.sent]
    assert len(texts) == 3
    assert any("confirmed" in t for t in texts) and any("moved" in t for t in texts) \
        and any("cancelled" in t for t in texts)


def test_a_failing_handler_does_not_block_later_messages(api, salon_a, salon_b, provider):
    salon_a.book(next_weekday_at(12))
    salon_b.book(next_weekday_at(12), customer_phone="03999999999")
    calls = []

    def flaky(db, event):
        calls.append(event.payload["customer_phone"])
        if event.payload["customer_phone"] == "03001234567":
            raise RuntimeError("boom")
        handlers.handle_event(db, event)

    with system_session() as db:
        assert drain(db, "notification", flaky) == 2
    assert [d.status for d in deliveries()] == ["pending", "done"]


def test_reminder_goes_out_once_for_bookings_in_the_next_24_hours(api, salon_a, provider):
    soon = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)
    with system_session() as db:   # place a booking directly so the test is independent of opening hours
        from common.models import Booking
        import uuid
        db.add(Booking(id=uuid.uuid4(), tenant_id=salon_a.tenant_id, staff_id=salon_a.staff["id"],
                       service_id=salon_a.service["id"], customer_name="Maha", customer_phone="03451112222",
                       start_at=soon, end_at=soon + dt.timedelta(hours=1), price_pkr=2000))
        far = soon + dt.timedelta(days=5)
        db.add(Booking(id=uuid.uuid4(), tenant_id=salon_a.tenant_id, staff_id=salon_a.staff["id"],
                       service_id=salon_a.service["id"], customer_name="Far", customer_phone="03450000000",
                       start_at=far, end_at=far + dt.timedelta(hours=1), price_pkr=2000))
        db.commit()
    tick()
    reminders = [(c, to) for c, to, t in provider.sent if "Reminder" in t]
    assert reminders == [("whatsapp", "03451112222")]
    tick()
    assert len([1 for *_, t in provider.sent if "Reminder" in t]) == 1     # not repeated


def test_failed_reminder_is_retried_on_the_next_round(api, salon_a, provider):
    provider.fail_channels = {"whatsapp", "sms"}
    soon = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)
    import uuid
    with system_session() as db:
        db.add(Booking(id=uuid.uuid4(), tenant_id=salon_a.tenant_id, staff_id=salon_a.staff["id"],
                       service_id=salon_a.service["id"], customer_name="M", customer_phone="0345",
                       start_at=soon, end_at=soon + dt.timedelta(hours=1), price_pkr=1))
        db.commit()
    tick()
    assert not provider.sent
    provider.fail_channels = set()
    tick()
    assert len(provider.sent) == 1


def test_run_once_returns_false_on_empty_queue():
    with system_session() as db:
        assert run_once(db, "notification", lambda *_: None) is False
