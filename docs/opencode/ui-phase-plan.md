# UI Build Plan — Property Management Angular Client

Source spec: `/home/bkane/Documents/ui-session-instructions.md` (verified against the live
backend on 2026-12-22). Deliver per phase: `ng build` green + short report.

## Verified current state (2026-12-22)

| Fact | Detail |
|---|---|
| Backend | Running :8081, context path `/propmax`, local profile, jar built 08:42 today |
| Live endpoint count | **48 operations** (OpenAPI). Spec doc says 46 — its table omits the 4 owner endpoints (`POST/GET/PATCH /api/owners`, `GET /api/owners/{id}`), which **do exist** live. Swagger `/propmax/v3/api-docs` is the source of truth. |
| DB | Reset: 3 users (admin/manager/viewer) + 5 properties, **zero** units/leases/applications/charges/vendors/work-orders/disbursements |
| Client | Angular 22 + Material 22, node_modules installed. Minimal: landing / login / dashboard. `config.ts` → `http://localhost:3000` (old BFF). `auth.service.ts` + `auth.interceptor.ts` already match the login/`/api/me` contract. `provideHttpClient(withInterceptors([authInterceptor]))` already configured. |
| Old BFF | `../../server` proxy on :3000 — **decision (2026-12-22): keep it.** Client calls the proxy; the proxy forwards to :8081/propmax. Java sources stay untouched. |

## CORS blocker — RESOLVED via proxy decision

The backend's `CorsConfig` bean is orphaned (nothing registers a `CorsFilter`/`WebMvcConfigurer`),
so direct browser calls from :4200 to :8081 are blocked (no `Access-Control-Allow-Origin` on
responses; OPTIONS preflights die at the JWT filter with 401/403). Rather than modify Java
sources (spec says don't), **the :3000 proxy stays in the path** — it already adds CORS
(`Access-Control-Allow-Origin: http://localhost:4200`) and answers preflights itself.

One real bug was fixed in the proxy: it forwarded `req.originalUrl` as-is, but the backend now
serves under the `/propmax` context path, so every proxied call 404'd. Fix (plumbing only, no
API logic added to the BFF):

- `../../server/src/config.ts` — default upstream is now `http://localhost:8081/propmax`.
- `../../server/src/routes/proxy.routes.ts` — prepends the upstream URL's path prefix to every
  forwarded request.

Verified live through the proxy: login → 201 token; `GET /api/properties` → 200 with CORS
header, 5 properties; `OPTIONS` preflight → 204 with allow-methods/headers. `config.ts`
(`http://localhost:3000`) needs **no change**.

---

## Phase 0 — Backend connection (foundation) — ✅ DONE 2026-12-22

**Goal:** client talks to the real backend (through the :3000 proxy); login + identity +
property list work in the browser.

1. ~~Retarget `config.ts`~~ — not needed: with the proxy kept, `API_BASE_URL =
   'http://localhost:3000'` is already correct; auth interceptor unchanged.
2. Proxy fixed to prepend the `/propmax` context path (see blocker section) — done and
   verified with curl through :3000.
3. Smoke-verify in the running app: login with `admin / admin-password` → token stored →
   `GET /api/me` renders identity → `GET /api/properties` (envelope `{properties:[...]}`)
   renders the 5 seeded properties. Check 401 handling on expired/missing token.
4. Baseline `ng build` green.

**Remaining:** step 3–4 (browser verification + baseline build) when `ng serve` starts.
**Note:** both servers (:3000 proxy via `tsx watch`, :8081 backend) must be up for the app to work.

## Phase 1 — Typed models + full service layer (all API calls)

**Goal:** every one of the 48 operations reachable through typed services; zero UI yet.

1. `src/app/models/api-types.ts` — all interfaces from spec §3, plus owner types the spec
   omits (derived from OpenAPI):
   ```ts
   interface CreateOwnerRequest { name: string; email?: string; phone?: string } // name required
   interface UpdateOwnerRequest { name?: string; email?: string; phone?: string }
   interface OwnerResponse     { id: number; name: string; email: string; phone: string }
   ```
   Watch the wire gotchas: dates are `LocalDate` strings except `WorkOrderResponse.completedAt`
   (ISO instant) and `UserProfileResponse.expiresAt` (epoch seconds); enums uppercase except
   **property status is lowercase** (`active|maintenance|inactive`).
