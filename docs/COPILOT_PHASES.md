# Copilot build plan: front-end, phase by phase

**How to use this file**

1. One-time setup (you, not Copilot): put the backend repo under git (`git init && git add -A && git commit -m
   "backend baseline"`), run `docker compose up --build`, and confirm `python -m scripts.smoke_e2e` passes.
2. Open Copilot Chat in **Agent mode** with the repo open. `.github/copilot-instructions.md` is loaded automatically;
   it holds the rules, stack, design system and quality bar.
3. Paste **one phase prompt at a time**, in order. Do not start a phase until the previous one passes its gates and you
   have looked at it in the browser. Commit after each phase.
4. If Copilot drifts (edits the backend, invents an endpoint, skips states or tests), paste the **Correction prompt** at
   the bottom.

Every phase prompt below starts with the same preamble, so each can be pasted on its own.

---

  ## Phase 0: Foundations

  ```
  Read .github/copilot-instructions.md, docs/FRONTEND_API.md and docs/openapi/*.json completely before doing anything.
  Run the backend gate (instructions section 1.3) and tell me the result.

  Phase 0: scaffold and foundations in frontend/. Do not touch the backend.

  1. Scaffold Vite + React 18 + TypeScript (strict) in frontend/. Add Tailwind, shadcn/ui (Radix), React Router 6,
    TanStack Query v5, react-hook-form + zod, i18next, date-fns + date-fns-tz, lucide-react, recharts, qrcode.react,
    vite-plugin-pwa, Zustand, Vitest + React Testing Library + MSW, Playwright, ESLint (typescript-eslint, react-hooks,
    jsx-a11y) and Prettier. Scripts: dev, build, preview, typecheck, lint, test, gen:api, e2e, seed.
  2. frontend/.env.example with the three VITE_* URLs. Dev server on port 5173.
  3. Design tokens from the instructions (section 7) in styles/tokens.css, mapped into Tailwind. Load Fraunces, Inter,
    and Noto Naskh Arabic / Noto Nastaliq Urdu. Build the base UI kit in components/ui: Button (primary, secondary,
    ghost, destructive, loading state), Input, Textarea, Select, Checkbox, Label, FormField (label + hint + error),
    Card, Badge (status variants with icon), Dialog, Sheet (mobile bottom sheet), Tabs, Tooltip, Toast, Skeleton,
    EmptyState, ErrorState, Spinner, Table. All keyboard accessible with visible focus.
  4. config/brand.ts (APP_NAME = "Slotly" placeholder, TAGLINE) and config/app.ts (CURRENCY "PKR",
    SALON_TZ "Asia/Karachi", SLOT_STEP 15).
  5. Generate types from docs/openapi/*.json into src/api/schema (npm run gen:api). Write api/client.ts exactly as
    described in instructions section 6 (bearer token, ApiError with status/message/fieldErrors, 401 handling hook,
    Retry-After on 429, network error normalisation). One client per base URL, typed.
  6. Auth session store (Zustand): token in memory + sessionStorage, role, tenant, user; login/logout; restore on load
    by calling /v1/auth/me (and /v1/tenant). 401 handling per instructions section 5 including ?next= return.
  7. i18n with en and ur, language switcher component, <html lang/dir> sync, persisted choice. lib/format.ts: money,
    dates/times in SALON_TZ, durations, relative day labels; all via Intl and the active locale. Unit-test them.
  8. Routing skeleton with role guards: public /, /s/:slug/*, /signup, /login (salon), /app/* (owner, staff),
    /admin/* (admin); NotFound and Forbidden pages; app-level ErrorBoundary; layouts: PublicLayout (customer),
    AppLayout (sidebar from 1024px, bottom nav on mobile), AdminLayout. Pages can be stubs at this stage.
  9. MSW handlers mirroring the contract (src/test/handlers.ts) and test setup. Tests: API client, session store, guards,
    format helpers, language switch sets dir=rtl.
  10. docs/FRONTEND_GAPS.md (empty template) and frontend/README.md (how to run, test, build, structure).
  11. .github/workflows/frontend.yml running install, typecheck, lint, test, build on pull requests touching frontend/.

  Finish by running both gates and report: what exists, what I should look at in the browser (npm run dev on :5173), and
  any gap you recorded.
  ```

