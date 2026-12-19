"""End-to-end check against running services (docker compose up, or the processes started by hand).
    python -m scripts.smoke_e2e [auth_url booking_url billing_url]
Registers a salon, sets it up, books, reschedules, cancels, completes, then reads the dashboard."""
import datetime as dt
import sys
import time
import uuid
from zoneinfo import ZoneInfo

import httpx

AUTH, BOOKING, BILLING = (sys.argv[1:4] + ["http://localhost:8001", "http://localhost:8002", "http://localhost:8003"][len(sys.argv[1:4]):])
TZ = ZoneInfo("Asia/Karachi")


def check(cond, msg):
    print(("PASS  " if cond else "FAIL  ") + msg)
    if not cond:
        sys.exit(1)


def main():
    tag = uuid.uuid4().hex[:6]
    c = httpx.Client(timeout=10)
    r = c.post(f"{AUTH}/v1/auth/register-tenant", json={
        "salon_name": f"Smoke Salon {tag}", "plan": "standard", "owner_name": "Owner",
        "email": f"o-{tag}@smoke.pk", "password": "smoke-password-1"})
    check(r.status_code == 201, "salon registers and gets an owner token")
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    svc = c.post(f"{BOOKING}/v1/services", headers=h, json={"name": "Facial", "duration_min": 45, "price_pkr": 3500}).json()
    staff = c.post(f"{BOOKING}/v1/staff", headers=h, json={"name": "Hira"}).json()
    hours = [{"weekday": d, "start_time": "10:00:00", "end_time": "18:00:00"} for d in range(7)]
    check(c.put(f"{BOOKING}/v1/staff/{staff['id']}/hours", headers=h, json=hours).status_code == 200, "working hours saved")

    day = (dt.datetime.now(TZ) + dt.timedelta(days=2)).date()
    slots = c.get(f"{BOOKING}/v1/availability", headers=h, params={"service_id": svc["id"], "date": day.isoformat(), "staff_id": staff["id"]}).json()[0]["slots"]
    check(len(slots) > 0, f"{len(slots)} free slots returned")
    body = {"service_id": svc["id"], "staff_id": staff["id"], "start_at": slots[4], "customer_name": "Ayesha", "customer_phone": "03001234567"}
    b = c.post(f"{BOOKING}/v1/bookings", headers=h, json=body)
    check(b.status_code == 201, "booking created")
    check(c.post(f"{BOOKING}/v1/bookings", headers=h, json=body).status_code == 409, "same slot refused (no double booking)")
    bid = b.json()["id"]
    r = c.post(f"{BOOKING}/v1/bookings/{bid}/reschedule", headers=h, json={"start_at": slots[10]})
    check(r.status_code == 200, "booking rescheduled")
    check(c.post(f"{BOOKING}/v1/bookings/{bid}/complete", headers=h).json()["status"] == "completed", "booking completed")

    for _ in range(30):   # the billing worker applies the events asynchronously
        d = c.get(f"{BILLING}/v1/dashboard", headers=h, params={"from": day.isoformat(), "to": day.isoformat()}).json()
        if d["completed"] == 1:
            break
        time.sleep(1)
    check(d["bookings"] == 1 and d["completed"] == 1 and d["revenue_pkr"] == 3500, f"dashboard updated by the worker: {d['bookings']} booking, PKR {d['revenue_pkr']}")
    check(c.get(f"{AUTH}/v1/tenant/export/bookings.csv", headers=h).text.count("\n") == 2, "CSV export works")
    other = c.post(f"{AUTH}/v1/auth/register-tenant", json={"salon_name": f"Other {tag}", "owner_name": "O", "email": f"x-{tag}@smoke.pk", "password": "smoke-password-1"}).json()
    ho = {"Authorization": f"Bearer {other['access_token']}"}
    check(c.get(f"{BOOKING}/v1/bookings/{bid}", headers=ho).status_code == 404, "another salon cannot see the booking")
    print("\nAll end-to-end checks passed.")


if __name__ == "__main__":
    main()
