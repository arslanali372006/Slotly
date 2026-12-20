# Slotly front-end

React 18, TypeScript (strict), Vite, React Router, TanStack Query, Tailwind, react-hook-form, i18next (English and
Urdu, right-to-left), recharts (loaded only on the dashboard), a service worker for installability and offline shell.

## Production

```bash
docker build -t slotly-web .        # nginx serves the build and proxies /api/* to the three APIs
```

Addresses are set when the container starts (`AUTH_URL`, `BOOKING_URL`, `BILLING_URL`), not at build time.
Full deployment: `../docs/DEPLOY.md`.

## Setup

```sh
cp .env.example .env
npm ci
npm run dev
```

The Vite development server uses port `5173`. Configure the three service origins in `.env`:
`VITE_AUTH_URL`, `VITE_BOOKING_URL`, and `VITE_BILLING_URL`. Do not put credentials in this file.

## Checks and scripts

```sh
npm run typecheck
npm run lint
npm run test
npm run build
npm run gen:api
npm run e2e
npm run seed
```

`npm run e2e` runs the full journey (sign up, set up, customer books, owner completes, dashboard, accessibility scans)
against a running backend. Install the browser once with `npx playwright install chromium`; set `E2E_ADMIN_EMAIL` and
`E2E_ADMIN_PASSWORD` to include the operator-console test. `PW_CHROMIUM_PATH` points at an existing Chromium.
`npm run seed` creates a salon, five services, three stylists with weekly hours, a customer account, and sample
bookings through the configured auth and booking APIs. Copy `.env.example` to `.env` first, or export
`VITE_AUTH_URL` and `VITE_BOOKING_URL`. The command prints generated owner/customer credentials and the customer
booking link; keep the output private. It must be run manually, and it requires at least one available same-day slot
for each status example (completed, no-show, and cancelled). The backend excludes past slots, so the command must run
before the salon's final 30-minute slot.

`npm run preview` serves the production build on port `3000`.

## Structure

- `src/api/`: shared bearer-token fetch clients, query keys, and generated OpenAPI types.
- `src/config/`: product brand, currency, timezone, and slot interval.
- `src/features/`: authentication session, public salon pages, customer auth, booking, and route placeholder pages.
- `src/components/`: accessible UI kit, layouts, and feedback states.
- `src/i18n/`: English and Urdu translations, language persistence, and document direction.
- `src/lib/`: formatting and shared utilities.
- `src/styles/`: CSS-variable design tokens and global styles.
- `src/test/`: contract-shaped MSW handlers and test setup.
- `e2e/`: Playwright backend and browser smoke test.

## Phase 0 decisions

- API calls use a small typed fetch wrapper so the application can centrally normalize backend errors, attach only a
  bearer token, omit credentials, and handle unauthorized responses.
- Routes are lazy-loaded. Phase 1 implements the public salon, customer login/register, URL-backed booking wizard, and customer booking management.
- API types are regenerated with `npm run gen:api` from the checked-in OpenAPI files.
- The PWA manifest's theme color is read from the CSS accent token to avoid defining the brand color twice.
- Demo seeding uses only documented API endpoints, the salon timezone from `src/config/app.ts`, and availability
  timestamps returned by the backend.
- React Router 6 is retained as specified. `npm audit --omit=dev` reports an upstream high-severity advisory affecting
  React Router 6; the available fix requires React Router 7, so revisit the stack version before production release.

## Phase 1 decisions

- Availability requires a customer session, so guests may select a service and stylist before signing in, but must authenticate before viewing times.
- The booking wizard stores service, stylist, date, exact availability timestamp, and step in the URL so login, refresh, and session expiry can resume the selection.
- "Any available stylist" merges matching timestamps while preserving each eligible staff ID; one eligible staff member is selected only when the booking is submitted.
- Customer booking details join service and staff IDs against the salon's public lists, with neutral labels when an item is no longer available.
- Phase 1 tests cover public API-backed flows, auth resume, booking success and 409 recovery, cancellation/reschedule, merged availability, and RTL keyboard navigation.