## Phase 1: Customer experience (the demo centrepiece)

```
Read the instructions and docs/FRONTEND_API.md again. Run the backend gate first.

Phase 1: the customer booking experience, mobile-first, at /s/:slug.

Routes:
- /s/:slug  Salon page (public). Calls GET /v1/public/salons/{slug}. Shows the salon name, its services (name,
  duration, price) and staff, with a prominent "Book an appointment" button. Unknown slug -> friendly not-found page.
  Handle 429 politely. This page must be fast and look great on a 360 px phone: it is what a customer sees first.
- /s/:slug/register and /s/:slug/login. Customer register (name, email, phone, password with live rules 8-128) and
  login (sends tenant_slug = slug). Show the salon name on both. After success return to ?next or the booking page.
- /s/:slug/book  Booking wizard, state kept in the URL search params so login/refresh never loses progress:
  Step 1 service (pre-select with ?service=). Step 2 stylist: "Any available" (default) or a specific person. Step 3
  date + time: a horizontal 14-day date strip and a grid of slot buttons grouped Morning / Afternoon / Evening,
  fetched from GET /v1/availability (no staff_id when "Any"). For "Any", merge slots across staff into one list of
  unique times and remember which staff members offer each time; pick one when confirming. No slots -> helpful empty
  state suggesting the next date with availability. Step 4 confirm: summary card (service, stylist, date, time in
  salon time, duration, price) and a Confirm button. If the user is not signed in when reaching step 4, send them to
  login/register with ?next preserving the wizard state.
  On 201 show a success screen: booking details, "Add to calendar" (generate an .ics file client-side in lib/ics.ts),
  "View my bookings", and "Book another". On 409 refetch availability, keep the other choices, and show a clear
  "That time was just taken, please choose another" message. On 422 show the backend message.
- /s/:slug/bookings  My bookings (customer only): upcoming and past tabs, status badges, service and staff names
  joined from the services/staff lists. For confirmed upcoming bookings: Cancel (confirm dialog) and Reschedule (reuse
  the date/time picker; POST reschedule with the same service). Handle 409 states. Empty and error states.
- Header shows the salon name, language switcher and sign in / my bookings / sign out.

Quality: all four states on every data view, full keyboard operation of the slot grid (arrow keys move, Enter
selects, aria-pressed), aria-live announcements when slots load, Urdu + RTL verified, no horizontal scroll at 320 px.

Tests (Vitest + MSW): wizard happy path; 409 conflict recovery; "Any stylist" slot merging; session-expiry redirect
resumes the wizard; reschedule and cancel flows; RTL snapshot of the slot grid.

Run both gates. Report what to try in the browser: open /s/<slug> for a salon created with scripts or the API docs.
```

## Phase 2: Salon sign-up, login and app shell

```
Read the instructions and contract again. Run the backend gate.

Phase 2: salon-side entry and shell.

- /signup: multi-step salon registration. Step 1 salon name + optional address (slug) with a live preview of the
  booking link and local validation of the slug pattern. Step 2 plan picker (Basic 3,000, Standard 6,000, Premium
  12,000 per month, first month free, message allowance per plan from the contract) as three accessible radio cards.
  Step 3 owner name, email, phone, password. On success: store session, call GET /v1/tenant, go to /app with a
  welcome checklist (add a service, add a stylist, set hours, share your link). 409 slug taken -> field error.
- /login: salon login with email, password and salon address (slug). Also a link to the platform operator login.
  429 handling with countdown.
- AppLayout: left sidebar (>=1024 px) and bottom tab bar (mobile) with Dashboard, Calendar, Services, Team,
  Billing, Settings. Staff role sees only Dashboard, Calendar and the pages their role allows; hide owner-only
  items. Header: salon name, language switcher, user menu (sign out).
- "Share your booking link" card (also in the welcome checklist): shows <origin>/s/<slug>, copy button with
  toast, and a QR code (qrcode.react) with a "Download PNG" button.
- Trial banner when trial_until is in the future ("Free month ends on <date>").
- Onboarding checklist state is derived from real data (services count, staff count, hours set); no fake progress.

Tests: signup validation and 409, login 401/429, role-based nav, share-link copy, checklist derived from data.
Run both gates; tell me what to click through.
```