2. One service per domain (thin typed methods → Observables, existing `ApiService` shape):
   - `OwnerService` — owners CRUD (4 ops)
   - `PropertyService` — properties CRUD + units (create/list/status/delete, 9 ops)
   - `LeasingService` — applications + approve, leases create/renew/terminate (11 ops)
   - `BillingService` — charges (+overdue, +void), payments (8 ops)
   - `MaintenanceService` — vendors, work orders (+status), expenses (11 ops)
   - `PayoutService` — disbursements (3 ops)
   - `AuthService` — keep as-is (login/`/api/me` already correct)
3. Envelope unwrapping lives **in the services**, not pages: `/api/properties`,
   `/api/properties/{id}/units`, `/api/disbursements` return `{...:[...]}`;
   `POST /api/charges` returns `ChargeResponse[]` (batch for recurring).
4. Shared error helper: parse `{error, message}` bodies into something UIs can render
   (400/401/404/409/500 → user-facing message; never swallow).
5. Filter precedence is server-side (`chargeId` wins over `leaseId`; `ownerId` wins over
   `propertyId`) — services just forward params.

**Deliverables:** models file + 6 services + error helper; `ng build` green; each service
smoke-checked against the live server (curl or temporary smoke route).

## Phase 2 — Properties, Units & Owners pages

**Goal:** asset onboarding end-to-end in the UI.

- Routes: `/properties` (list, envelope), `/properties/new` (create with **nested initial
  units** + owner multi-select), `/properties/:id` (detail: owners + units),
  `/owners` (list + create — needed because properties reference `ownerIds`; spec's catalog
  omits it but the backend has the endpoints).
- Unit flows: add unit to property, `PATCH /api/units/{id}/status` (VACANT|OCCUPIED|MAINTENANCE —
  note OCCUPIED is lease-driven on the server; surface 409s), delete unit.
- Guarded deletes per spec §5.7: property with units → 409 ("delete units first"); unit with
  lease/application/work-order history → 409. Show the server's `message` and guide the user.
- Property status is the lowercase enum — display mapping only.

**Deliverables:** properties/units/owners pages wired into `app.routes.ts`; build green;
live check: create a property with 2 units, change a status, attempt guarded deletes.

## Phase 3 — Applications & Leases pages (tenant lifecycle)

**Goal:** application → approve → lease → renew/terminate fully driven from the UI.

- Applications: queue with status filter (SUBMITTED|SCREENING|APPROVED|REJECTED|WITHDRAWN),
  detail view, status PATCH for screening/reject/withdraw. **Approve is a dedicated action**
  (`PATCH /api/applications/{id}/approve`) that materializes tenant + lease + deposit in one
  call — show all three objects from `ApplicationApprovalResponse`. Never offer "set status =
  APPROVED" via plain update.
- Leases: list/detail; create form (`tenantIds` **required**, rent/deposit default from unit,
  MAINTENANCE-blocked units, overlap-checked); renew form (creates NEW lease 201, closes old —
  show both); terminate form (sets endDate 200, frees unit).
- `endDate: null` = open-ended lease; `active` flag drives UI affordances.

**Deliverables:** leasing pages; build green; live full-lifecycle check on a Phase-2 unit:
apply → approve (tenant+lease appear) → renew → terminate → unit back to VACANT.

## Phase 4 — Billing pages (charges + payments)

**Goal:** rent money flow with correct settlement UX.

- Charges: per-lease view (`GET /api/charges?leaseId=`), overdue view
  (`/api/charges/overdue`, server-computed flag), create form with frequency + explicit
  `occurrences` (recurring → batch **array** in 201; ONE_TIME + occurrences>1 → 400 — guard
  client-side too), void action.
- Payments: list with `leaseId`/`chargeId` filters; create form with **settlement picker**:
  choose OPEN charges of that lease, show sum vs payment amount live (shortfall → 409),
  after submit refetch charges (they flip to PAID atomically) and show `settledChargeIds`.

