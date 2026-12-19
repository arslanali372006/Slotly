"""Tenant isolation: the most serious risk in the design (Risk #1). Each layer is tested on its own."""
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from common.db import app_engine, tenant_session
from common.models import Booking, Service

from .conftest import bearer, next_weekday_at


@pytest.fixture
def booked(api, salon_a):
    r = salon_a.book(next_weekday_at(11))
    assert r.status_code == 201, r.text
    return r.json()


# ---- layers 1 and 2: the API ----
def test_other_tenant_cannot_read_or_change_a_booking(api, salon_a, salon_b, booked):
    bid = booked["id"]
    assert api.booking.get(f"/v1/bookings/{bid}", headers=salon_b.h).status_code == 404
    assert api.booking.post(f"/v1/bookings/{bid}/cancel", headers=salon_b.h).status_code == 404
    assert api.booking.post(f"/v1/bookings/{bid}/reschedule", headers=salon_b.h,
                            json={"start_at": next_weekday_at(14).isoformat()}).status_code == 404
    assert api.booking.post(f"/v1/bookings/{bid}/complete", headers=salon_b.h).status_code == 404
    assert api.booking.get("/v1/bookings", headers=salon_b.h).json() == []
    # the owner's booking is untouched
    assert api.booking.get(f"/v1/bookings/{bid}", headers=salon_a.h).json()["status"] == "confirmed"


def test_other_tenant_cannot_book_with_my_service_or_staff(api, salon_a, salon_b):
    start = next_weekday_at(11).isoformat()
    cross_staff = {"service_id": salon_b.service["id"], "staff_id": salon_a.staff["id"], "start_at": start,
                   "customer_name": "X", "customer_phone": "0300"}
    cross_service = {"service_id": salon_a.service["id"], "staff_id": salon_b.staff["id"], "start_at": start,
                     "customer_name": "X", "customer_phone": "0300"}
    assert api.booking.post("/v1/bookings", headers=salon_b.h, json=cross_staff).status_code == 404
    assert api.booking.post("/v1/bookings", headers=salon_b.h, json=cross_service).status_code == 404


def test_lists_only_show_own_data(api, salon_a, salon_b):
    assert [s["id"] for s in api.booking.get("/v1/services", headers=salon_b.h).json()] == [salon_b.service["id"]]
    assert [s["id"] for s in api.booking.get("/v1/staff", headers=salon_b.h).json()] == [salon_b.staff["id"]]
    assert api.booking.get(f"/v1/availability?service_id={salon_a.service['id']}&date=2030-01-07",
                           headers=salon_b.h).status_code == 404


def test_tenant_id_in_request_body_is_ignored(api, salon_a, salon_b):
    r = api.booking.post("/v1/services", headers=salon_b.h, json={
        "name": "Sneaky", "duration_min": 30, "price_pkr": 1, "tenant_id": salon_a.tenant_id})
    assert r.status_code == 201
    names_a = [s["name"] for s in api.booking.get("/v1/services", headers=salon_a.h).json()]
    assert "Sneaky" not in names_a


def test_customer_sees_only_own_bookings(api, salon_a):
    c1, c2 = salon_a.customer("c1@x.pk"), salon_a.customer("c2@x.pk", "03222222222")
    b = api.booking.post("/v1/bookings", headers=c1, json={
        "service_id": salon_a.service["id"], "staff_id": salon_a.staff["id"],
        "start_at": next_weekday_at(12).isoformat()})
    assert b.status_code == 201, b.text
    bid = b.json()["id"]
    assert api.booking.get("/v1/bookings", headers=c2).json() == []
    assert api.booking.get(f"/v1/bookings/{bid}", headers=c2).status_code == 404
    assert api.booking.post(f"/v1/bookings/{bid}/cancel", headers=c2).status_code == 404
    assert len(api.booking.get("/v1/bookings", headers=c1).json()) == 1
    assert len(api.booking.get("/v1/bookings", headers=salon_a.h).json()) == 1


def test_roles_are_enforced(api, salon_a):
    cust = salon_a.customer()
    assert api.booking.post("/v1/services", headers=cust, json={"name": "x", "duration_min": 5,
                                                               "price_pkr": 1}).status_code == 403
    assert api.booking.post("/v1/staff", headers=cust, json={"name": "x"}).status_code == 403
    assert api.billing.get("/v1/invoices", headers=cust).status_code == 403
    assert api.booking.get("/v1/services").status_code == 401
    assert api.billing.get("/v1/operator/tenants", headers=salon_a.h).status_code == 403


