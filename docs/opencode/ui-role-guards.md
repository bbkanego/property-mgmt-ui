# UI Role Guards — Plan

Status: approved (applicant restricted to Dashboard + Applications)
Backend reference: `property-management-server` Phases 1–3 (role matrix enforced
via `@PreAuthorize`; `/api/me` now returns `role`).

## 1. Current state (verified in code)

| Finding | Detail |
|---|---|
| Zero route guards | `app.routes.ts` has no `canActivate`; only protection is a soft `isAuthenticated` check in `DashboardComponent`'s constructor |
| `role` not plumbed | `UserProfile` in `services/auth.service.ts` lacks `role`, though `/api/me` returns it |
| Static nav | `WorkspaceShellComponent` shows all 9 links to every user |
| Ungated write buttons | All pages render create/edit/delete/review controls with no role awareness |
| Error contract handled | `utils/api.ts` renders `{error, message}` from 403s — missed buttons degrade gracefully, but guards should prevent them first |
| BFF is a pure proxy | `../../server/src/routes/proxy.routes.ts` forwards everything untouched — **no BFF changes needed** |

## 2. Role → capability matrix

Mirrors the backend `@PreAuthorize` matrix exactly. The UI never grants more
than the server does.

| Capability | ADMIN | MANAGER | VIEWER | APPLICANT |
|---|---|---|---|---|
| All pages visible | ✅ | ✅ | ✅ | Dashboard + Applications only |
| Dashboard | ✅ | ✅ | ✅ read-only | ✅ |
| File application (POST) | ✅ | ✅ | ❌ | ✅ own filing (server links it) |
| Review: screening / reject / withdraw / approve | ✅ | ✅ | ❌ | ❌ |
| All other writes (properties, owners, leases, billing, maintenance, payouts) | ✅ | ✅ | ❌ | ❌ |
| All reads | ✅ | ✅ | ✅ | applications scoped to own (server-side) |

**Decision (confirmed):** APPLICANT is *route-restricted* — the seven staff
pages redirect applicants away. Rationale: an applicant is a renter, not
staff; the backend permits applicant GETs everywhere, but surfacing the full
workspace would be noise.

## 3. Guarding principle

These guards are **UX, not security**. The server's `@PreAuthorize` matrix is
the source of truth; any control that slips through still fails with a clean
403 `{error, message}` rendered by the existing error path. Guards exist so
users never *see* actions that would fail.

Fail-closed rule: a missing or unreadable role is treated as `VIEWER`
(the least-privileged role). The server already normalizes legacy
role-less tokens to VIEWER, so this only covers client-side edge cases
(`me()` in flight, backend down).

## 4. Phases

### Phase 1 — Role plumbing (foundation)

**Files:** `services/auth.service.ts`, `models/api-types.ts` (or new
`models/role.ts`)

- Add `UserRole = 'ADMIN' | 'MANAGER' | 'VIEWER' | 'APPLICANT'`; put
  `role: UserRole` on `UserProfile`.
- `AuthService`:
  - `role` signal, seeded `null`.
  - `ensureProfile(): Observable<UserProfile | null>` — emits the cached
    profile if `role` is already loaded, otherwise fetches `/api/me`.
    Guards need this: a route can resolve before the shell's bootstrap
    `me()` call lands.
  - `login()` stores the token, then primes the profile via `ensureProfile()`.
  - `logout()` clears token **and** role/profile.
- Computed flags every page consumes:
  - `isStaff` = ADMIN | MANAGER  → alias `canWrite`
  - `canReviewApplications` = ADMIN | MANAGER
  - `isApplicant`, `isViewer`
- `/api/me` failure (backend down / expired session): treat as signed out
  (null profile) — same behavior the shell already has via `catchError`.

### Phase 2 — Route guards + workspace shell

**Files:** new `guards/auth.guard.ts`, `app.routes.ts`,
`components/workspace-shell/workspace-shell.component.ts` + `.html`,
`pages/login/login.component.ts`

- `authGuard` (functional `CanActivateFn`): requires a token, resolves the
  profile via `ensureProfile()` (Observable<boolean> — natively supported by
  `canActivate`), redirects to `/login` otherwise. Applied to **all nine**
  workspace routes; replaces the Dashboard soft check.
- `staffAreaGuard`: denies APPLICANT (redirect to `/applications`); everyone
  else passes. Applied to `properties`, `properties/:id`, `owners`, `leases`,
  `billing`, `maintenance`, `payouts`.
- Shell nav filtering:
  - APPLICANT: Dashboard + Applications ("Applications" relabeled
    "My applications" is optional polish).
  - Everyone else: full nav unchanged.
  - Role badge next to the username in the header (e.g. `MANAGER`).
- Login: post-login redirect by role — APPLICANT → `/applications`,
  everyone else → `/dashboard`.

### Phase 3 — Applications page (the core workflow)

**Files:** `pages/applications/applications.component.ts` + `.html`

- **APPLICANT:**
  - "File application" CTA stays (POST is allowed; server links
    `applicant_user_id` from the JWT — no client change to the dialog).
  - Per-row action buttons (screen / reject / withdraw / approve) hidden.
  - Muted note: *"Showing only your applications."* Scoping is
    server-side — the list API already filters — so **no client-side
    filtering code**.
  - Unit dropdown keeps working: `GET /api/properties` is open to all
    authenticated users.
- **Staff (ADMIN/MANAGER):** unchanged full pipeline UI.
- **VIEWER:** read-only table; no CTA, no actions.

### Phase 4 — Viewer read-only gating (remaining six pages)

**Files:** `pages/properties`, `pages/property-detail`, `pages/owners`,
`pages/leases`, `pages/billing`, `pages/maintenance`, `pages/payouts`
(`.ts` + `.html` each)

One consistent pattern — wrap every write control in
`@if (auth.canWrite()) { ... }`:

| Page | Controls to gate |
|---|---|
| properties | create property, (list is read-only otherwise) |
| property-detail | edit property, add unit, unit status change, unit delete |
| owners | create owner, edit owner |
| leases | create lease, renew, terminate |
| billing | create charge, void charge, record payment |
| maintenance | create vendor, edit vendor, create work order, update work order, create expense |
| payouts | create disbursement |

APPLICANT never reaches these pages (Phase 2 guard), so VIEWER is the only
gating case here.

### Phase 5 — Tests + verification

- Guard unit tests: allow / deny / redirect, role-not-loaded path,
  `me()`-failure path.
- Applications component tests per role (applicant: CTA visible, actions
  hidden; viewer: nothing; staff: everything).
- Shell nav-filter test (applicant sees 2 links).
- `ng test` green.
- Manual matrix on :4200: log in as applicant / manager / viewer and walk
  nav + buttons.

## 5. Verification environment note

The user's :8081 backend is pre-migration (no `role` column yet), so
`/api/me` won't carry `role` until
`db/migrations/2026-12-24-applicant-role.sql` runs on :5432 and the backend
restarts. For UI verification, point the BFF's upstream
(`server/.env` → `UPSTREAM_BASE_URL`) at a scratch-backed instance
(:8082 / PostgreSQL :5433) rather than disturbing the :8081 session.

## 6. Out of scope

- BFF changes (pure proxy — nothing to do).
- Client-side application filtering (server already scopes applicant lists).
- Role *management* UI (assigning roles to users) — no backend endpoint
  exists for it; roles are seeded/managed in the DB.
- Real OAuth flow (unrelated TODO already documented in `auth.service.ts`).