**Deliverables:** billing pages; build green; live check: monthly charge batch on an active
lease → payment settles charges → overdue list clears.

## Phase 5 — Maintenance pages (vendors, work orders, expenses)

**Goal:** work-order workflow with state-machine gating.

- Vendors: list/create/edit.
- Work orders: create (propertyId, optional unitId/vendorId/reportedByTenantId, priority
  LOW|MEDIUM|HIGH), list with `propertyId`/`status` filters, detail, status updates via
  buttons **gated by the state machine** — only offer legal transitions (OPEN → IN_PROGRESS|
  COMPLETED|CANCELLED; IN_PROGRESS → COMPLETED|CANCELLED; terminal states offer nothing).
  Illegal transitions must never be offered; if one slips through, surface the 409 message.
  `completedAt` is an ISO instant — format for display only.
- Expenses: create linked to vendor (+ optional work order), list with filters.

**Deliverables:** maintenance pages; build green; live check: OPEN → IN_PROGRESS → COMPLETED
on a real unit, expense attached to the work order.

## Phase 6 — Payouts + dashboard wiring + final pass

**Goal:** complete app; everything linked and verified end-to-end.

- Disbursements: list with `ownerId`/`propertyId` filters (ownerId wins — enforce in UI by
  disabling the other filter when both would apply), create (owner must co-own the property
  → 400 otherwise; surface it), detail view. Envelope-unwrapped.
- Dashboard: link cards into all five workflow pages; keep landing/login as-is.
- Final E2E pass on the seeded 5 properties: onboard owners/units → tenant lifecycle →
  billing → maintenance → payout. `ng build` green. Short verification log.

**Deliverables:** payouts page, dashboard wiring, final pass report.

---

## Final pass report (2026-12-22)

**Status: Phases 0–6 complete. All builds green. E2E: 28/28 checks passed.**

### Build
- `npm run build` in `../../client`: green in ~3.1s. Initial bundle 857.13 kB raw /
  179.26 kB transfer (`main` 848.53 kB + `styles` 8.60 kB).
- All routes serve 200 on :4200: `/`, `/properties`, `/owners`, `/applications`,
  `/leases`, `/billing`, `/maintenance`, `/payouts`.

### E2E script (`/tmp/opencode/e2e-payouts.sh`) — 28 checks, all passing
Run through the :3000 BFF proxy; every name/ID is tagged per run so checks never
collide with earlier runs.

| Area | Checks |
|---|---|
| Auth | login → `accessToken`; list 200 with token, 401 without |
| Owners | create 201 (list is a plain array) |
| Properties | create-with-owner+units 201; envelope `{properties}` confirmed |
| Applications | create (`unitId`+`applicantName`) 201; → SCREENING 200; approve (PATCH, no body) materializes tenant+lease atomically; re-approve 409; terminal change 409 |
| Charges | ONE_TIME 201; ONE_TIME + occurrences>1 → 400; recurring batch returns a 2-row **array** |
| Payments | shortfall → 400 `invalid_request` (not 409 — that's cross-lease/non-OPEN); settle → charge flips PAID; re-settling PAID charge → 409; `paymentMethod` required |
| Void | `PATCH /api/charges/{id}/void` 200; re-void 409 |
| Work orders | OPEN → IN_PROGRESS → COMPLETED 200s; illegal same-state and terminal transitions 409 |
| Expenses | vendor + work-order link create 201 |
| Disbursements | co-owner 201; non-co-owner 400; `{disbursements}` envelope confirmed |
| Lease renew/terminate | renew closes original (409 on re-renew); terminate on renewal-closed lease 409; default endDate (today) before successor start (tomorrow) → 400; explicit in-term endDate 200; re-terminate 409 |

### Wire-format findings baked into the client
- Login response field is `accessToken` (not `token`).
- `POST /api/charges` returns `ChargeResponse[]`; `GET /api/properties`,
  `/api/properties/{id}/units`, `/api/disbursements` return envelopes.
- Approve application = `PATCH /api/applications/{id}/approve`, no body.
- Payment shortfall is 400 `invalid_request`; 409 only for charges not OPEN /
  not on the payment's lease (doc comments in `billing.service.ts` /
  `api-types.ts` corrected to match).
