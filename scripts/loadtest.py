"""Measure what one booking-service task can serve (the plan assumed 8 requests/s at p95 under 300 ms).
    python -m scripts.loadtest [booking_url] [auth_url] [--seconds 20] [--workers 16]
Registers a throw-away salon, then hammers GET /v1/availability (the cached, read-heavy path) and prints
requests/s and p50/p95/p99. Run it against ONE task with the cache on, then with REDIS_URL pointing nowhere,
to get the cache hit-ratio numbers the plan promises for the demo. Numbers from a laptop or a tiny sandbox are
indicative only: run it from a separate machine against the deployed service for the report."""
import argparse
import datetime as dt
import statistics
import threading
import time
import uuid
from zoneinfo import ZoneInfo

import httpx

p = argparse.ArgumentParser()
p.add_argument("booking", nargs="?", default="http://localhost:8002")
p.add_argument("auth", nargs="?", default="http://localhost:8001")
p.add_argument("--seconds", type=int, default=20)
p.add_argument("--workers", type=int, default=16)
a = p.parse_args()

tag = uuid.uuid4().hex[:6]
setup = httpx.Client(timeout=10)
tok = setup.post(f"{a.auth}/v1/auth/register-tenant", json={"salon_name": f"Load {tag}", "owner_name": "L", "email": f"l-{tag}@load.pk", "password": "load-password-1"}).json()["access_token"]
h = {"Authorization": f"Bearer {tok}"}
svc = setup.post(f"{a.booking}/v1/services", headers=h, json={"name": "Cut", "duration_min": 30, "price_pkr": 1000}).json()
staff_ids = []
for i in range(5):
    s = setup.post(f"{a.booking}/v1/staff", headers=h, json={"name": f"S{i}"}).json()
    setup.put(f"{a.booking}/v1/staff/{s['id']}/hours", headers=h, json=[{"weekday": d, "start_time": "09:00:00", "end_time": "20:00:00"} for d in range(7)])
    staff_ids.append(s["id"])
days = [(dt.datetime.now(ZoneInfo("Asia/Karachi")) + dt.timedelta(days=n)).date().isoformat() for n in range(1, 8)]

lat, errors, stop = [], [0], time.time() + a.seconds
lock = threading.Lock()


def worker(n):
    c, mine, i = httpx.Client(timeout=10), [], n
    while time.time() < stop:
        t = time.perf_counter()
        r = c.get(f"{a.booking}/v1/availability", headers=h, params={"service_id": svc["id"], "date": days[i % 7], "staff_id": staff_ids[i % 5]})
        mine.append((time.perf_counter() - t) * 1000)
        if r.status_code != 200:
            with lock:
                errors[0] += 1
        i += 1
    with lock:
        lat.extend(mine)


threads = [threading.Thread(target=worker, args=(n,)) for n in range(a.workers)]
t0 = time.time()
[t.start() for t in threads]
[t.join() for t in threads]
el = time.time() - t0
lat.sort()
q = lambda f: lat[min(len(lat) - 1, int(len(lat) * f))]
print(f"requests: {len(lat)}  errors: {errors[0]}  duration: {el:.1f}s  throughput: {len(lat)/el:.1f} req/s")
print(f"latency ms  p50 {q(.50):.1f}  p95 {q(.95):.1f}  p99 {q(.99):.1f}  mean {statistics.mean(lat):.1f}")
print(f"plan target: p95 <= 300 ms at up to 45 req/s (8 req/s per 0.5 vCPU task): {'MET' if q(.95) <= 300 else 'NOT MET'} at this load")
