# Front-end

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
```

The Playwright smoke test checks the booking service health endpoint and the application entry route. Install its
browser once with `npx playwright install chromium`; it needs the backend running and `VITE_BOOKING_URL` configured.
`npm run seed` is reserved for Phase 8 and intentionally exits
without making requests until that phase implements real-API demo data creation.

`npm run preview` serves the production build on port `3000`.

## Structure

- `src/api/`: shared bearer-token fetch clients, query keys, and generated OpenAPI types.
- `src/config/`: product brand, currency, timezone, and slot interval.
- `src/features/`: authentication session and route placeholder pages.
- `src/components/`: accessible UI kit, layouts, and feedback states.
- `src/i18n/`: English and Urdu translations, language persistence, and document direction.
- `src/lib/`: formatting and shared utilities.
- `src/styles/`: CSS-variable design tokens and global styles.
- `src/test/`: contract-shaped MSW handlers and test setup.
- `e2e/`: Playwright backend and browser smoke test.

## Phase 0 decisions

- API calls use a small typed fetch wrapper so the application can centrally normalize backend errors, attach only a
  bearer token, omit credentials, and handle unauthorized responses.
- Routes are lazy-loaded and currently show localized placeholders; feature screens are implemented in later phases.
- API types are regenerated with `npm run gen:api` from the checked-in OpenAPI files.
- The PWA manifest's theme color is read from the CSS accent token to avoid defining the brand color twice.
- Demo seeding is deliberately deferred to Phase 8; the placeholder command reports that it has not run.
- React Router 6 is retained as specified. `npm audit --omit=dev` reports an upstream high-severity advisory affecting
  React Router 6; the available fix requires React Router 7, so revisit the stack version before production release.