- Renew/terminate are PATCH; renew rolls rent/tenants/deposit to a successor
  starting tomorrow — terminating the successor with the default endDate
  (today) is correctly rejected, UI sends/validates in-term dates.

---

## Cross-phase conventions

- Standalone components, `.ts` + `.html` pairs under `src/app/pages/<name>/` (existing style).
- Reactive forms (Angular built-in); no external form libs.
- Auth interceptor attaches the token — services never add `Authorization` headers.
- Every mutating call renders `{error, message}` on failure; deletes show guidance per §5.7.
- Enums uppercase on the wire (except property status, lowercase).
- After each phase: `ng build` (or `npm run build` in `../../client`) must pass; report what was added.

---

## UX baseline restyle — Linear/Asana workspace (post phase 6)

Baseline-level restyle per `docs/opencode/UX_Guidance.md`: shell + global design
tokens only; per-screen inspector drawers / view headers deferred.

### What changed

- **Global tokens (`client/src/styles.scss`)**: workspace palette
  (`--ws-canvas #FFFFFF`, `--ws-sidebar #F7F8FA`, `--ws-search #F3F4F6`,
  dividers `#E5E7EB` / `#F3F4F6`, text `#111827` / `#4B5563` / `#9CA3AF`,
  primary indigo `#6366F1`, violet accent `#7C3AED`); `mat.theme()` typography
  → Inter; system palette retuned to the workspace colors; component retuning
  via Material's `var(--component-token, var(--sys-token))` fallback chain:
  buttons 6px radius / 34px height / 13px-500 labels, cards 8px radius with a
  hairline ring instead of elevation shadow, tables 12px muted headers / 44px
  rows / `#F3F4F6` row dividers, checkboxes violet when checked, outlined form
  fields hairline border. `.button-link` (routerLink anchors styled as buttons)
  updated to the same radii/colors.
- **Fonts (`client/src/index.html`)**: Google Fonts link swapped Roboto → Inter
  (400/500/600/700); Material Symbols Outlined kept.
- **Workspace shell (`client/src/app/components/workspace-shell/`)**: new
  standalone component wrapping the single `<router-outlet />` in
  `app.html`. Three-column layout — sidebar (216px, `#F7F8FA`, 1px right
  border), header (52px, white, 1px bottom border), white canvas.
  - Sidebar: workspace identity block (dark circular avatar `#111827`, bold
    "PropMax", muted 11px `#6B7280` subtitle), Dashboard link, two collapsible
    sections (Manage: Properties/Owners/Applications; Operations:
    Leases/Billing/Maintenance/Payouts) with uppercase muted 11px `#9CA3AF`
    headers + chevron toggles, 16px icons + 13px medium `#374151` link text,
    indigo-tinted active state. Bottom utility area: signed-in user (avatar
    initial + username/email via `AuthService.me()`, `catchError` → null) with
    Sign out, or a Sign in link when unauthenticated. No Settings link (no
    route exists).
  - Header: breadcrumbs derived from router `NavigationEnd`
    (`urlAfterRedirects`, static segment→label map, unknown segments render
    as-is for IDs) — muted crumbs, darker/600 active crumb; centered 260×32px
    `#F3F4F6` search input with magnifier icon (decorative — no search
    backend); sidebar-toggle icon button far right (collapses sidebar).
  - Chrome hidden on the landing (`''`) and `login` routes (first-segment
    check), which keep their own full-width presentation.
- **NavToolbar removal**: `<app-nav-toolbar />` stripped from all 9 page
  HTMLs and its import/`imports` entry removed from the 9 page TSs;
  `components/nav-toolbar/` deleted. Dashboard's own `mat-toolbar` (profile +
  Sign out) removed — superseded by the shell utility area; its now-unused
  `MatToolbar`/`MatButton` imports, `logout()` method, and `.toolbar-*` styles
  removed. `app.spec.ts` gained `provideHttpClient()` (shell reads identity).

### Verification

- `npm run build` green (867.37 kB initial / 181.31 kB transfer).
- `npm test`: 1/1 pass.
- All 12 routes (incl. `properties/new`, `properties/:id`) return 200 on
  :4200; dev server bundle contains the new shell.

