# Front-end build instructions (GitHub Copilot)

You are building the web front-end for a multi-tenant salon booking platform. The backend is finished, tested and
running in Docker. Your job is to build a complete, polished, production-quality front-end for it **without changing
the backend in any way**. The product name is undecided: read it from `frontend/src/config/brand.ts` (one constant,
`APP_NAME`) and never hard-code a name anywhere else.

Read these before writing code: `docs/FRONTEND_API.md` (exact API contract), `docs/COPILOT_PHASES.md` (the build plan,
one phase at a time), and `docs/openapi/*.json` (machine-readable specs).

---

## 1. Hard rules (never break these)

1. **Do not modify the backend.** Forbidden paths: `common/`, `services/`, `migrations/`, `tests/`, `scripts/`, `db/`,
   `Dockerfile`, `docker-compose.yml`, `requirements*.txt`, `alembic.ini`, `docs/openapi/`, `docs/FRONTEND_API.md`.
   All front-end code lives in `frontend/`. You may add `docker-compose.frontend.yml` at the repo root and
   `.github/workflows/frontend.yml`. Nothing else outside `frontend/` and `docs/` may change.
2. **Never invent endpoints, fields, statuses or error messages.** The only truth is `docs/FRONTEND_API.md` and
   `docs/openapi/*.json`. If a screen needs something the backend does not offer, build the screen so it degrades
   gracefully (hide the control, or show it disabled with a tooltip explaining why) and append an entry to
   `docs/FRONTEND_GAPS.md` (what is missing, why it matters, suggested endpoint). Never fake data to hide a gap.
3. **Backend gate.** Before starting and after finishing every phase, confirm the backend still works:
   - `docker compose up --build -d` (from repo root), then `python -m scripts.smoke_e2e` must print "All end-to-end
     checks passed."
   - `TEST_ADMIN_URL=postgresql://postgres:postgres@localhost:5432/postgres pytest -q` must report `70 passed`.
   - `git status` must show no changes outside `frontend/`, `docs/`, `.github/`, `docker-compose.frontend.yml`.
   If any of these fail, stop and fix your own change; do not touch the backend to make it pass.
4. **Front-end gate.** After every phase: `cd frontend && npm run typecheck && npm run lint && npm run test &&
   npm run build` must all pass with zero errors and zero warnings you introduced.
5. No lorem ipsum, no hard-coded salon names/prices/people in shipped screens. Demo data comes only from the seed
   script (`npm run seed`), which uses the real API.
6. No secrets in the repo. All URLs come from `VITE_*` environment variables (section 3).
7. Do not add a dependency that is not on the approved list (section 2) unless there is no reasonable alternative; say
   why in the commit message.
8. Commit after each working step with a clear message. Never leave the app in a broken state between commits.

---

## 2. Stack (approved dependencies)

- Vite + React 18 + **TypeScript (strict, no `any`)**, React Router 6 (data router), pnpm or npm (be consistent).
- **TanStack Query v5** for all server state. No other global data store. Small UI state in React state or Zustand
  (only for the auth session).
- **Tailwind CSS** with CSS-variable design tokens + **Radix UI primitives** (via shadcn/ui components copied into
  `src/components/ui/`) for dialogs, popovers, selects, tabs, tooltips, toasts.
- **react-hook-form + zod** for every form; zod schemas mirror backend limits exactly (see the contract).
- **openapi-typescript** to generate types from `docs/openapi/*.json` into `src/api/schema/` (`npm run gen:api`), and
  **openapi-fetch** (or a thin fetch wrapper) for requests. Types must be generated, not hand-written.
- **i18next + react-i18next** with English (`en`) and Urdu (`ur`, right-to-left). **date-fns + date-fns-tz** for dates.
- **recharts** for charts, **lucide-react** icons, **qrcode.react** for QR codes, **vite-plugin-pwa** for installability.
- Tests: **Vitest + React Testing Library + MSW**; one **Playwright** smoke suite against the real Docker backend.
- ESLint (typescript-eslint, react-hooks, jsx-a11y) + Prettier.

## 3. Environment variables (`frontend/.env.example`)