## Phase 3: Owner management (services, team, hours, branches)

```
Read the instructions and contract again. Run the backend gate.

Phase 3: management screens (owner only; staff get read-only where the API allows reads).

- /app/services: list (name, duration, price, active toggle), create/edit in a dialog (zod: name 1-80, duration
  1-600 min, price >= 0 PKR). Deactivate/activate via PATCH {active}. Explain in the UI that services are
  deactivated, not deleted. Inactive services are visually muted.
- /app/team: stylists list (name, branch). Add stylist (name, optional branch). For each stylist, a weekly hours
  editor: GET then PUT /v1/staff/{id}/hours. UI: seven rows Monday-Sunday, each with an on/off switch and one or more
  time ranges (add a break by adding a second range), 15-minute time pickers, validation that end > start and that
  ranges do not overlap, "Copy Monday to all weekdays", dirty-state warning before leaving, and a clear Save with a
  toast. Remember the PUT replaces the entire schedule. Show a warning on stylists with no hours ("cannot be booked").
  The backend offers no edit/delete for stylists: do not build those controls; add the gap to docs/FRONTEND_GAPS.md.
- Team logins (owner): "Add front-desk login" form (name, email, password, phone) -> POST /v1/users. Show a success
  message. The API has no list/remove for logins: state that in the UI help text and record the gap.
- /app/branches or a Branches section inside Team: list and create (name, address). Premium-plan hint is
  informational only (the backend does not enforce it); do not block anything.
- Consistent empty states with a primary action ("Add your first service").

Tests: services create/edit/toggle, hours editor maths (copy, overlap validation, payload shape for PUT), team login
form, role gating.
Run both gates; list what changed for me to verify.
```

## Phase 4: Daily operations (calendar, walk-ins, status changes)

```
Read the instructions and contract again. Run the backend gate.

Phase 4: the screen staff use all day.

- /app/calendar: day view for the chosen date (date picker, prev/next day, Today). Columns = stylists (horizontal
  scroll on mobile with sticky time axis), rows = 15-minute grid from the earliest opening to the latest closing across
  staff hours (derive from GET hours; fall back to 09:00-20:00 if none). Booking blocks sized by duration, coloured by
  status with icon + label. Also a simple list view toggle (better on phones). Data: GET /v1/bookings?date, /v1/staff,
  /v1/services; poll every 30 s and on window focus.
- Click/tap a booking opens a Sheet/Dialog with details (customer name, phone with tel: link, service, stylist, time,
  price, status) and actions allowed by status, wired to the real endpoints: Check in (confirmed), Complete
  (confirmed/checked_in), No-show (confirmed), Cancel (confirmed, with confirm dialog), Reschedule (confirmed; reuse
  the date/time picker incl. changing stylist). Disable/hide actions that the status does not allow. Handle 409s with
  the backend message and refresh.
- "New booking" (walk-in / phone): dialog with customer name, phone (required), service, stylist, date, time from
  availability. POST /v1/bookings with customer_name and customer_phone. Handle 409 and 422.
- After any mutation invalidate bookings and availability queries and refetch dashboard queries after about 2 s.
- Past-time handling: owners may record a booking up to 15 minutes in the past; do not hide the 422 if the backend
  refuses.

Quality: the calendar must remain usable at 360 px and by keyboard (focusable blocks, Enter opens, Escape closes).
Tests: status-transition button matrix, walk-in booking, 409 recovery, calendar layout maths (position/height from
times), polling refetch.
Run both gates; tell me how to test with the seed script once Phase 8 exists, or manually until then.
```