## UX batch 2 — dialogs, header rework, responsive, datepickers (2026-12-23)

### What changed

- **Hamburger moved to header LEFT**: the sidebar toggle now sits first in the
  header (before the breadcrumb), so its purpose — collapsing/expanding the
  left menu — reads correctly. Header grid became `auto 1fr auto auto`
  (toggle · breadcrumb · search · user).
- **User block + Sign out at top-right**: the sidebar's bottom-left `.utility`
  block was removed; the signed-in identity (avatar initial + username/email,
  `AuthService.me()`) and Sign out now render at the header's right edge.
  Unauthenticated shows a `Sign in` button-link to `/login`. Shell TS logic
  (`profile`, `initials`, `signOut()`) unchanged — markup only moved.
- **Responsive layout (phone/tablet)**: at ≤1024px the sidebar becomes an
  overlay drawer with backdrop (`matchMedia` listener; desktop keeps the
  collapse behavior); drawer resets when the breakpoint flips and closes on
  navigation. Search box and header email hide ≤1024px; at ≤640px username/
  email text and the Sign out label hide (avatar + icon only).
- **Dialog-based create/edit**: `components/dialogs/dialogs.component.ts`
  holds 13 standalone dialogs (inline templates + styles): Owner (create/
  edit), PropertyEdit, UnitAdd, WorkOrder, Expense, Vendor, Charge, Payment,
  LeaseCreate, LeaseRenew, LeaseTerminate, Application, Disbursement.
  Each owns its reactive form, calls the service, closes with the API result
  on success or shows the server error inline. Pages open dialogs via
  `MatDialog.open(..., { data })`, set a successMessage and reload in
  `afterClosed()`. Inline create/edit boxes were replaced with `.page-actions`
  button rows; state-move controls (application Screen/Reject/Withdraw/
  Approve, work-order transitions, charge Void, unit status/delete, property
  delete) stay inline — they are transitions, not record edits.
  - WorkOrderDialog loads vendors + per-property units itself (page passes
    only `{ properties }`); ExpenseDialog now takes `{ vendors, workOrders }`
    and keeps the optional work-order link (parity with the old inline form);
    VendorDialog takes no data; OwnerDialog/PropertyEditDialog data are
    injected `{ optional: true }` so they open without data.
  - ChargeDialog closes with `ChargeResponse[]` (201 batch array);
    PaymentDialog with `PaymentResponse`; both settle via lease-select +
    OPEN-charge checkboxes.
  - `property-new` remains a dedicated page (multi-step form).
- **Datepickers on all date fields**: Material calendar widgets
  (`matDatepicker` + toggle) on lease/application/expense/disbursement dates;
  `provideNativeDateAdapter()` added to `app.config.ts`; local `wireDate()`
  serializes `FormControl<Date>` → `yyyy-MM-dd` on submit (today as default).
- **Angular 22 typed-forms quirk**: `FormGroup.value` is `Partial<...>`, so
  all 46 form reads became `this.form.controls.X.value` after an
  `if (this.form.invalid) return;` guard.
- **Dialog.open data shape**: Material 22's `open<T, D>(component, config)`
  requires data nested under `config.data` — all 12 data-passing call sites
  wrapped as `{ data: {...} }`.
- **Lazy routes**: every page route in `app.routes.ts` uses
  `loadComponent: async () => (await import(...)).XComponent`. The shared
  dialog + datepicker code moved out of the initial bundle into shared lazy
  chunks; initial bundle fell from 1.05 MB to 474 kB (121.5 kB transfer).

### Verification

- `npx ng build` green — initial 474.12 kB / 121.53 kB transfer, no budget
  warnings; page chunks named per route + shared chunks for dialogs/datepicker.
- `ng test`: 1/1 pass (`app.spec.ts` uses `provideRouter([])`, unaffected).
- All 12 routes + `/**` fallback return 200 on :4200.
- E2E `/tmp/opencode/e2e-payouts.sh`: 28/28 pass (wire shapes, state
  machines, co-ownership, settlement, renewal/termination unchanged).

## UX batch 3 — follow-up fixes (2026-12-23)