```
VITE_AUTH_URL=http://localhost:8001
VITE_BOOKING_URL=http://localhost:8002
VITE_BILLING_URL=http://localhost:8003
```
The dev server runs on **port 5173**; the production container on **port 3000**. Those are the only origins the
backend allows (CORS). Do not use other ports. Use `fetch` with the `Authorization: Bearer` header only: no cookies,
no `credentials: "include"`.

## 4. Folder structure (`frontend/src/`)

```
api/            client.ts (base fetch, auth header, 401 handling, error normalisation), schema/ (generated),
                hooks/ (one file per area: useServices.ts, useBookings.ts, ...), keys.ts (query keys)
config/         brand.ts (APP_NAME, tagline), app.ts (CURRENCY="PKR", SALON_TZ="Asia/Karachi", SLOT_STEP=15)
features/       customer/ salon/ operator/ auth/ booking/ dashboard/ billing/ settings/ ...
components/     ui/ (shadcn primitives), layout/, feedback/ (EmptyState, ErrorState, Skeletons), data/ (Table, StatCard)
lib/            format.ts (money, dates, durations), time.ts (tz helpers), errors.ts, ics.ts, cn.ts
i18n/           index.ts, en.json, ur.json
styles/         tokens.css, globals.css
routes.tsx      route table with role guards
```
Keep currency and timezone in `config/app.ts` only. The backend currently works in PKR and Asia/Karachi; the product
will become international, so nothing else in the code may assume either.

## 5. Authentication and session

- Four roles: `owner`, `staff`, `customer`, `admin`. The login response gives `access_token`, `role`, `tenant_id`.
  After login, call `GET /v1/auth/me` and (for salon roles and customers) `GET /v1/tenant`.
- Keep the token in memory and mirror it in `sessionStorage` (never `localStorage`, never in the URL). On app load,
  restore from `sessionStorage`, then verify with `/v1/auth/me`.
- There is **no refresh endpoint**. Tokens expire (8 h in the local Docker setup, 15 min by default). On any `401`:
  clear the session, remember the current path, redirect to the correct login page with `?next=`, show a friendly
  "Your session expired, please sign in again" message, and after login return to `next`. Never lose a half-filled
  booking: the booking wizard keeps its state in the URL/search params so login can resume it.
- Route guards by role: customers must never reach `/app/*` or `/admin/*`; salon users never reach `/admin/*`;
  unauthorised access redirects, it does not flash content.
- Never display or log tokens or passwords.

## 6. Data fetching rules

- Every request goes through `api/client.ts`. It attaches the token, parses JSON, and throws a typed `ApiError`
  `{status, message, fieldErrors?}`. Backend errors are `{"detail": "text"}` (string) or, for validation (422),
  `{"detail": [{"loc": [...], "msg": "..."}]}`: map the latter onto form fields.
- Status handling is global and specified in `docs/FRONTEND_API.md` section 9 (401 sign-out, 403, 404, 409 slot taken,
  422, 429 rate limit with `Retry-After`, 5xx/network error with retry).
- TanStack Query: sensible `staleTime` (lists 30 s, availability 0 s), explicit invalidation after every mutation
  (a new booking invalidates availability, bookings and the dashboard), optimistic UI only where safe (not bookings).
- The dashboard is **eventually consistent**: workers update figures within a few seconds of a booking change.
  After a mutation, refetch the dashboard after about 2 s as well, and never show it as an error when numbers lag.
- Booking responses contain `service_id` and `staff_id` only. Join names from cached services/staff lists. If an id is
  unknown (for example a deactivated service) show a neutral fallback label, never crash.

## 7. Design system

Mood: warm, boutique, trustworthy ("soft luxe"). Mobile-first. Two surfaces: an airy customer booking experience, and a
calmer, denser owner dashboard, sharing one token set. Define tokens as CSS variables in `styles/tokens.css` and map
them in `tailwind.config`:

