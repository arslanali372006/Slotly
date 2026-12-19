# Front-end API contract

Exact behaviour of the backend as built and tested (70 automated tests). Machine-readable specs for the three services
are in `docs/openapi/` (`auth.json`, `booking.json`, `billing.json`); the live equivalents are at
`/openapi.json` and `/docs` on each service. If this file and the live API ever disagree, the live API wins: record the
difference in `docs/FRONTEND_GAPS.md`.

## 1. Services and base URLs (local Docker)

| Service | URL | Owns |
|---|---|---|
| Auth and Tenant | `http://localhost:8001` | sign-up, login, users, public salon page, tenant info, export, deletion |
| Booking | `http://localhost:8002` | services, staff, hours, branches, availability, bookings |
| Billing and Analytics | `http://localhost:8003` | dashboard, invoices, message usage, operator console |

Every service also has `GET /health` and `GET /health/ready`. Bodies are JSON. Auth is `Authorization: Bearer <token>`.
CORS allows `http://localhost:5173`, `:3000` and `http://127.0.0.1:5173`, and exposes `Content-Disposition` and
`Retry-After`.

## 2. Conventions

- **IDs** are UUID strings. **Money** is an integer number of PKR (no decimals). **Durations** are minutes.
- **Datetimes**: ISO 8601 with offset, for example `2026-12-21T11:00:00+05:00`. A datetime sent without an offset is read
  as salon-local time. Always send the exact string the availability endpoint gave you.
- **Dates**: `YYYY-MM-DD`. **Times of day**: `HH:MM:SS`. **Weekdays**: integer 0-6, **Monday = 0**.
- Salon timezone is currently `Asia/Karachi` for everyone.
- **Roles**: `owner`, `staff`, `customer`, `admin`. Salon roles and customers belong to exactly one salon (tenant);
  `admin` (platform operator) belongs to none.
- Errors: `{"detail": "message"}`; validation errors (422): `{"detail": [{"loc": ["body","email"], "msg": "...",
  "type": "..."}]}`.

## 3. Auth and Tenant service (`:8001`)

| Method and path | Who | Body / query | Success |
|---|---|---|---|
| `POST /v1/auth/register-tenant` | public (rate limited) | `salon_name` 2-80, `slug?` (`^[a-z0-9][a-z0-9-]{2,39}$`), `plan` `basic\|standard\|premium` (default basic), `owner_name` 1-80, `email`, `password` 8-128, `phone?` ≤32 | 201 `{access_token, token_type, role:"owner", tenant_id}`. Free first month starts. If `slug` is omitted one is generated from the name: call `GET /v1/tenant` to read it. 409 if the slug is taken. |
| `POST /v1/auth/login` | public (10/min per IP) | `email`, `password`, `tenant_slug?` | 200 same token shape. Salon staff/owners/customers **must** send `tenant_slug`; platform admins omit it. Wrong anything gives the same 401 "Wrong email or password". |
| `POST /v1/auth/register-customer` | public (rate limited) | `tenant_slug`, `name` 1-80, `email`, `phone` 7-32, `password` 8-128 | 201 token (role `customer`). 404 unknown salon, 409 email already used at this salon. Accounts are **per salon**. |
| `GET /v1/auth/me` | any | none | `{user_id, tenant_id, role, name, email}` |
| `GET /v1/public/salons/{slug}` | **public, no login** (120/min per IP) | none | `{name, slug, services:[{id,name,duration_min,price_pkr}], staff:[{id,name}]}` (active only). 404 if unknown or suspended. This feeds the customer's salon page before sign-in. |
| `GET /v1/tenant` | any salon user or customer | none | `{id, slug, name, plan, status:"active\|suspended", trial_until, created_at}` |
| `POST /v1/users` | owner | `name`, `email`, `password` 8-128, `phone?` | 201 `{id,email,role:"staff",name}`: gives a front-desk person a login. 409 duplicate email. There is no endpoint to list, edit or remove users. |
| `GET /v1/tenant/export` | owner | none | JSON file download (`Content-Disposition`): tenant, users (no password hashes), branches, services, staff, staff_hours, bookings, invoices, daily_stats |
| `GET /v1/tenant/export/{table}.csv` | owner | table ∈ `customers\|services\|staff\|bookings\|invoices` | CSV download. 404 for other names. |
| `DELETE /v1/tenant` | owner | `{"confirm_slug": "<the salon slug>"}` | 204; **all salon data is permanently deleted**. 422 if the slug does not match. Sign the user out afterwards. |
| `DELETE /v1/operator/tenants/{tenant_id}` | admin | none | 204 (404 if already gone) |

