"""Auth and Tenant Service (FR1, FR2, FR9): onboarding, login, roles, export, deletion."""
import json

from sqlalchemy import func, select, text

from common.db import system_session
from common.models import AuditLog, Tenant, User

from .conftest import bearer, make_admin, next_weekday_at

REG = {"salon_name": "Noor Beauty", "owner_name": "Noor", "email": "noor@noor.pk", "password": "long-enough-pw"}


def test_registration_gives_a_working_owner_account_in_one_call(api):
    r = api.auth.post("/v1/auth/register-tenant", json={**REG, "plan": "premium"})
    assert r.status_code == 201
    tok = r.json()
    assert tok["role"] == "owner" and tok["tenant_id"]
    me = api.auth.get("/v1/auth/me", headers=bearer(tok["access_token"])).json()
    assert me["email"] == "noor@noor.pk" and me["role"] == "owner"
    assert api.booking.post("/v1/services", headers=bearer(tok["access_token"]),
                            json={"name": "Facial", "duration_min": 45, "price_pkr": 3500}).status_code == 201
    with system_session() as db:
        t = db.scalars(select(Tenant)).one()
        assert t.slug == "noor-beauty" and t.plan == "premium" and t.trial_until is not None


def test_generated_slug_avoids_collisions_and_explicit_duplicate_is_refused(api):
    a = api.auth.post("/v1/auth/register-tenant", json=REG)
    b = api.auth.post("/v1/auth/register-tenant", json={**REG, "email": "other@noor.pk"})
    assert a.status_code == b.status_code == 201
    with system_session() as db:
        slugs = sorted(db.scalars(select(Tenant.slug)))
        assert slugs[0] == "noor-beauty" and slugs[1].startswith("noor-beauty-")
    assert api.auth.post("/v1/auth/register-tenant", json={**REG, "slug": "noor-beauty"}).status_code == 409


def test_input_validation(api):
    assert api.auth.post("/v1/auth/register-tenant", json={**REG, "password": "short"}).status_code == 422
    assert api.auth.post("/v1/auth/register-tenant", json={**REG, "email": "not-an-email"}).status_code == 422
    assert api.auth.post("/v1/auth/register-tenant", json={**REG, "plan": "gold"}).status_code == 422
    assert api.auth.post("/v1/auth/register-tenant", json={**REG, "slug": "Bad Slug!"}).status_code == 422


def test_login_passwords_are_hashed_and_wrong_credentials_are_refused_uniformly(api, salon_a):
    with system_session() as db:
        hashed = db.scalars(select(User.password_hash).where(User.role == "owner")).one()
    assert hashed.startswith("$argon2") and "correct-horse-1" not in hashed
    ok = api.auth.post("/v1/auth/login", json={"email": "owner@glow-studio.pk", "password": "correct-horse-1",
                                               "tenant_slug": "glow-studio"})
    assert ok.status_code == 200 and ok.json()["role"] == "owner"
    bad = [
        {"email": "owner@glow-studio.pk", "password": "wrong-password", "tenant_slug": "glow-studio"},
        {"email": "nobody@glow-studio.pk", "password": "correct-horse-1", "tenant_slug": "glow-studio"},
        {"email": "owner@glow-studio.pk", "password": "correct-horse-1", "tenant_slug": "no-such-salon"},
        {"email": "owner@glow-studio.pk", "password": "correct-horse-1"},   # owners must name their salon
    ]
    responses = [api.auth.post("/v1/auth/login", json=b) for b in bad]
    assert {r.status_code for r in responses} == {401}
    assert len({r.text for r in responses}) == 1          # identical message: no account enumeration


def test_same_email_can_exist_in_two_salons_but_logins_stay_separate(api, salon_a, salon_b):
    c1 = api.auth.post("/v1/auth/register-customer", json={"tenant_slug": "glow-studio", "name": "Zoya",
                       "email": "zoya@x.pk", "phone": "03001112222", "password": "customer-pass-1"})
    c2 = api.auth.post("/v1/auth/register-customer", json={"tenant_slug": "bella-parlour", "name": "Zoya",
                       "email": "zoya@x.pk", "phone": "03001112222", "password": "other-password-2"})
    assert c1.status_code == c2.status_code == 201
    assert c1.json()["tenant_id"] != c2.json()["tenant_id"]
    dup = api.auth.post("/v1/auth/register-customer", json={"tenant_slug": "glow-studio", "name": "Z",
                        "email": "ZOYA@x.pk", "phone": "03001112222", "password": "customer-pass-1"})
    assert dup.status_code == 409
    wrong_salon = api.auth.post("/v1/auth/login", json={"email": "zoya@x.pk", "password": "other-password-2",
                                                         "tenant_slug": "glow-studio"})
    assert wrong_salon.status_code == 401


def test_owner_can_create_staff_logins_with_limited_role(api, salon_a):
    r = api.auth.post("/v1/users", headers=salon_a.h, json={"name": "Front Desk", "email": "desk@glow.pk",
                                                          "password": "desk-password-1"})
    assert r.status_code == 201 and r.json()["role"] == "staff"
    login = api.auth.post("/v1/auth/login", json={"email": "desk@glow.pk", "password": "desk-password-1",
                                                  "tenant_slug": "glow-studio"}).json()
    staff = bearer(login["access_token"])
    assert api.booking.get("/v1/services", headers=staff).status_code == 200
    assert api.booking.post("/v1/services", headers=staff, json={"name": "x", "duration_min": 5,
                                                                "price_pkr": 1}).status_code == 403
    assert api.auth.post("/v1/users", headers=staff, json={"name": "x", "email": "y@y.pk",
                                                          "password": "password-123"}).status_code == 403
    assert api.auth.get("/v1/tenant/export", headers=staff).status_code == 403