| Token | Value | Use |
|---|---|---|
| `--bg` | `#FAF7F5` | page background (warm off-white) |
| `--surface` | `#FFFFFF` | cards, sheets |
| `--ink` | `#2B2330` | text |
| `--ink-muted` | `#6E6475` | secondary text (check 4.5:1 contrast) |
| `--accent` | `#5B2A52` | primary buttons, selected slot, links |
| `--accent-ink` | `#FFFFFF` | text on accent |
| `--blush` | `#F3E4E4` | soft highlights, hover, chips |
| `--line` | `#E7DDD9` | borders |
| `--ok` / `--warn` / `--bad` | `#5E8C6A` / `#B7791F` / `#B4443C` | confirmed / pending / cancelled+no-show |

- `--accent` must be the **only** place the brand colour is defined, so per-salon branding can override it later.
- Type: headings in a serif (Fraunces, fallback Playfair Display/Georgia), UI in Inter. Urdu uses Noto Nastaliq Urdu
  (body line-height at least 2) or Noto Naskh Arabic. Load fonts with `font-display: swap`; self-host if possible.
- Shape: radius 12 px (cards) / 16 px (sheets) / 999 px (chips); soft shadows; generous whitespace; 8-pt spacing scale.
- Status colours always come with an icon or text label, never colour alone.
- Motion: subtle (150-200 ms), disabled when `prefers-reduced-motion`.
- No gradients, neon, stock illustrations or heavy decoration.

## 8. UX quality bar (every screen)

- Every data view has **four states**, all designed: loading (skeletons, not spinners), empty (helpful message + a
  primary action), error (what happened + Retry), and content.
- Forms: inline validation on blur, submit disabled while pending, server errors mapped to fields, focus moves to the
  first error, clear success feedback (toast), no double submits.
- Destructive actions (cancel booking, delete tenant) need a confirm dialog that states the consequence.
- **Mobile first**: design at 360 px wide; touch targets at least 44 px; bottom navigation for salon staff on phones,
  sidebar from 1024 px. No horizontal page scroll at any width from 320 px.
- **Accessibility (WCAG 2.2 AA)**: semantic landmarks, labelled controls, visible focus ring, keyboard operable
  everything (slot picker, dialogs, calendar), `aria-live` for toasts and async results, contrast 4.5:1, no
  information by colour alone. `jsx-a11y` lint must be clean.
- **Internationalisation**: all user-visible strings in `en.json`/`ur.json` (no literals in JSX). Setting the language
  sets `<html lang>` and `<html dir>` (`rtl` for Urdu). Use logical CSS properties (`ms-*`, `ps-*`, `start`/`end`),
  never `left`/`right`. Numbers, money and dates via `Intl` with the active locale. Persist language in `localStorage`.
- Times are shown in the salon timezone (`SALON_TZ`), never the browser's. Send `start_at` back exactly as the
  availability endpoint returned it (ISO 8601 with offset).
- Performance: route-level code splitting, no unnecessary re-renders, images lazy, bundle budget under 250 kB gzip for
  the initial customer route.

## 9. Testing

- Unit/component tests (Vitest + RTL + MSW) for: the API client (headers, error mapping, 401 handling), zod schemas,
  formatting helpers, the slot picker, the booking wizard happy path and 409 conflict, route guards, dashboard maths
  display, language switch + RTL. MSW handlers mirror the contract exactly and live in `src/test/handlers.ts`.
- E2E (Playwright, `frontend/e2e/`) against the real Docker backend: owner signs up, creates service + staff + hours,
  customer registers and books, owner sees the booking, completes it, dashboard shows revenue. Run with
  `npm run e2e` (documented).
- A feature is not done until its states, a11y, RTL and tests are done.

## 10. How to work

- Work **one phase at a time** from `docs/COPILOT_PHASES.md`. At the start of a phase: re-read the relevant contract
  sections, run both gates, state your plan briefly. At the end: run both gates, update `frontend/README.md`
  (run/test/build commands, structure, decisions), list open gaps in `docs/FRONTEND_GAPS.md`, and summarise what is
  done and what is not.
- Prefer small, composable components and typed hooks. No dead code, no TODO comments without a gap entry.
- When something is ambiguous, choose the simplest behaviour consistent with this file and note the decision in
  `frontend/README.md`; do not ask for permission on small details.
