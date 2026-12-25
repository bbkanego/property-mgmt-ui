# Task: Build the full Property Management UI against the Java backend

You are working in an existing Angular 22 client at `/home/bkane/code/UI/PropertyManagement/client`
(package name `client`, scripts: `ng`, `start`, `build`, `watch`, `test`). The repo root
`/home/bkane/code/UI/PropertyManagement` is a monorepo with `client/` and `server/` (the old
placeholder BFF — ignore `server/`; you will point the client straight at the real Java backend).

## 1. Backend connection (do this first)

- **Base URL:** `http://localhost:8081/propmax` — the Java server runs on port **8081** with a
  servlet context path of **`/propmax`**. Every API path below is relative to that base.
  Update `src/app/config.ts` (currently points at `http://localhost:3000`, the old BFF) to
  `http://localhost:8081/propmax`. Keep it a single exported constant.
- **Auth:** `POST /api/auth/login` with `{ "username": "...", "password": "..." }` (both required)
  returns `{ "accessToken": "...", "tokenType": "Bearer", "expiresIn": <seconds> }`.
  The existing `auth.service.ts` / `auth.interceptor.ts` flow (store token, attach
  `Authorization: Bearer <token>`) already matches this contract — keep it, just re-target the base URL.
  Login is the only public endpoint; everything else returns **401** without a valid token.
- **Seeded credentials for local testing:** `admin / admin-password`, `manager / manager-password`,
  `viewer / viewer-password`.