## Phase 5: Dashboard and billing

```
Read the instructions and contract again. Run the backend gate.

Phase 5: insight and money.

- /app/dashboard: range presets (Today, Last 7 days, This month, Last month, Custom up to 366 days) computed in
  SALON_TZ; GET /v1/dashboard. KPI cards: Bookings, Revenue (PKR), No-show rate (%), Utilisation (%), plus Completed
  and Cancelled. Charts (recharts, accessible: titles, descriptions, tooltips, data table fallback): bookings per day
  and revenue per day. Explain each KPI with a tooltip using the exact definitions in the contract (revenue =
  completed only; utilisation; no-show rate). Show a subtle "Figures update within a few seconds" note and a manual
  refresh. Staff role can view the dashboard.
- /app/billing (owner): current plan and trial status (GET /v1/tenant), invoices table (period, plan, amount, status
  badge open/paid, paid date), message usage for the selected month (GET /v1/usage/messages): allowance progress bar,
  channel breakdown, over-allowance and billable-SMS callouts. There is no pay-now or change-plan endpoint: show the
  invoice list read-only with a note "Payments are processed by our payment provider"; record both gaps.
- Empty states: new salons with no data get a friendly explanation, not zeros that look broken.

Tests: preset range maths in SALON_TZ (including month boundaries), KPI formatting, chart fallbacks, usage bar,
role gating (customer cannot reach it).
Run both gates; list what to verify.
```

## Phase 6: Settings and data

```
Read the instructions and contract again. Run the backend gate.

Phase 6: /app/settings (owner).

- Salon profile (read-only: name, address/slug, plan, status; the API has no edit endpoint, record the gap).
- Language preference (en / ur) and a note about the time zone and currency used.
- Data export: buttons for the full JSON export and CSV exports (customers, services, staff, bookings, invoices). Use
  fetch with the bearer token, create a Blob, download with the filename from Content-Disposition. Loading state,
  error state.
- Danger zone: "Delete my salon and all data". A Dialog that explains it is permanent, suggests exporting first, and
  requires typing the salon address exactly to enable the destructive button; calls DELETE /v1/tenant with
  {confirm_slug}. On 204 clear the session and show a goodbye page. On 422 show the mismatch message.

Tests: export download (Blob + filename), delete confirm gating, post-delete sign-out.
Run both gates.
```

## Phase 7: Platform operator console

```
Read the instructions and contract again. Run the backend gate.

Phase 7: /admin (role admin only).

- /admin/login: email + password, no salon address.
- /admin: summary cards (active salons, monthly recurring revenue PKR, queue pending / dead / done, age of oldest
  pending message with a warning above 120 s). Salons table (name, slug, plan, status, in trial, bookings this month,
  messages this month vs allowance with a progress bar), searchable and sortable client-side. Dead-letter table
  (consumer, attempts, last error, tenant) with an empty "all clear" state. "Run invoices for month" action (month
  picker -> POST /v1/operator/invoices/run, show how many were created, safe to repeat). Delete salon (DELETE
  /v1/operator/tenants/{id}) behind a type-the-slug confirmation.
- Auto-refresh the summary every 30 s. Clear visual separation from the salon app (different header label) but the
  same design tokens.

Tests: guard (non-admin redirected), table sorting/search, invoice-run result, delete confirmation.
Run both gates.
```

## Phase 8: Polish, PWA, demo data, E2E and release

