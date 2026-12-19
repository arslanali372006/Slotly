"""Billing and Analytics (FR7, FR8, FR10): dashboard from events, invoices, payment callbacks, operator console."""
import datetime as dt
import json

from sqlalchemy import select, update

from common.db import system_session
from common.models import Invoice, Tenant
from services.billing.main import sign
from services.billing.stats import apply_event
from services.billing.worker import tick as billing_tick

from .conftest import bearer, make_admin, next_weekday_at


def rng(day):
    return f"?from={day.isoformat()}&to={day.isoformat()}"


def test_dashboard_counts_bookings_revenue_noshows_and_utilisation(api, salon_a):
    start = next_weekday_at(10)
    day = start.date()
    ids = [salon_a.book(start + dt.timedelta(hours=i)).json()["id"] for i in range(4)]   # 4 x 60 min
    api.booking.post(f"/v1/bookings/{ids[0]}/complete", headers=salon_a.h)
    api.booking.post(f"/v1/bookings/{ids[1]}/complete", headers=salon_a.h)
    api.booking.post(f"/v1/bookings/{ids[2]}/no-show", headers=salon_a.h)
    api.booking.post(f"/v1/bookings/{ids[3]}/cancel", headers=salon_a.h)
    assert billing_tick() == 8       # 4 created + 2 completed + 1 no_show + 1 cancelled
    d = api.billing.get("/v1/dashboard" + rng(day), headers=salon_a.h).json()
    assert d["bookings"] == 4 and d["completed"] == 2 and d["no_shows"] == 1 and d["cancelled"] == 1
    assert d["revenue_pkr"] == 4000
    assert d["no_show_rate"] == round(1 / 3, 4)
    # 3 live bookings x 60 min (cancelled one removed) over an 8-hour day = 180 / 480
    assert d["booked_minutes"] == 180 and d["utilisation"] == round(180 / 480, 4)
    assert d["per_day"][0]["revenue_pkr"] == 4000


def test_reschedule_moves_minutes_between_days(api, salon_a):
    start = next_weekday_at(10)
    b = salon_a.book(start).json()
    other_day = next_weekday_at(10, days_ahead=3)
    if other_day.date() == start.date():
        other_day = next_weekday_at(10, days_ahead=4)
    api.booking.post(f"/v1/bookings/{b['id']}/reschedule", headers=salon_a.h, json={"start_at": other_day.isoformat()})
    billing_tick()
    d1 = api.billing.get("/v1/dashboard" + rng(start.date()), headers=salon_a.h).json()
    d2 = api.billing.get("/v1/dashboard" + rng(other_day.date()), headers=salon_a.h).json()
    assert (d1["bookings"], d1["booked_minutes"]) == (0, 0)
    assert (d2["bookings"], d2["booked_minutes"]) == (1, 60)


def test_dashboard_is_private_to_each_salon_and_to_staff_and_owner(api, salon_a, salon_b):
    start = next_weekday_at(10)
    salon_a.book(start)
    billing_tick()
    assert api.billing.get("/v1/dashboard" + rng(start.date()), headers=salon_b.h).json()["bookings"] == 0
    assert api.billing.get("/v1/dashboard" + rng(start.date()), headers=salon_a.customer()).status_code == 403
    assert api.billing.get("/v1/dashboard?from=2026-01-10&to=2026-01-01", headers=salon_a.h).status_code == 422


def test_stats_event_applied_twice_in_separate_transactions_is_prevented_by_queue(api, salon_a):
    salon_a.book(next_weekday_at(10))
    billing_tick()
    assert billing_tick() == 0       # the delivery is done; a second round finds nothing to apply


# ---------- invoices and payments ----------
def end_trial(tenant_id):
    with system_session() as db:
        db.execute(update(Tenant).where(Tenant.id == tenant_id).values(
            trial_until=dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=1)))
        db.commit()


def test_invoice_run_skips_trials_prices_by_plan_and_is_idempotent(api, salon_a, salon_b):
    admin = make_admin(api)
    month = dt.date.today().replace(day=1).isoformat()
    r = api.billing.post(f"/v1/operator/invoices/run?month={month}", headers=admin)
    assert r.json()["created"] == 0                      # both salons are in their free first month
    end_trial(salon_a.tenant_id)
    assert api.billing.post(f"/v1/operator/invoices/run?month={month}", headers=admin).json()["created"] == 1
    assert api.billing.post(f"/v1/operator/invoices/run?month={month}", headers=admin).json()["created"] == 0
    inv = api.billing.get("/v1/invoices", headers=salon_a.h).json()
    assert len(inv) == 1 and inv[0]["amount_pkr"] == 6000 and inv[0]["plan"] == "standard" and inv[0]["status"] == "open"
    assert api.billing.get("/v1/invoices", headers=salon_b.h).json() == []


