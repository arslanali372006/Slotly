"""Booking rules (FR3 to FR5): availability, no double booking, reschedule, cancel, cache."""
import datetime as dt
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import select

from common.cache import get_cache
from common.db import tenant_session
from common.models import Event, EventDelivery

from .conftest import next_weekday_at


def slots(api, salon, day, headers=None):
    r = api.booking.get(f"/v1/availability?service_id={salon.service['id']}&staff_id={salon.staff['id']}"
                        f"&date={day.isoformat()}", headers=headers or salon.h)
    assert r.status_code == 200, r.text
    return [dt.datetime.fromisoformat(s) for s in r.json()[0]["slots"]]


def test_availability_follows_working_hours_and_service_length(api, salon_a):
    day = next_weekday_at(10).date()
    s = slots(api, salon_a, day)
    # 10:00-18:00, 60 minute service, 15 minute step: first 10:00, last 17:00
    assert s[0].hour == 10 and s[0].minute == 0
    assert s[-1].hour == 17 and s[-1].minute == 0
    assert len(s) == 29


def test_sunday_is_closed(api, salon_a):
    sunday = next_weekday_at(10).date()
    while sunday.weekday() != 6:
        sunday += dt.timedelta(days=1)
    assert slots(api, salon_a, sunday) == []


def test_booking_removes_overlapping_slots_and_cancel_restores_them(api, salon_a):
    start = next_weekday_at(12)
    before = slots(api, salon_a, start.date())
    r = salon_a.book(start)
    assert r.status_code == 201, r.text
    after = slots(api, salon_a, start.date())   # served after the booking: cache must have been invalidated
    gone = {s for s in before} - {s for s in after}
    assert {g.strftime("%H:%M") for g in gone} == {"11:15", "11:30", "11:45", "12:00", "12:15", "12:30", "12:45"}
    api.booking.post(f"/v1/bookings/{r.json()['id']}/cancel", headers=salon_a.h)
    assert slots(api, salon_a, start.date()) == before


def test_double_booking_is_rejected_but_adjacent_is_allowed(api, salon_a):
    start = next_weekday_at(12)
    assert salon_a.book(start).status_code == 201
    assert salon_a.book(start).status_code == 409
    assert salon_a.book(start + dt.timedelta(minutes=30)).status_code == 409
    assert salon_a.book(start - dt.timedelta(minutes=30)).status_code == 409
    assert salon_a.book(start + dt.timedelta(hours=1)).status_code == 201   # starts exactly when the first ends
    assert salon_a.book(start - dt.timedelta(hours=1)).status_code == 201   # ends exactly when the first starts


def test_two_staff_can_take_the_same_time(api, salon_a):
    other = api.booking.post("/v1/staff", headers=salon_a.h, json={"name": "Hira"}).json()
    hours = [{"weekday": d, "start_time": "10:00:00", "end_time": "18:00:00"} for d in range(6)]
    api.booking.put(f"/v1/staff/{other['id']}/hours", headers=salon_a.h, json=hours)
    start = next_weekday_at(12)
    assert salon_a.book(start).status_code == 201
    assert salon_a.book(start, staff_id=other["id"]).status_code == 201


def test_simultaneous_requests_for_one_slot_produce_exactly_one_booking(api, salon_a):
    """Race: 12 requests at once. The pre-check can pass for all of them; the database constraint decides."""
    from services.booking.main import app
    start = next_weekday_at(15)
    clients = [TestClient(app) for _ in range(12)]

    def attempt(c):
        return salon_a.book(start).status_code if False else c.post("/v1/bookings", headers=salon_a.h, json={
            "service_id": salon_a.service["id"], "staff_id": salon_a.staff["id"], "start_at": start.isoformat(),
            "customer_name": "R", "customer_phone": "0300"}).status_code

    with ThreadPoolExecutor(12) as pool:
        codes = list(pool.map(attempt, clients))
    assert sorted(codes).count(201) == 1, codes
    assert all(c in (201, 409) for c in codes), codes
    with tenant_session(salon_a.tenant_id) as db:
        assert db.execute(select(Event).where(Event.type == "booking.created")).all().__len__() == 1  # losers left no event


def test_outside_working_hours_and_past_are_rejected(api, salon_a):
    assert salon_a.book(next_weekday_at(9)).status_code == 422          # before opening
    assert salon_a.book(next_weekday_at(17, 30)).status_code == 422     # would end after closing
    past = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=1)
    assert salon_a.book(past).status_code == 422


def test_naive_datetimes_are_read_as_salon_local_time(api, salon_a):
    local = next_weekday_at(11).replace(tzinfo=None)
    r = salon_a.book(local)
    assert r.status_code == 201
    assert dt.datetime.fromisoformat(r.json()["start_at"]).astimezone(next_weekday_at(11).tzinfo).hour == 11