```
Read the instructions and contract again. Run the backend gate.

Phase 8: take it to release quality.

1. Seed script `npm run seed` (frontend/scripts/seed.ts, Node + fetch against the real API; base URLs from env):
   creates a demo salon (random suffix on the slug), 5 services, 3 stylists with sensible weekly hours, a customer
   account, and about 25 bookings over the next 7 days plus a few completed/no-show/cancelled ones today via the API.
   Print the owner login, customer login and booking link. Never run automatically.
2. Playwright E2E (frontend/e2e/) against the Docker backend: owner signup -> service/stylist/hours -> share link ->
   customer registers and books -> owner sees it on the calendar and completes it -> dashboard shows the revenue ->
   settings export downloads -> language switch to Urdu renders dir=rtl. `npm run e2e` documented.
3. PWA: manifest (name from brand.ts, icons, theme colour = accent, display standalone), service worker via
   vite-plugin-pwa that caches the app shell only (never API responses), offline fallback page.
4. Accessibility pass: run axe (in tests or Playwright) on every route, fix all serious/critical issues; verify
   keyboard-only operation of the booking wizard and calendar; verify contrast of every token pair.
5. Responsive pass at 320, 360, 768, 1024, 1440 px for every route; fix overflow and cramped layouts.
6. Urdu pass: translate every key in ur.json (no English fallbacks left), check line-heights, mirrored icons, number
   and date formatting, and that forms and tables flow right-to-left.
7. Performance: route-level lazy loading, analyse the bundle, keep the customer entry route under 250 kB gzip,
   lazy-load charts and QR code, preconnect to the API origins.
8. Error handling audit: every query/mutation has loading/empty/error handling; offline banner; global toast for
   unexpected 5xx; ErrorBoundary tested.
9. Production container: frontend/Dockerfile (multi-stage, build then nginx serving on port 3000 with SPA fallback and
   sensible caching/security headers) and docker-compose.frontend.yml at repo root that adds a `frontend` service
   (build args for the three API URLs) and does not alter the backend compose file. Verify the app at
   http://localhost:3000 works against the backend (CORS allows :3000).
10. Finish docs: frontend/README.md (setup, scripts, env, structure, decisions), final docs/FRONTEND_GAPS.md,
    and a short "Demo script" (frontend/DEMO.md) walking through the 5-minute presentation flow.

Run both gates, the full test suite, e2e, and the production build. Give me a final checklist of what is complete, what
is partially done, and every open gap.
```

---

## Correction prompt (paste when Copilot drifts)

```
Stop. Re-read .github/copilot-instructions.md sections 1 and 10 and docs/FRONTEND_API.md. Then:
1. Run `git status` and `git diff --stat`; list every file you changed outside frontend/, docs/, .github/ and
   docker-compose.frontend.yml. Revert any such backend change with `git checkout -- <path>`.
2. List any endpoint, field or status you used that is not in docs/FRONTEND_API.md and replace it with a graceful
   degradation plus an entry in docs/FRONTEND_GAPS.md.
3. Run the backend gate and the front-end gate and show me the results.
Only then continue with the current phase.
```

## Final acceptance checklist (you tick this off before presenting)

- [ ] `python -m scripts.smoke_e2e` passes and `pytest -q` shows 70 passed, with `git diff` showing no backend changes.
- [ ] A new salon can sign up, add services, stylists and hours, and gets a working booking link and QR code.
- [ ] A customer on a phone can register and book in under a minute; a second customer cannot take the same slot.
- [ ] Owner calendar shows the booking; check-in, complete, no-show, cancel and reschedule all work.
- [ ] Dashboard reflects the completed booking's revenue within a few seconds.
- [ ] Salon A can never see Salon B's data (try opening B's booking id while signed in as A).
- [ ] Urdu mode is fully right-to-left with no English left over; works at 320 px; keyboard-only booking works.
- [ ] Operator console shows salons, queue and dead letters; export and delete salon work.
- [ ] `npm run typecheck && npm run lint && npm run test && npm run build` and `npm run e2e` pass.
