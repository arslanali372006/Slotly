# Known gaps and limits

What the product does not do yet, found while building and testing the front-end. None of these block a demo;
each is a clear next step.

## Backend limits the UI works around

- **No token refresh.** Staff sessions last `JWT_TTL_MINUTES` (480 in the supplied compose files). When a token expires
  the app signs the user out and returns them to sign-in with a message. A refresh endpoint is the fix.
- **No password reset or change.** Not in the API, so not in the UI.
- **No list, edit or remove for team logins or stylists.** The UI can add them; existing ones can't be listed or
  deactivated. Services can only be paused, not deleted.
- **No customer list.** Use Settings, Customers (CSV).
- **Suspended salons keep working until their token expires**; the UI shows a banner but cannot force sign-out.
- **No pay-now or plan-change endpoint.** Billing is display-only; payments arrive through the signed webhook.
- **Plan limits are not enforced** by the backend (the message allowance is metered and shown, not capped).
- **Availability needs a signed-in customer.** Customers see services and stylists first, then sign in or register
  to see times. Customer accounts are per salon.
- **Currency (PKR) and timezone (Asia/Karachi) are fixed** (`frontend/src/config/app.ts`). Making them per salon
  needs a tenant setting in the backend and a pass over `lib/format.ts` and `lib/time.ts`.
- **Several endpoints return untyped dictionaries**, so the generated OpenAPI response types are incomplete. The UI
  declares the shapes it relies on in `src/features/*/api.ts`. Adding `response_model`s to the backend would remove that.

## Deployment limits

- The database role passwords in `db/init.sql` are fixed. In `docker-compose.prod.yml` the database is not published
  outside Docker, but change them (`ALTER ROLE salon_app PASSWORD ...`, and the URLs in the compose file) before real use.
- `docker-compose.prod.yml` is a single-server setup: no replicas, no managed database, no backups. The AWS design in the
  plan (ECS, RDS, ElastiCache, SQS) is a separate step.
- Real WhatsApp, SMS, email and payment-gateway adapters are not connected (see the main README).
