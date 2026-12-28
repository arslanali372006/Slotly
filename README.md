# Slotly: multi-tenant salon booking platform (SE-315, Track B)

Backend and web front-end for the design in *Assignment 2: Detailed Cloud Solution Design Report*.
Python, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16 (row-level security), Redis, JWT.

## What is here

| Plan component | Code | Notes |
|---|---|---|
| Auth and Tenant Service (FR1, FR2, FR9) | `services/auth` | sign-up, login, roles, staff logins, JSON and CSV export, tenant deletion |
| Booking Service (FR3 to FR5) | `services/booking` | services, staff, hours, cached availability, book / reschedule / cancel / check-in / complete / no-show |
| Notification Service (FR6) | `services/notification` | queue worker: confirmations, reschedules, cancellations, 24 h reminders, WhatsApp then SMS fallback, email receipts |
| Billing and Analytics (FR7, FR8, FR10) | `services/billing` | dashboard, plans and invoices, signed payment callback, message allowance, operator console; `worker.py` keeps dashboard figures current |
| Shared layer | `common/` | settings, DB sessions, JWT, Redis cache and rate limiter, event queue |
| Database | `migrations/versions/0001_initial.py` | schema, row-level security, no-overlap constraint |

### How the plan's key requirements are met

- **Tenant isolation, three layers.** The tenant id comes only from the verified JWT; every query filters on it; PostgreSQL row-level security rejects anything else. Composite foreign keys stop a row pointing at another tenant's row. Tenant services run as the `salon_app` role, which cannot see across tenants. Only login, webhooks, workers and the operator console use `salon_system`. `tests/test_isolation.py` covers each layer.
- **No double booking.** The API checks for overlap, and a PostgreSQL exclusion constraint (`no_double_booking`) is the final word, so 12 simultaneous requests for one slot produce exactly one booking.
- **Services never call each other.** Booking writes the event in the same transaction as the booking (transactional outbox). Notification and Billing consume it independently.
- **Failure handling.** Failed sends retry with exponential back-off and then park as `dead` (the dead-letter queue, visible to the operator). If Redis is down, availability reads PostgreSQL and rate limiting steps aside. A messaging outage never blocks a booking.
- **Money.** Plans PKR 3,000 / 6,000 / 12,000, free first month, one invoice per salon per month (re-running is harmless), payment callbacks verified by HMAC signature and amount, and safe to receive twice.

## Front-end

`frontend/` is a React + TypeScript PWA in English and Urdu (right-to-left): a public landing page, salon sign-up and
sign-in, the owner/front-desk workspace (dashboard, calendar with walk-ins, services, team and hours, billing,
settings with data export and deletion), the customer booking pages at `/s/<salon>`, and the operator console at `/admin`.
See `frontend/README.md`.

## Run it everything locally (backend + production front-end)

```bash
docker compose -f docker-compose.yml -f docker-compose.frontend.yml up --build
# app: http://localhost:3000   (the same-origin /api proxy, exactly as in production)
```

## Deploy it

`docs/DEPLOY.md`: one server, one domain, automatic HTTPS (`docker-compose.prod.yml`).

`docs/CODESPACES.md`: a free demo in a GitHub Codespace (`scripts/start_codespace.sh`).

## Run the backend only

```bash
docker compose up --build            # db, redis, migrations, 3 APIs, 2 workers
# auth :8001   booking :8002   billing :8003   (interactive docs at /docs on each)
python -m scripts.smoke_e2e          # full booking flow against the running stack
python -m scripts.loadtest           # requests/s and p95 for the demo
python -m scripts.create_admin ops@you.pk "Ops" "a-long-password"   # operator account
```

## For the front-end

- The front-end dev server is on :5173. CORS is on for `http://localhost:5173` and `:3000` (change with `CORS_ORIGINS`). Auth is a bearer token, no cookies.
- Local access tokens last 8 hours (`JWT_TTL_MINUTES=480` in `docker-compose.yml`); the default is 15 minutes and there is no refresh endpoint yet.
- `GET /v1/public/salons/{slug}` (no login) returns a salon's name, active services and staff for its booking page.
- `GET /v1/tenant` gives the signed-in user's salon; `GET /v1/staff/{id}/hours` reads working hours back.
- Machine-readable API specs for all three services are in `docs/openapi/`.

## Test it

```bash
pip install -r requirements-dev.txt
pytest -q          # 70 tests, real PostgreSQL
```

`pytest` starts a throw-away PostgreSQL automatically if the server binaries are installed.
Otherwise point it at any server: `TEST_ADMIN_URL=postgresql://postgres:postgres@localhost:5432/postgres pytest`.
CI (`.github/workflows/ci.yml`) does exactly that on every push.

## Where this differs from the plan, on purpose

- **Queue.** The plan names SQS. Here the queue is a PostgreSQL table with `FOR UPDATE SKIP LOCKED`, so it runs anywhere with nothing extra. Producers and consumers only use `common/events.py`; a small relay (outbox to SQS) can be added without changing them.
- **Messaging.** `NOTIFICATION_PROVIDER=log` prints messages. Real WhatsApp / SMS / email adapters go in `services/notification/providers.py` (one `send()` method each).
- **Payments.** One generic signed webhook. JazzCash, Easypaisa and card gateways each sign differently, so each needs a small adapter in front of `process_payment`.
- **Message allowance** (300 / 600 / 1,500 per plan) is an assumption in `common/config.py`.

## Not built yet

React front-end (PWA, English and Urdu), Terraform, and the CloudWatch metrics and alarms in plan section 4.5.

## Production notes

Set `APP_ENV=production` (refuses a short or default `JWT_SECRET`), run uvicorn with `--proxy-headers` behind the load balancer, and give each service only the database URLs it needs (the compose file shows booking running without the cross-tenant role).