### What changed

- **Datepicker toggles now render**: every date-field dialog imported
  `MatDatepicker`/`MatDatepickerToggle`/`MatDatepickerInput` but not
  `MatSuffix` — standalone `MatFormField` does not re-export it, so the
  icon-suffix container that hosts the toggle never rendered and no calendar
  was reachable. Added `MatSuffix` to the form-field import and `imports`
  arrays of the seven date dialogs (lease sign/renew, application, expense,
  disbursement, payment, charge windows).
- **Wide dialogs**: Material 22 types `MatDialogConfig.width` as a CSS
  `string` (numbers only accepted for `minWidth`/`maxWidth`), so
  `DIALOG_WIDTH = '720px'` is exported from `dialogs.component.ts` and passed
  as `width` in all 14 `MatDialog.open` configs. The pane CSS still caps at
  `max-width: var(--mat-dialog-container-max-width, 560px)`, so the cap is
  raised to `720px` in `styles.scss` (small-screen breakpoints clamp as
  before via `--mat-dialog-container-small-*`).
- **New Property is now a dialog**: `/properties/new` page deleted along with
  its route; the Properties page opens `PropertyCreateDialog` (720px) instead.
  The dialog nests a `UnitGroup` `FormArray` (add/remove units, `monthlyRent`
  `Validators.min(0)`, optional uppercase unit status), an optional `ownerIds`
  multi-select, and on success navigates to the new property's detail page
  (`PropertyService.create` returns `PropertyDetailResponse`). The shell
  breadcrumb label for the removed route was dropped.
- **Session persistence**: `AuthService` seeds its `accessToken` signal from
  `restoreStoredSession()` — a JSON `{ token, expiresAt }` under
  `sessionStorage` key `propmax.session`. Entries expiring within a 30s
  margin are dropped; `login()` persists, `logout()` clears; every access is
  try/catch-guarded (sessionStorage is unavailable in some contexts). A page
  refresh now keeps the signed-in state (the shell's existing `effect()` on
  `auth.isAuthenticated()` re-fetches `me()` automatically); signing out
  clears it. sessionStorage is tab-scoped, so a new visit still requires
  login — deliberate for a short-lived JWT.

### Verification