def test_staff_walk_in_needs_customer_details_customer_uses_profile(api, salon_a):
    start = next_weekday_at(13)
    r = api.booking.post("/v1/bookings", headers=salon_a.h, json={
        "service_id": salon_a.service["id"], "staff_id": salon_a.staff["id"], "start_at": start.isoformat()})
    assert r.status_code == 422
    c = salon_a.customer()
    r = api.booking.post("/v1/bookings", headers=c, json={
        "service_id": salon_a.service["id"], "staff_id": salon_a.staff["id"], "start_at": start.isoformat()})
    assert r.status_code == 201 and r.json()["customer_name"] == "Customer"


def test_reschedule_moves_booking_and_frees_old_slot(api, salon_a):
    start = next_weekday_at(12)
    b = salon_a.book(start).json()
    new = start + dt.timedelta(hours=3)
    r = api.booking.post(f"/v1/bookings/{b['id']}/reschedule", headers=salon_a.h, json={"start_at": new.isoformat()})
    assert r.status_code == 200, r.text
    assert dt.datetime.fromisoformat(r.json()["start_at"]) == new
    assert salon_a.book(start).status_code == 201                     # old slot is free again
    # moving onto an occupied time fails and leaves the booking where it was
    r = api.booking.post(f"/v1/bookings/{b['id']}/reschedule", headers=salon_a.h, json={"start_at": start.isoformat()})
    assert r.status_code == 409
    assert dt.datetime.fromisoformat(api.booking.get(f"/v1/bookings/{b['id']}", headers=salon_a.h).json()["start_at"]) == new


def test_reschedule_onto_itself_overlap_is_allowed(api, salon_a):
    start = next_weekday_at(12)
    b = salon_a.book(start).json()
    r = api.booking.post(f"/v1/bookings/{b['id']}/reschedule", headers=salon_a.h,
                         json={"start_at": (start + dt.timedelta(minutes=30)).isoformat()})
    assert r.status_code == 200, r.text


def test_status_transitions(api, salon_a):
    b = salon_a.book(next_weekday_at(12)).json()
    h = salon_a.h
    assert api.booking.post(f"/v1/bookings/{b['id']}/check-in", headers=h).json()["status"] == "checked_in"
    assert api.booking.post(f"/v1/bookings/{b['id']}/cancel", headers=h).status_code == 409   # too late to cancel
    assert api.booking.post(f"/v1/bookings/{b['id']}/no-show", headers=h).status_code == 409
    assert api.booking.post(f"/v1/bookings/{b['id']}/complete", headers=h).json()["status"] == "completed"
    assert api.booking.post(f"/v1/bookings/{b['id']}/complete", headers=h).status_code == 409
    b2 = salon_a.book(next_weekday_at(14)).json()
    assert api.booking.post(f"/v1/bookings/{b2['id']}/no-show", headers=h).json()["status"] == "no_show"
    assert salon_a.book(next_weekday_at(14)).status_code == 201     # a no-show frees the slot again


def test_every_change_writes_its_event_in_the_same_transaction(api, salon_a):
    start = next_weekday_at(12)
    b = salon_a.book(start).json()
    api.booking.post(f"/v1/bookings/{b['id']}/reschedule", headers=salon_a.h,
                     json={"start_at": (start + dt.timedelta(hours=2)).isoformat()})
    api.booking.post(f"/v1/bookings/{b['id']}/cancel", headers=salon_a.h)
    with tenant_session(salon_a.tenant_id) as db:
        types = sorted(e.type for e in db.scalars(select(Event)))
        assert types == ["booking.cancelled", "booking.created", "booking.rescheduled"]
        consumers = sorted((d.consumer for d in db.scalars(select(EventDelivery))))
        assert consumers == ["billing"] * 3 + ["notification"] * 3
    with tenant_session(salon_a.tenant_id) as db:
        assert db.scalars(select(Event).where(Event.type == "booking.rescheduled")).one().payload["old_start_at"]


class DeadCache:
    """A Redis that is down: every call raises."""
    def get_json(self, k): raise ConnectionError
    set_json = delete_prefix = get_json


def test_service_still_works_when_redis_is_down(api, salon_a, monkeypatch):
    import common.cache as cache_mod
    from common.cache import RedisCache
    broken = RedisCache.__new__(RedisCache)

    class R:
        def __getattr__(self, name):
            def boom(*a, **k): raise ConnectionError("redis is down")
            return boom
    broken._redis = R()
    monkeypatch.setattr("services.booking.main.get_cache", lambda: broken)
    start = next_weekday_at(12)
    assert len(slots(api, salon_a, start.date())) == 29
    assert salon_a.book(start).status_code == 201
    assert len(slots(api, salon_a, start.date())) == 29 - 7


def test_cache_serves_repeat_lookups_and_is_cleared_when_hours_change(api, salon_a):
    day = next_weekday_at(10).date()
    assert len(slots(api, salon_a, day)) == 29
    cache = get_cache()
    key = f"slots:{salon_a.tenant_id}:{salon_a.staff['id']}:{day.isoformat()}:60"
    assert cache.get_json(key) is not None
    hours = [{"weekday": d, "start_time": "10:00:00", "end_time": "12:00:00"} for d in range(6)]
    api.booking.put(f"/v1/staff/{salon_a.staff['id']}/hours", headers=salon_a.h, json=hours)
    assert cache.get_json(key) is None
    assert len(slots(api, salon_a, day)) == 5
