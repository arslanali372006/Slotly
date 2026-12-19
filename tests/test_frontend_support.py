"""Endpoints and headers the browser front-end depends on."""
import pytest
from sqlalchemy import update

from common.db import system_session
from common.models import Service, Tenant

from .conftest import bearer

ORIGIN = "http://localhost:5173"


@pytest.mark.parametrize("service", ["auth", "booking", "billing"])
def test_cors_preflight_allows_the_front_end_origin_only(api, service):
    client = getattr(api, service)
    pre = client.options("/v1/auth/login", headers={
        "Origin": ORIGIN, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type"})
    assert pre.status_code == 200
    assert pre.headers["access-control-allow-origin"] == ORIGIN
    assert "authorization" in pre.headers["access-control-allow-headers"].lower()
    evil = client.options("/v1/auth/login", headers={
        "Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in evil.headers


def test_cors_headers_on_real_responses_and_downloads_are_readable(api, salon_a):
    r = api.auth.get("/v1/tenant/export/services.csv", headers={**salon_a.h, "Origin": ORIGIN})
    assert r.headers["access-control-allow-origin"] == ORIGIN
    assert "content-disposition" in r.headers["access-control-expose-headers"].lower()
    r = api.booking.get("/v1/services", headers={**salon_a.h, "Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in r.headers


def test_public_salon_page_needs_no_login_and_exposes_only_what_customers_may_see(api, salon_a, salon_b):
    r = api.auth.get("/v1/public/salons/glow-studio")
    assert r.status_code == 200
    d = r.json()
    assert d["name"] == "Glow Studio" and d["slug"] == "glow-studio"
    assert [s["name"] for s in d["services"]] == ["Haircut"] and d["services"][0]["price_pkr"] == 2000
    assert [m["name"] for m in d["staff"]] == ["Sana"]
    text = r.text
    assert salon_a.tenant_id not in text and "owner@" not in text and "password" not in text
    assert salon_b.service["id"] not in text                                   # nothing from another salon
    assert api.auth.get("/v1/public/salons/no-such-salon").status_code == 404


def test_public_salon_page_hides_inactive_services_and_suspended_salons(api, salon_a):
    api.booking.patch(f"/v1/services/{salon_a.service['id']}", headers=salon_a.h, json={"active": False})
    assert api.auth.get("/v1/public/salons/glow-studio").json()["services"] == []
    with system_session() as db:
        db.execute(update(Tenant).values(status="suspended"))
        db.commit()
    assert api.auth.get("/v1/public/salons/glow-studio").status_code == 404


def test_tenant_info_for_owner_and_customer(api, salon_a, salon_b):
    owner = api.auth.get("/v1/tenant", headers=salon_a.h).json()
    assert owner["slug"] == "glow-studio" and owner["plan"] == "standard" and owner["status"] == "active"
    assert owner["trial_until"] and owner["name"] == "Glow Studio"
    cust = api.auth.get("/v1/tenant", headers=salon_a.customer()).json()
    assert cust["slug"] == "glow-studio"
    assert api.auth.get("/v1/tenant", headers=salon_b.h).json()["slug"] == "bella-parlour"
    assert api.auth.get("/v1/tenant").status_code == 401


def test_staff_hours_can_be_read_back_and_are_private(api, salon_a, salon_b):
    r = api.booking.get(f"/v1/staff/{salon_a.staff['id']}/hours", headers=salon_a.h)
    assert r.status_code == 200
    rows = r.json()
    assert [x["weekday"] for x in rows] == [0, 1, 2, 3, 4, 5]
    assert rows[0] == {"weekday": 0, "start_time": "10:00:00", "end_time": "18:00:00"}
    assert api.booking.get(f"/v1/staff/{salon_a.staff['id']}/hours", headers=salon_b.h).status_code == 404
    assert api.booking.get(f"/v1/staff/{salon_a.staff['id']}/hours", headers=salon_a.customer()).status_code == 403