## 4. Booking service (`:8002`)

| Method and path | Who | Body / query | Success |
|---|---|---|---|
| `GET /v1/services` | any in salon | none | `[{id,name,duration_min,price_pkr,active}]`. Customers only receive active ones. |
| `POST /v1/services` | owner | `name` 1-80, `duration_min` 1-600, `price_pkr` ≥0 | 201 service |
| `PATCH /v1/services/{id}` | owner | any of `name`, `duration_min`, `price_pkr`, `active` | service. **Services cannot be deleted, only deactivated.** |
| `GET /v1/staff` | any in salon | none | `[{id,name,branch_id}]` (active only) |
| `POST /v1/staff` | owner | `name` 1-80, `branch_id?` | 201 `{id,name,branch_id,active}`. There is no edit or delete for staff. |
| `GET /v1/staff/{id}/hours` | owner, staff | none | `[{weekday,start_time,end_time}]` sorted |
| `PUT /v1/staff/{id}/hours` | owner | **array** of `{weekday 0-6, start_time, end_time}` (`end_time` after `start_time`) | `{staff_id, blocks}`. **Replaces** the whole weekly schedule (send everything; a day with no block is a day off; several blocks per day allowed, e.g. a lunch break). |
| `GET /v1/branches` | any in salon | none | `[{id,name,address}]` |
| `POST /v1/branches` | owner | `name`, `address?` | 201 branch |
| `GET /v1/availability` | any in salon | `service_id`, `date`, `staff_id?` | `[{staff_id, staff_name, slots:[ISO datetime,...]}]`. Without `staff_id`: one entry per active staff member. Slots are 15-minute steps; only starts where the full service duration fits; past times excluded. |
| `POST /v1/bookings` | owner, staff, customer | `service_id`, `staff_id`, `start_at`; for staff/owner also `customer_name`, `customer_phone` (required); customers: name/phone come from their profile and are ignored | 201 booking. 409 `That time is not available` / `That time was just taken...`; 422 outside hours or in the past. |
| `GET /v1/bookings` | any | `date?`, `staff_id?`, `status?`, `limit?` 1-500 (default 100) | `[booking]` ordered by start. **Customers only ever see their own.** |
| `GET /v1/bookings/{id}` | any | none | booking (404 if not visible) |
| `POST /v1/bookings/{id}/cancel` | owner, staff, customer(own) | none | booking. 409 unless status is `confirmed`. |
| `POST /v1/bookings/{id}/reschedule` | owner, staff, customer(own) | `start_at`, `staff_id?` | booking. 409 unless `confirmed` or if the new time is taken; 422 outside hours/past. |
| `POST /v1/bookings/{id}/check-in` | owner, staff | none | `confirmed` → `checked_in` |
| `POST /v1/bookings/{id}/complete` | owner, staff | none | `confirmed` or `checked_in` → `completed` |
| `POST /v1/bookings/{id}/no-show` | owner, staff | none | `confirmed` → `no_show` |

**Booking object**: `{id, service_id, staff_id, start_at, end_at, status, price_pkr, customer_name, customer_phone}`.
`status` ∈ `confirmed`, `checked_in`, `completed`, `cancelled`, `no_show`. The booking holds `price_pkr` as it was when
booked. A `no_show`, `cancelled` booking frees the slot. Messages (WhatsApp/SMS confirmation, 24 h reminder) are sent by
the backend automatically; the front-end triggers nothing.

## 5. Billing and Analytics service (`:8003`)

