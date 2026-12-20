# Deploy Slotly

One Linux server with Docker, one domain. Caddy gets the HTTPS certificate; nginx serves the app and forwards
`/api/*` to the three APIs, so the browser only ever talks to one address (no CORS to configure).

```
Internet -> Caddy :443 -> web (nginx) -+-> /            the React app
                                       +-> /api/auth    -> auth    :8000
                                       +-> /api/booking -> booking :8000
                                       +-> /api/billing -> billing :8000
                       db, redis, 2 workers: internal only
```

## 1. Prepare

- A server with Docker and the Compose plugin; ports 80 and 443 open.
- A domain with an A record pointing at the server (for example `slotly.example.com`).

## 2. Configure

```bash
cp .env.production.example .env.production
openssl rand -hex 32     # paste as JWT_SECRET
openssl rand -hex 24     # paste as PAYMENT_WEBHOOK_SECRET
openssl rand -hex 16     # paste as POSTGRES_PASSWORD
# set DOMAIN=slotly.example.com
```

`.env.production` is git-ignored. Do not commit it.

## 3. Start

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml ps        # everything "running"; migrate "exited (0)"
```

Open `https://<your domain>`. The first request may take a few seconds while the certificate is issued.

## 4. Create the operator account

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm \
  -e SYSTEM_DATABASE_URL=postgresql+psycopg://salon_system:salon_system@db:5432/salon \
  auth python -m scripts.create_admin ops@yourdomain.com "Ops" "a-long-password-123"
```

Sign in at `/admin/login` with no salon address.

## 5. Check it

```bash
curl -s https://<domain>/health                          # ok  (front-end)
curl -s https://<domain>/api/auth/health/ready           # {"service":"auth","status":"ready"}
curl -s https://<domain>/api/booking/health/ready
curl -s https://<domain>/api/billing/health/ready
```

Then create a salon in the browser, add a service, a stylist and hours, and book from `/s/<salon>` on a phone.

## Update, logs, back up

```bash
git pull && docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml logs -f auth web
docker compose -f docker-compose.prod.yml exec db pg_dump -U postgres salon > backup.sql
```

## Notes

- Staff sessions last 8 hours (`JWT_TTL_MINUTES`), because there is no refresh endpoint yet.
- Do not publish the `web`, `auth`, `booking` or `billing` ports directly. The APIs trust the forwarded client
  address (needed so rate limits apply per customer), which is only safe behind the proxy.
- Change the database role passwords before real customer data (see `docs/FRONTEND_GAPS.md`).
- The front-end image takes `AUTH_URL`, `BOOKING_URL` and `BILLING_URL` at start-up (defaults `/api/auth`, `/api/booking`,
  `/api/billing`), so the same image can also point at APIs on other domains. Then set `CORS_ORIGINS` on the APIs.