- `npx ng build` green; `npx ng test` (Vitest) 1/1 pass. Note: plain `ng test`
  only — `--browsers=ChromeHeadless` fails ("browsers option requires
  @vitest/browser-* packages").
- Headless-Chrome CDP checks on :4200: dialog pane + surface measure 720px
  (measure after the scale-in animation settles); datepicker toggles render
  (2 icon-suffix containers, calendar SVG present) and the calendar opens
  (`.mat-calendar` visible) after clicking the toggle.
- New Property flow end-to-end in the browser: properties page → button →
  dialog (stays on /properties) → fill name/address + one unit → Create →
  navigates to `/properties/{id}` showing the new name.
- Session: token present in `sessionStorage` after login, survives a full
  page reload (shell renders, no re-login), and `sessionStorage` is `null`
  after Sign out (which lands on `/`).
- BFF E2E `/tmp/opencode/e2e-payouts.sh` unaffected by the route removal
  (it exercises API endpoints, not client routes) — 28/28 pass still stands.

## Follow-up: table headers, card insets, button margin (2026-12-23)

User-reported polish issues after the dialog/session work:

1. Cards holding tables/buttons had content touching the edges (no padding).
2. `properties-table` rendered no column headers; rows stuck to the top.
3. The blue "New property" button had no margin around it.

### Root causes & fixes

- **Missing column headers**: the app is zoneless and imports Material
  modules per-component, but none of the nine table pages imported
  `MatHeaderRow`. Without it, `MatDataTable` never provides the
  `cdkCellOutlet` template for the header row, so every `<th>` is silently
  skipped — `thead` existed but was empty. Fix: added `MatHeaderRow` to the
  `imports` of all nine table components (dashboard, leases, billing,
  owners, property-detail, properties, applications, maintenance, payouts).
  Verified: Properties now renders 5 `<th role="columnheader">` cells
  (Name, Address, Units, Status, actions).
- **Card padding**: Material's base `.mat-mdc-card` ships with *no* padding;
  insets only appear when title/content live inside a `mat-card-header`
  wrapper, which this app never uses. Pages patched it ad hoc (dashboard
  set `padding: 1.25rem` per card; others had none), so headings/buttons
  touched the edges wherever the override was missing. Fix: a global rule in
  `styles.scss` — `.mat-mdc-card { padding: 16px 20px; }` with direct-child
  title/content/actions padding zeroed and a `12px` top gap on
  title→content. Two specificity gotchas, both handled:
  - Material injects its component CSS as runtime `<style>` tags *after*
    `styles.css`, so its `:first-child`/`:last-child` padding rules `(0,2,0)`
    would win ties against a same-specificity zeroing rule. The zeroing rule
    therefore lists `.mat-mdc-card > .mat-mdc-card-content:first-child` /
    `:last-child` explicitly to lift it to `(0,3,0)`.
  - Component styles are also injected after globals, so any local card
    padding would override the new inset. Removed the now-redundant
    `padding: 1.25rem` from `.profile-card, .properties-card` and
    `padding: 1rem` from `.error-card` in `dashboard.component.scss`. The
    login (`1.5rem`) and landing (`1.25rem`) cards keep their intentional
    padding — neither holds a table or action buttons.
- **Button margin**: `.button-link.primary` (used only by the Properties
  "New property" button) got `margin-inline: 0.5rem` in `styles.scss`, so it
  no longer sits flush against the card's left padding edge.

### Verification

- CDP geometry probes (`/tmp/opencode/cdp-table-probe.mjs`,
  `cdp-geometry.mjs`, `cdp-style-order.mjs`) on :4200:
  - Properties: `thCount` 5 with correct texts; card padding `16px 20px`;
    title `0px`, content `12px 0px 0px` (Material's last-child rule no
    longer leaks 16px); new-property button margin `0px 8px`; 12px
    title→table gap.
  - Dashboard: `profile-card`/`properties-card` now compute `16px 20px`,
    `h2` inset 16px top / 20px left, table 20px from the left edge.
  - Maintenance: all three list cards `16px 20px`, visible headers
    (8/7 `th`), consistent insets.
- `npx ng build` green within budgets; `npx ng test` (Vitest) 1/1 pass.

## Follow-up: Maintenance tab layout + vendor table (2026-12-23)

User request: replace the three stacked Maintenance cards (Work orders,
Expenses, Vendors) with a 3-tab layout, and show vendors' name/email/phone
in a table instead of a name-list paragraph.

### Changes

- `maintenance.component.html`: the three `mat-card.list-card` sections now
  live inside a single card with `<mat-tab-group dynamicHeight>`; each
  section keeps its action row (report/record/create button, filters,
  reload) at the top of its panel. The old per-card `mat-card-title` /
  `mat-card-content` wrappers are gone — the tab labels replace them.
- `maintenance.component.ts`: imports `MatTabGroup`/`MatTab` (dropped
  `MatCardTitle`/`MatCardContent`, kept `MatCard` and `MatHeaderRow`);
  added `vendorColumns = ['name', 'email', 'phone']`.
- Vendors panel: real `mat-table` with Vendor name / Email / Phone columns.
  `CreateVendorRequest.email`/`phone` are optional server-side, so empty
  values render a muted `—` (same convention as the other tables).
- `maintenance.component.scss`: `.vendors-table` added to the
  `width: 100%` group. `dynamicHeight` lets the header row sit flush with
  the (variable-height) panel content.

### Verification

- CDP probes on :4200 (`/tmp/opencode/cdp-maint-tabs.mjs`,
  `cdp-vendor-contact.mjs`):
  - Tab group renders 3 labels (Work orders / Expenses / Vendors); default
    panel shows the work-orders table (8 `th`), Expenses 7 `th`, Vendors
    3 `th` (Vendor name / Email / Phone) with 7 rows.
  - Dialog round-trip: New vendor → fill name/email/phone → Create → the
    new row shows all three values (`contact@example.com`,
    `+1 555 010 0101`); vendors without contact info show `—`.
- `npx ng build` green within budgets; `npx ng test` (Vitest) 1/1 pass.