| Method and path | Who | Body / query | Success |
|---|---|---|---|
| `GET /v1/dashboard` | owner, staff | `from`, `to` (dates, inclusive, `to` ≥ `from`, max 366 days) | `{from,to,bookings,cancelled,completed,no_shows,revenue_pkr,booked_minutes,no_show_rate,utilisation,per_day:[{day,bookings,cancelled,completed,no_shows,revenue_pkr}]}`. `no_show_rate` and `utilisation` are fractions 0-1. `bookings` counts every booking made for that day, **cancelled ones included** (they are also counted in `cancelled`); `booked_minutes` excludes cancelled ones. `no_show_rate` = no_shows ÷ (completed + no_shows). `utilisation` = booked_minutes ÷ staff working minutes in the range. Revenue counts **completed** bookings only. Figures update a few seconds after a change. 422 for a bad range. |
| `GET /v1/invoices` | owner | none | `[{id,period,plan,amount_pkr,status:"open\|paid",paid_at}]`, newest first |
| `GET /v1/usage/messages` | owner | `month?` (any date in the month) | `{month,plan,allowance,by_channel:{whatsapp?,sms?,email?},total,over_allowance,billable_sms}` |
| `GET /v1/operator/tenants` | admin | none | `[{id,slug,name,plan,status,in_trial,bookings_this_month,messages_this_month,allowance}]` |
| `GET /v1/operator/summary` | admin | none | `{active_tenants, monthly_recurring_revenue_pkr, queue:{pending,dead,done,oldest_pending_age_s}}` |
| `GET /v1/operator/dead-letters` | admin | none | `[{id,event_id,tenant_id,consumer,attempts,last_error}]` (messages that failed permanently) |
| `POST /v1/operator/invoices/run` | admin | `month` (date) as query | `{month, created}`: issues invoices for that month, safe to repeat |

Plans and prices (PKR per month): Basic 3,000, Standard 6,000, Premium 12,000. First month free. Message allowance per
month: Basic 300, Standard 600, Premium 1,500. SMS beyond the allowance is billed at cost. Payments are made through a
payment-gateway callback: **there is no "pay now" endpoint**, so invoices are display-only in the UI.

## 6. Status codes you must handle

| Code | Meaning | Front-end behaviour |
|---|---|---|
| 401 | missing/invalid/expired token, or wrong login | on login forms show the message; elsewhere sign out and redirect (see instructions section 5) |
| 403 | role not allowed | show a "not allowed" state; guards should prevent it |
| 404 | not found / belongs to another salon | not-found state |
| 409 | conflict (slot taken, wrong status transition, duplicate email/slug) | show the message; for slots refetch availability and ask the user to pick another time |
| 422 | validation | map `detail[].loc` to form fields; otherwise show `detail` |
| 429 | rate limited (login, sign-up, public page) | show "Too many attempts", disable the form for `Retry-After` seconds |
| 5xx / network | server or connectivity | error state with Retry; never lose form input |

## 7. Known limits to design around (do not try to "fix" them in the front-end)

1. No token refresh. Access tokens last 8 h locally, 15 min by default. Handle 401 gracefully.
2. No password reset, no "change password", no profile editing.
3. Availability requires sign-in, so a customer sees services and staff on the public page, then signs in or registers
   before choosing a time.
4. Customer accounts are per salon. The same person at two salons has two accounts.
5. Bookings contain ids, not names. Join with services and staff lists.
6. Staff cannot be edited, deactivated or deleted; services can only be (de)activated; there is no list of team logins.
7. No endpoint lists customers. Offer the CSV export (`customers`) instead.
8. No pay-now endpoint; no plan-change endpoint; no per-salon branding (logo, colours) storage.
9. Dashboard figures are eventually consistent (seconds).
10. Currency (PKR) and timezone (Asia/Karachi) are fixed for now; keep both in `config/app.ts`.
11. The platform operator account (`admin`) cannot be created through the API. For local use create one with
    `SYSTEM_DATABASE_URL=postgresql+psycopg://salon_system:salon_system@localhost:5432/salon python -m scripts.create_admin ops@example.com "Ops" "a-long-password-123"`
    (password at least 12 characters; run from the repo root with the backend venv active and the Docker stack up),
    then sign in at `/admin/login` (no salon address).

## 8. Handy local facts

- Start backend: `docker compose up --build`. Check: `python -m scripts.smoke_e2e`.
- Interactive docs: `http://localhost:8001/docs`, `:8002/docs`, `:8003/docs`.
- The booking page link for a salon is `<front-end origin>/s/<slug>`.

## 9. Request recipes

- **Customer books**: `GET /v1/public/salons/{slug}` → (sign in / register) → `GET /v1/availability?service_id=&date=`
  → pick a slot (and one of the staff entries that contains it) → `POST /v1/bookings {service_id, staff_id, start_at}`.
- **"Any stylist"**: call availability without `staff_id`; merge the per-staff slot lists into one list of times; when the
  customer picks a time, choose a staff member whose list contains it and send that `staff_id`.
- **Owner day view**: `GET /v1/bookings?date=YYYY-MM-DD` + `GET /v1/staff` + `GET /v1/services`.
- **Dashboard range presets**: today, last 7 days, this month, last month: compute `from`/`to` in the salon timezone.