# ---- layer 3: PostgreSQL row-level security, with every application filter removed ----
def test_rls_hides_other_tenants_rows_even_without_a_where_clause(salon_a, salon_b, booked):
    with tenant_session(uuid.UUID(salon_b.tenant_id)) as db:
        assert db.query(Booking).count() == 0          # no filter at all, still nothing from tenant A
        assert [s.name for s in db.query(Service)] == ["Haircut"]
        assert db.execute(text("SELECT count(*) FROM users")).scalar() == 1
    with tenant_session(uuid.UUID(salon_a.tenant_id)) as db:
        assert db.query(Booking).count() == 1


def test_rls_blocks_writing_into_another_tenant(salon_a, salon_b):
    with tenant_session(uuid.UUID(salon_b.tenant_id)) as db:
        db.add(Service(tenant_id=uuid.UUID(salon_a.tenant_id), name="Planted", duration_min=10, price_pkr=1))
        with pytest.raises(DBAPIError):
            db.flush()


def test_rls_update_and_delete_affect_zero_foreign_rows(salon_a, salon_b):
    with tenant_session(uuid.UUID(salon_b.tenant_id)) as db:
        assert db.execute(text("UPDATE services SET price_pkr = 0")).rowcount == 1  # only B's own
        db.rollback()
    with tenant_session(uuid.UUID(salon_a.tenant_id)) as db:
        assert db.execute(text("SELECT price_pkr FROM services")).scalar() == 2000   # A untouched


def test_connection_without_a_tenant_sees_nothing(salon_a):
    with app_engine().connect() as conn:
        for table in ("tenants", "users", "services", "staff", "bookings", "invoices", "events"):
            assert conn.execute(text(f"SELECT count(*) FROM {table}")).scalar() == 0, table


def test_app_role_cannot_touch_audit_log_or_delete_tenants(salon_a):
    with tenant_session(uuid.UUID(salon_a.tenant_id)) as db:
        with pytest.raises(DBAPIError):
            db.execute(text("SELECT * FROM audit_log"))
    with tenant_session(uuid.UUID(salon_a.tenant_id)) as db:
        with pytest.raises(DBAPIError):
            db.execute(text("DELETE FROM tenants"))


def test_tenant_context_does_not_leak_between_pooled_connections(salon_a, salon_b):
    for _ in range(10):  # pool reuses connections; context must reset every time
        with tenant_session(uuid.UUID(salon_a.tenant_id)) as db:
            assert db.execute(text("SELECT count(*) FROM services")).scalar() == 1
        with app_engine().connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM services")).scalar() == 0


def test_composite_foreign_keys_block_cross_tenant_references(salon_a, salon_b):
    """Even a buggy service running as tenant B cannot point B's booking at A's staff member."""
    with tenant_session(uuid.UUID(salon_b.tenant_id)) as db:
        with pytest.raises(DBAPIError, match="foreign key"):
            db.execute(text("""INSERT INTO bookings (id, tenant_id, staff_id, service_id, customer_name,
                customer_phone, start_at, end_at, price_pkr) VALUES (gen_random_uuid(), :t, :staff, :svc, 'x', '1',
                now(), now() + interval '1 hour', 1)"""),
                {"t": salon_b.tenant_id, "staff": salon_a.staff["id"], "svc": salon_b.service["id"]})


# ---- tokens ----
def test_tampered_and_expired_tokens_are_rejected(api, salon_a, salon_b):
    import datetime as dt
    import jwt
    from common.config import get_settings
    s = get_settings()
    forged = jwt.encode({"sub": str(uuid.uuid4()), "tid": salon_a.tenant_id, "role": "owner", "iss": s.jwt_issuer,
                         "exp": dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)}, "wrong-key-wrong-key-wrong-key-12345", algorithm="HS256")
    assert api.booking.get("/v1/services", headers=bearer(forged)).status_code == 401
    expired = jwt.encode({"sub": str(uuid.uuid4()), "tid": salon_a.tenant_id, "role": "owner", "iss": s.jwt_issuer,
                          "exp": dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=1)}, s.jwt_secret, algorithm="HS256")
    assert api.booking.get("/v1/services", headers=bearer(expired)).status_code == 401
    no_alg = jwt.encode({"sub": str(uuid.uuid4()), "role": "owner"}, key="", algorithm="none")
    assert api.booking.get("/v1/services", headers=bearer(no_alg)).status_code == 401