def _open_invoice(api, salon):
    end_trial(salon.tenant_id)
    admin = make_admin(api)
    api.billing.post(f"/v1/operator/invoices/run?month={dt.date.today().replace(day=1).isoformat()}", headers=admin)
    return api.billing.get("/v1/invoices", headers=salon.h).json()[0]


def callback(api, invoice, **override):
    body = json.dumps({"invoice_id": invoice["id"], "status": "paid", "amount_pkr": invoice["amount_pkr"],
                       "reference": "JC-123456", **override}).encode()
    return api.billing.post("/v1/webhooks/payments/jazzcash", content=body, headers={"X-Signature": sign(body)})


def test_payment_callback_marks_invoice_paid_once(api, salon_a):
    inv = _open_invoice(api, salon_a)
    assert callback(api, inv).json() == {"status": "paid"}
    assert callback(api, inv).json() == {"status": "already_processed"}     # gateway retry is harmless
    paid = api.billing.get("/v1/invoices", headers=salon_a.h).json()[0]
    assert paid["status"] == "paid" and paid["paid_at"]
    with system_session() as db:
        from common.models import Event
        assert len(db.scalars(select(Event).where(Event.type == "invoice.paid")).all()) == 1


def test_payment_callback_rejects_bad_signature_wrong_amount_unknown_invoice(api, salon_a):
    inv = _open_invoice(api, salon_a)
    body = json.dumps({"invoice_id": inv["id"], "status": "paid", "amount_pkr": 6000, "reference": "x"}).encode()
    assert api.billing.post("/v1/webhooks/payments/jazzcash", content=body,
                            headers={"X-Signature": "0" * 64}).status_code == 401
    assert api.billing.post("/v1/webhooks/payments/jazzcash", content=body).status_code == 401
    assert callback(api, inv, amount_pkr=5999).status_code == 422
    assert callback(api, {"id": "00000000-0000-0000-0000-000000000000", "amount_pkr": 6000}).status_code == 404
    bad = b"not json"
    assert api.billing.post("/v1/webhooks/payments/jazzcash", content=bad,
                            headers={"X-Signature": sign(bad)}).status_code == 422
    assert api.billing.get("/v1/invoices", headers=salon_a.h).json()[0]["status"] == "open"


def test_failed_payment_leaves_invoice_open(api, salon_a):
    inv = _open_invoice(api, salon_a)
    assert callback(api, inv, status="failed").json() == {"status": "ignored"}
    assert api.billing.get("/v1/invoices", headers=salon_a.h).json()[0]["status"] == "open"


def test_receipt_email_goes_to_owner_after_payment(api, salon_a, monkeypatch):
    from services.notification import providers
    from services.notification.worker import tick
    sent = []

    class P:
        def send(self, channel, to, text): sent.append((channel, to, text))
    monkeypatch.setattr(providers, "get_provider", lambda: P())
    callback(api, _open_invoice(api, salon_a))
    tick()
    assert sent and sent[0][0] == "email" and sent[0][1] == "owner@glow-studio.pk" and "6,000" in sent[0][2]


# ---------- message usage and operator console ----------
def test_message_usage_against_allowance(api, salon_a, monkeypatch):
    from services.notification import providers
    from services.notification.worker import tick

    class P:
        def send(self, channel, to, text):
            if channel == "whatsapp":
                raise providers.ProviderError("down")
    monkeypatch.setattr(providers, "get_provider", lambda: P())
    salon_a.book(next_weekday_at(10))
    salon_a.book(next_weekday_at(12))
    tick()
    u = api.billing.get("/v1/usage/messages", headers=salon_a.h).json()
    assert u["plan"] == "standard" and u["allowance"] == 600
    assert u["by_channel"] == {"sms": 2} and u["total"] == 2 and u["over_allowance"] == 0 and u["billable_sms"] == 0


def test_operator_console(api, salon_a, salon_b):
    admin = make_admin(api)
    salon_a.book(next_weekday_at(10))
    tenants = api.billing.get("/v1/operator/tenants", headers=admin).json()
    assert {t["slug"] for t in tenants} == {"glow-studio", "bella-parlour"}
    assert all(t["in_trial"] for t in tenants)
    summary = api.billing.get("/v1/operator/summary", headers=admin).json()
    assert summary["active_tenants"] == 2 and summary["queue"]["pending"] == 2   # notification + billing
    assert summary["queue"]["dead"] == 0 and summary["monthly_recurring_revenue_pkr"] == 0   # both in trial
    assert api.billing.get("/v1/operator/dead-letters", headers=admin).json() == []
    for path in ("/v1/operator/tenants", "/v1/operator/summary", "/v1/operator/dead-letters"):
        assert api.billing.get(path, headers=salon_a.h).status_code == 403
        assert api.billing.get(path).status_code == 401