- The backend is already running on :8081. Swagger UI: `http://localhost:8081/propmax/swagger-ui.html`
  (browse without a token). OpenAPI JSON: `http://localhost:8081/propmax/v3/api-docs`.
  Java sources (for reference, don't modify): `/home/bkane/code/java/PropertyManagementServer`.

## 2. Global conventions (gotchas that will bite you)

- **Most list endpoints return a bare JSON array** (applications, charges, expenses, leases,
  owners, payments, vendors, work-orders). But **three** return envelopes:
  - `GET /api/properties` → `{ "properties": [...] }`
  - `GET /api/properties/{id}/units` → `{ "units": [...] }`
  - `GET /api/disbursements` → `{ "disbursements": [...] }`
- `POST /api/charges` (charge creation) returns an **array** of `ChargeResponse` (batch creation
  for recurring charges; a one-element array for one-time).
- **Status codes:** creates → **201**; `DELETE /api/properties/{id}` and `DELETE /api/units/{id}`
  → **204** (no body); validation → **400**; not found → **404**; business-rule conflict → **409**;
  bad credentials → **401**.
- **Error body shape** (all errors): `{ "error": "<code>", "message": "<detail>" }`,
  e.g. `{"error": "not_found", "message": "Charge 999999 not found."}`. Surface `message` to users.
- **Dates** are ISO calendar dates as strings: `"2026-03-15"` (`LocalDate`). The single exception:
  `WorkOrderResponse.completedAt` is an ISO instant (`"2026-03-15T09:30:00Z"`).
  `UserProfileResponse.expiresAt` is epoch seconds (integer).
- **Enums are uppercase strings** on the wire: charge status `OPEN|PAID|VOID`, charge frequency
  `ONE_TIME|MONTHLY|QUARTERLY|ANNUAL`, payment method `CASH|CARD|CHECK|BANK_TRANSFER|ONLINE`,
  work-order status `OPEN|IN_PROGRESS|COMPLETED|CANCELLED`, work-order priority `LOW|MEDIUM|HIGH`,
  application status `SUBMITTED|SCREENING|APPROVED|REJECTED|WITHDRAWN`, unit status
  `VACANT|OCCUPIED|MAINTENANCE`. Exception: **property** status is lowercase:
  `active|maintenance|inactive`.

## 3. Data shapes (TypeScript interfaces to create)

```ts
// ---- shared ----
interface UserProfileResponse { subject: string; username: string; email: string; scope: string; expiresAt: number }
interface LoginRequest  { username: string; password: string }
interface LoginResponse { accessToken: string; tokenType: string; expiresIn: number }

// ---- properties & units ----
interface PropertyResponse  { id: number; name: string; address: string; units: number; status: string } // status: active|maintenance|inactive
interface PropertyDetailResponse extends PropertyResponse { owners: OwnerResponse[] }
interface OwnerResponse     { id: number; name: string; email: string; phone: string }
interface UnitResponse      { id: number; propertyId: number; propertyName: string; unitNumber: string; bedrooms: number; bathrooms: number; monthlyRent: number; status: string } // VACANT|OCCUPIED|MAINTENANCE
interface InitialUnit       { unitNumber: string; bedrooms?: number; bathrooms?: number; monthlyRent: number; status?: string }
interface CreatePropertyRequest { name: string; address: string; units: InitialUnit[]; status?: string; ownerIds?: number[] }
interface UpdatePropertyRequest { name?: string; address?: string; status?: string; ownerIds?: number[] }
interface CreateUnitRequest { propertyId: number; unitNumber: string; bedrooms?: number; bathrooms?: number; monthlyRent: number; status?: string }
interface UpdateUnitStatusRequest { status: string } // VACANT|OCCUPIED|MAINTENANCE

// ---- tenants & leasing ----
interface TenantResponse { id: number; name: string; email: string; phone: string }
interface ApplicationResponse { id: number; unitId: number; unitNumber: string; applicantName: string; applicantEmail?: string; applicantPhone?: string; status: string } // SUBMITTED|SCREENING|APPROVED|REJECTED|WITHDRAWN
interface CreateApplicationRequest { unitId: number; applicantName: string; applicantEmail?: string; applicantPhone?: string }
interface UpdateApplicationRequest { status?: string; applicantEmail?: string; applicantPhone?: string }
interface ApplicationApprovalResponse { application: ApplicationResponse; tenant: TenantResponse; lease: LeaseResponse }
interface LeaseResponse { id: number; unitId: number; propertyName: string; unitNumber: string; startDate: string; endDate: string | null; rentAmount: number; securityDeposit: number; active: boolean; tenants: TenantResponse[] } // endDate null = open-ended; active = endDate is null or in the future
interface CreateLeaseRequest { unitId: number; startDate?: string; endDate?: string; rentAmount?: number; securityDeposit?: number; tenantIds: number[] } // tenantIds REQUIRED (array)
interface RenewLeaseRequest  { startDate?: string; endDate?: string; rentAmount?: number; tenantIds?: number[] }
interface TerminateLeaseRequest { endDate: string }

// ---- billing ----
interface ChargeResponse { id: number; leaseId: number; propertyName: string; unitNumber: string; description: string; amount: number; dueDate: string; status: string; frequency: string; overdue: boolean }
interface CreateChargeRequest { leaseId: number; description: string; amount: number; dueDate: string; frequency?: string; occurrences?: number } // ONE_TIME + occurrences>1 is rejected (400)
interface PaymentResponse { id: number; leaseId: number; amount: number; paidOn: string; paymentMethod: string; reference?: string; settledChargeIds: number[] }
interface CreatePaymentRequest { leaseId: number; amount: number; paidOn?: string; paymentMethod: string; reference?: string; chargeIds?: number[] }

// ---- maintenance ----
interface VendorResponse { id: number; name: string; email: string; phone: string }
interface CreateVendorRequest { name: string; email?: string; phone?: string }
interface UpdateVendorRequest { name?: string; email?: string; phone?: string }
interface WorkOrderResponse { id: number; propertyId: number; propertyName: string; unitId: number | null; unitNumber: string | null; title: string; description?: string; status: string; priority: string; vendorId: number | null; vendorName: string | null; reportedByTenantId: number | null; reportedByName: string | null; completedAt: string | null }
interface CreateWorkOrderRequest { propertyId: number; unitId?: number; title: string; description?: string; priority?: string; vendorId?: number; reportedByTenantId?: number }
interface UpdateWorkOrderStatusRequest { status: string } // OPEN|IN_PROGRESS|COMPLETED|CANCELLED
interface ExpenseResponse { id: number; vendorId: number; vendorName: string; workOrderId: number | null; description: string; amount: number; expenseDate: string; invoiceNumber?: string }
interface CreateExpenseRequest { vendorId: number; workOrderId?: number; description: string; amount: number; expenseDate?: string; invoiceNumber?: string }

// ---- owner payouts ----
interface DisbursementResponse { id: number; ownerId: number; ownerName: string; propertyId: number; propertyName: string; amount: number; periodStart: string | null; periodEnd: string | null; paidOn: string; reference?: string }
interface CreateDisbursementRequest { ownerId: number; propertyId: number; amount: number; periodStart?: string; periodEnd?: string; paidOn?: string; reference?: string }
```

## 4. Complete endpoint catalog (46 operations)

All paths below are relative to `http://localhost:8081/propmax`. Unless noted, send and expect
`application/json`. `{id}` = numeric path variable.

### Auth
| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/api/auth/login` | `LoginRequest` | 200 `LoginResponse` (PUBLIC — no token needed) |
| GET | `/api/me` | – | 200 `UserProfileResponse` |

### Properties & units
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | `/api/properties` | – | 200 `{ properties: PropertyResponse[] }` |
| POST | `/api/properties` | `CreatePropertyRequest` | 201 `PropertyDetailResponse` |
| GET | `/api/properties/{id}` | – | 200 `PropertyDetailResponse` |
| PATCH | `/api/properties/{id}` | `UpdatePropertyRequest` | 200 `PropertyDetailResponse` |
| DELETE | `/api/properties/{id}` | – | 204 (409 if the property still has units — delete units first) |
| GET | `/api/properties/{id}/units` | – | 200 `{ units: UnitResponse[] }` |
| POST | `/api/properties/{id}/units` | `CreateUnitRequest` | 201 `UnitResponse` |
| PATCH | `/api/units/{id}/status` | `UpdateUnitStatusRequest` | 200 `UnitResponse` |
| DELETE | `/api/units/{id}` | – | 204 (409 if unit has lease history, applications, or work orders) |

### Applications & leases (tenant lifecycle)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | `/api/applications` | – | 200 `ApplicationResponse[]` (newest first) |
| POST | `/api/applications` | `CreateApplicationRequest` | 201 `ApplicationResponse` (status SUBMITTED) |
| GET | `/api/applications/{id}` | – | 200 `ApplicationResponse` |
| PATCH | `/api/applications/{id}` | `UpdateApplicationRequest` | 200 `ApplicationResponse` |
| PATCH | `/api/applications/{id}/approve` | – | 200 `ApplicationApprovalResponse` — **one action creates the tenant AND the lease**; show all three objects |
| GET | `/api/leases` | – | 200 `LeaseResponse[]` |
| POST | `/api/leases` | `CreateLeaseRequest` | 201 `LeaseResponse` |
| GET | `/api/leases/{id}` | – | 200 `LeaseResponse` |
| PATCH | `/api/leases/{id}/renew` | `RenewLeaseRequest` | **201** (a NEW lease row; the old one is closed) `LeaseResponse` |
| PATCH | `/api/leases/{id}/terminate` | `TerminateLeaseRequest` | 200 `LeaseResponse` (endDate set → lease inactive, unit freed) |

### Billing (charges, payments, AR)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | `/api/charges` | query `leaseId` (optional) | 200 `ChargeResponse[]` |
| GET | `/api/charges/overdue` | – | 200 `ChargeResponse[]` (server-computed `overdue` flag) |
| GET | `/api/charges/{id}` | – | 200 `ChargeResponse` |
| POST | `/api/charges` | `CreateChargeRequest` | **201 `ChargeResponse[]`** (array — batch for recurring) |
| PATCH | `/api/charges/{id}/void` | – | 200 `ChargeResponse` (status → VOID) |
| GET | `/api/payments` | query `leaseId`, `chargeId` (both optional; `chargeId` wins if both) | 200 `PaymentResponse[]` |
| POST | `/api/payments` | `CreatePaymentRequest` | 201 `PaymentResponse` |
| GET | `/api/payments/{id}` | – | 200 `PaymentResponse` |

### Maintenance (vendors, work orders, expenses)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | `/api/vendors` | – | 200 `VendorResponse[]` |
| POST | `/api/vendors` | `CreateVendorRequest` | 201 `VendorResponse` |
| GET | `/api/vendors/{id}` | – | 200 `VendorResponse` |
| PATCH | `/api/vendors/{id}` | `UpdateVendorRequest` | 200 `VendorResponse` |
| GET | `/api/work-orders` | query `propertyId`, `status` (optional) | 200 `WorkOrderResponse[]` |
| POST | `/api/work-orders` | `CreateWorkOrderRequest` | 201 `WorkOrderResponse` |
| GET | `/api/work-orders/{id}` | – | 200 `WorkOrderResponse` |
| PATCH | `/api/work-orders/{id}/status` | `UpdateWorkOrderStatusRequest` | 200 `WorkOrderResponse` |
| GET | `/api/expenses` | query `workOrderId`, `vendorId` (optional) | 200 `ExpenseResponse[]` |
| POST | `/api/expenses` | `CreateExpenseRequest` | 201 `ExpenseResponse` |
| GET | `/api/expenses/{id}` | – | 200 `ExpenseResponse` |

### Owner payouts (disbursements)
| Method | Path | Body / query | Success |
|---|---|---|---|
| GET | `/api/disbursements` | query `ownerId`, `propertyId` (optional; **ownerId wins if both**) | 200 `{ disbursements: DisbursementResponse[] }` |
| POST | `/api/disbursements` | `CreateDisbursementRequest` | 201 `DisbursementResponse` |
| GET | `/api/disbursements/{id}` | – | 200 `DisbursementResponse` |

### Health
| GET | `/api/health` | – | 200 (public) |

## 5. Business rules to honor in the UI

1. **Work-order state machine** — only offer these transitions; the server rejects anything else with 409:
   - `OPEN` → `IN_PROGRESS`, `COMPLETED`, or `CANCELLED`
   - `IN_PROGRESS` → `COMPLETED` or `CANCELLED`
   - `COMPLETED` and `CANCELLED` are terminal (no transitions offered)
   - Completing stamps `completedAt`; backward moves and no-ops are 409s, never silent.
2. **Payment settlement** — `chargeIds` (optional) names charges to mark PAID. Constraints: the
   charges must belong to the payment's own lease and still be `OPEN`; the payment `amount` must be
   **≥ the sum of those charges** (overpayment allowed as credit; shortfall → 409). After a payment
   with `chargeIds`, refetch charges — they flip to `PAID` atomically. Response includes `settledChargeIds`.
3. **Charge creation** — recurring charges (`MONTHLY|QUARTERLY|ANNUAL` with `occurrences`) create a
   batch (multiple charge rows, all returned in the 201 array). `ONE_TIME` with `occurrences > 1` → 400.
   Default `frequency` is `ONE_TIME`; default `occurrences` for recurring is sensible server-side — send explicitly.
4. **Application approval** is a single action (`PATCH .../approve`) that materializes tenant + lease
   together. Don't let the UI set status to `APPROVED` via plain update as a substitute.
5. **Lease renew** creates a *new* lease (201) and closes the old one; **terminate** sets `endDate`
   (200). A lease with `endDate: null` is open-ended (`active` reflects future/present endDate).
6. **Disbursements** require the `ownerId` to co-own the `propertyId` (otherwise 400). When filtering,
   `ownerId` takes precedence over `propertyId`.
7. **Deletes are guarded**: property delete → 409 while it has units; unit delete → 409 with lease
   history / applications / work orders. Show the server's `message` and guide the user (e.g., "delete
   units first").
8. **Filter precedence**: `GET /api/payments` — if both `chargeId` and `leaseId` are sent, `chargeId`
   wins. `GET /api/disbursements` — `ownerId` wins over `propertyId`.

## 6. How to build it

- **Services layer:** create one typed Angular service per domain
  (`PropertyService`, `LeasingService`, `BillingService`, `MaintenanceService`, `PayoutService`,
  plus reuse/extend the existing `AuthService`) using injected `HttpClient` against the new
  `API_BASE_URL`. Keep the existing `ApiService` shape (thin typed methods returning Observables).
  The auth interceptor already attaches the bearer token to every request — don't duplicate it.
- **Types:** put all interfaces from section 3 in `src/app/models/` (or `src/app/services/api-types.ts`).
- **Pages:** build one page per workflow, routed via the existing `app.routes.ts`:
  - **Properties**: list (with `{properties:[]}` envelope), create form with nested initial units,
    detail view (owners + units), unit CRUD, unit status, guarded deletes.
  - **Leasing**: applications queue (filter by status), application detail + approve action showing
    the created tenant+lease, lease list/detail, renew and terminate forms.
  - **Billing**: charges per lease, overdue charges view, charge creation (with occurrences),
    void action; payments list with settlement picker (select OPEN charges of the lease; show sum vs amount).
  - **Maintenance**: vendors, work orders (status-machine-gated buttons only), expenses (link to vendor + optional work order).
  - **Payouts**: disbursements list (ownerId/propertyId filters), create form, detail view.
- Keep the existing login/landing/dashboard pages; the dashboard may link into the new pages.
- Standalone components, Angular's built-in forms (reactive), `provideHttpClient` is presumably
  already configured in `app.config.ts` — verify and extend if needed.
- Follow the existing code style (standalone `.ts` + `.html` pairs under `src/app/pages/<name>/`).

## 7. Delivery — small phases, report after each

Do NOT build everything in one shot. Work in phases; after each phase, ensure
`npm run build` (or `ng build`) passes and briefly report what was added:

- **Phase 0:** re-target `config.ts` to `http://localhost:8081/propmax`; verify login + `/api/me`
  + `/api/properties` work against the live server (curl or a smoke component).
- **Phase 1:** typed models + all services for every endpoint (section 3 & 4).
- **Phase 2:** Properties & Units pages.
- **Phase 3:** Applications & Leases pages.
- **Phase 4:** Billing pages (charges + payments with settlement UX).
- **Phase 5:** Maintenance pages (vendors, work orders, expenses).
- **Phase 6:** Payouts page + dashboard wiring + final end-to-end pass.

Live server facts for testing: it is already running on :8081 (local profile, PostgreSQL on :5433)
seeded with 3 users and 5 properties (properties have no units yet — create some via the UI).
If it's not running, start it from `/home/bkane/code/java/PropertyManagementServer`:
`java -jar target/property-management-server-0.1.0-SNAPSHOT.jar --spring.profiles.active=local`
(rebuild first with `./mvnw -q -DskipTests package` if the jar is stale). Note `mvn` is not on PATH —
always use `./mvnw`.
Swagger at `/propmax/swagger-ui.html` is the source of truth if anything here is ambiguous.