def test_export_contains_the_salons_data_and_no_secrets_or_other_salons(api, salon_a, salon_b):
    salon_a.book(next_weekday_at(11))
    salon_b.book(next_weekday_at(11), customer_name="OtherSalonCustomer")
    r = api.auth.get("/v1/tenant/export", headers=salon_a.h)
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    data = json.loads(r.text)
    assert data["tenant"]["slug"] == "glow-studio"
    assert len(data["bookings"]) == 1 and data["bookings"][0]["customer_name"] == "Ayesha"
    assert [s["name"] for s in data["services"]] == ["Haircut"]
    assert len(data["staff"]) == 1 and len(data["staff_hours"]) == 6
    assert "password_hash" not in r.text and "argon2" not in r.text
    assert "OtherSalonCustomer" not in r.text and salon_b.tenant_id not in r.text


def test_owner_deletes_salon_and_every_trace_goes(api, salon_a, salon_b):
    salon_a.book(next_weekday_at(11))
    salon_a.customer()
    from services.billing.worker import tick
    tick()
    assert api.auth.request("DELETE", "/v1/tenant", headers=salon_a.h, json={"confirm_slug": "wrong"}).status_code == 422
    assert api.auth.request("DELETE", "/v1/tenant", headers=salon_a.h, json={"confirm_slug": "glow-studio"}).status_code == 204
    tables = ["users", "branches", "services", "staff", "staff_hours", "bookings", "events", "event_deliveries",
              "notification_log", "daily_stats", "invoices"]
    with system_session() as db:
        for t in tables:
            left = db.execute(text(f"SELECT count(*) FROM {t} WHERE tenant_id = :t"), {"t": salon_a.tenant_id}).scalar()
            assert left == 0, t
        assert db.scalars(select(func.count(Tenant.id))).one() == 1            # salon B untouched
        trail = db.scalars(select(AuditLog).where(AuditLog.action == "tenant.deleted")).one()
        assert str(trail.tenant_id) == salon_a.tenant_id and trail.detail["slug"] == "glow-studio"
    assert api.booking.get("/v1/services", headers=salon_b.h).json()[0]["name"] == "Haircut"
    # old token and login are dead
    assert api.auth.post("/v1/auth/login", json={"email": "owner@glow-studio.pk", "password": "correct-horse-1",
                                                 "tenant_slug": "glow-studio"}).status_code == 401


def test_operator_can_delete_a_tenant_and_only_the_operator(api, salon_a, salon_b):
    admin = make_admin(api)
    assert api.auth.delete(f"/v1/operator/tenants/{salon_a.tenant_id}", headers=salon_b.h).status_code == 403
    assert api.auth.delete(f"/v1/operator/tenants/{salon_a.tenant_id}", headers=admin).status_code == 204
    assert api.auth.delete(f"/v1/operator/tenants/{salon_a.tenant_id}", headers=admin).status_code == 404
    with system_session() as db:
        assert db.scalars(select(Tenant.slug)).all() == ["bella-parlour"]


def test_admin_has_no_tenant_and_cannot_use_salon_endpoints(api, salon_a):
    admin = make_admin(api)
    assert api.booking.get("/v1/services", headers=admin).status_code == 403
    me = api.auth.get("/v1/auth/me", headers=admin).json()
    assert me["role"] == "admin" and me["tenant_id"] is None


def test_csv_export_per_table_is_private_and_safe_for_spreadsheets(api, salon_a, salon_b):
    import csv, io
    salon_a.book(next_weekday_at(11), customer_name="=HYPERLINK(\"http://evil\")")
    salon_a.customer("c@x.pk")
    r = api.auth.get("/v1/tenant/export/bookings.csv", headers=salon_a.h)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    rows = list(csv.DictReader(io.StringIO(r.text)))
    assert len(rows) == 1 and rows[0]["customer_phone"] == "03001234567"
    assert rows[0]["customer_name"].startswith("'=")                      # formula injection neutralised
    cust = api.auth.get("/v1/tenant/export/customers.csv", headers=salon_a.h).text
    assert "c@x.pk" in cust and "password" not in cust and "argon2" not in cust
    for t in ("services", "staff", "invoices"):
        assert api.auth.get(f"/v1/tenant/export/{t}.csv", headers=salon_a.h).status_code == 200
    assert api.auth.get("/v1/tenant/export/users.csv", headers=salon_a.h).status_code == 404
    assert "Haircut" in api.auth.get("/v1/tenant/export/services.csv", headers=salon_b.h).text
    assert api.auth.get("/v1/tenant/export/bookings.csv", headers=salon_b.h).text.count("\n") == 1  # header only
    assert api.auth.get("/v1/tenant/export/bookings.csv", headers=salon_a.customer("d@x.pk")).status_code == 403


def test_login_is_rate_limited_per_client_and_fails_open_without_redis(api, salon_a, monkeypatch):
    body = {"email": "owner@glow-studio.pk", "password": "wrong-password", "tenant_slug": "glow-studio"}
    codes = [api.auth.post("/v1/auth/login", json=body).status_code for _ in range(12)]
    assert codes[:10] == [401] * 10 and codes[10:] == [429, 429]
    assert api.auth.post("/v1/auth/login", json=body).headers["retry-after"] == "60"
    # Redis down: the limiter steps aside instead of locking everyone out
    from common.cache import RedisCache, get_cache
    broken = RedisCache.__new__(RedisCache)

    class R:
        def pipeline(self): raise ConnectionError("redis is down")
    broken._redis = R()
    monkeypatch.setattr("common.ratelimit.get_cache", lambda: broken)
    assert api.auth.post("/v1/auth/login", json=body).status_code == 401
