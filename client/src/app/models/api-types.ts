/**
 * Wire-format types for the Property Management backend API.
 *
 * Shapes follow the UI build spec (§3), verified against the live OpenAPI
 * document (`/propmax/v3/api-docs`). Wire-format gotchas encoded here:
 *
 *   - Dates are ISO `LocalDate` strings (`yyyy-mm-dd`), EXCEPT
 *     `WorkOrderResponse.completedAt` (ISO instant) and
 *     `UserProfileResponse.expiresAt` (epoch seconds).
 *   - Enum values are uppercase on the wire, EXCEPT property status, which
 *     is lowercase (`active | maintenance | inactive`).
 *   - `POST /api/charges` returns an ARRAY — recurring charges create a
 *     batch of charge rows in one call.
 *   - `/api/properties`, `/api/properties/{id}/units` and `/api/disbursements`
 *     wrap lists in envelopes (`{ properties: [...] }` etc.). The services
 *     unwrap them; pages never see envelopes.
 *   - Filter precedence is server-side: payments `chargeId` beats `leaseId`;
 *     disbursements `ownerId` beats `propertyId`. Services just forward.
 */

// ---- shared ----

export interface UserProfileResponse {
  subject: string;
  username: string;
  email: string;
  scope: string;
  /** Caller's role (backend `Role` enum); legacy tokens normalize to VIEWER server-side. */
  role: UserRole;
  /** Token expiry, in epoch seconds. */
  expiresAt: number;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}

// ---- enum unions (exact wire values) ----

/** Property status is LOWERCASE on the wire. */
export type PropertyStatus = 'active' | 'maintenance' | 'inactive';

export type UnitStatus = 'VACANT' | 'OCCUPIED' | 'MAINTENANCE';

export type ApplicationStatus = 'SUBMITTED' | 'SCREENING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

export type ChargeStatus = 'OPEN' | 'PAID' | 'VOID';

export type ChargeFrequency = 'ONE_TIME' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';

export type WorkOrderStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type WorkOrderPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export type PaymentMethod = 'CASH' | 'CARD' | 'CHECK' | 'BANK_TRANSFER' | 'ONLINE';

/** Role names — backend `Role` enum (uppercase on the wire). */
export type UserRole = 'ADMIN' | 'MANAGER' | 'VIEWER' | 'APPLICANT';

// ---- owners ----
// (The spec's catalog table omits these, but the live server serves them.)

export interface OwnerResponse {
  id: number;
  name: string;
  email: string;
  phone: string;
}

export interface CreateOwnerRequest {
  /** Required by the server. */
  name: string;
  email?: string;
  phone?: string;
}

export interface UpdateOwnerRequest {
  name?: string;
  email?: string;
  phone?: string;
}

// ---- properties & units ----

export interface PropertyResponse {
  id: number;
  name: string;
  address: string;
  units: number;
  status: PropertyStatus;
}

export interface PropertyDetailResponse extends PropertyResponse {
  owners: OwnerResponse[];
}

export interface UnitResponse {
  id: number;
  propertyId: number;
  propertyName: string;
  unitNumber: string;
  bedrooms: number;
  bathrooms: number;
  monthlyRent: number;
  status: UnitStatus;
}

export interface InitialUnit {
  unitNumber: string;
  bedrooms?: number;
  bathrooms?: number;
  monthlyRent: number;
  status?: UnitStatus;
}

export interface CreatePropertyRequest {
  name: string;
  address: string;
  units: InitialUnit[];
  status?: PropertyStatus;
  ownerIds?: number[];
}

export interface UpdatePropertyRequest {
  name?: string;
  address?: string;
  status?: PropertyStatus;
  ownerIds?: number[];
}

export interface CreateUnitRequest {
  propertyId: number;
  unitNumber: string;
  bedrooms?: number;
  bathrooms?: number;
  monthlyRent: number;
  status?: UnitStatus;
}

export interface UpdateUnitStatusRequest {
  status: UnitStatus;
}

// ---- tenants & leasing ----

export interface TenantResponse {
  id: number;
  name: string;
  email: string;
  phone: string;
}

export interface ApplicationResponse {
  id: number;
  unitId: number;
  unitNumber: string;
  applicantName: string;
  applicantEmail?: string;
  applicantPhone?: string;
  /** yyyy-mm-dd, when a move-in date was collected at filing. */
  desiredMoveInDate?: string;
  // Optional intake fields the server echoes back as explicit null when
  // they were not collected — consumers must check for both null/undefined.
  householdAdults?: number | null;
  householdChildren?: number | null;
  householdPets?: number | null;
  employer?: string | null;
  annualIncome?: number | null;
  emergencyContactName?: string | null;
  emergencyContactRelationship?: string | null;
  emergencyContactPhone?: string | null;
  status: ApplicationStatus;
}

export interface CreateApplicationRequest {
  unitId: number;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string;
  /** yyyy-mm-dd (LocalDate on the wire); required at filing. */
  desiredMoveInDate: string;
  householdAdults?: number;
  householdChildren?: number;
  householdPets?: number;
  employer?: string;
  annualIncome?: number;
  emergencyContactName?: string;
  emergencyContactRelationship?: string;
  emergencyContactPhone?: string;
  /** Required at filing; the server encrypts it at rest and never echoes it back. */
  ssn: string;
}

export interface UpdateApplicationRequest {
  status?: ApplicationStatus;
  applicantEmail?: string;
  applicantPhone?: string;
  /**
   * Reviewer comment. REQUIRED (server-validated) with REJECTED / WITHDRAWN
   * and refused on any other move; optional on the approve endpoint.
   */
  reviewComment?: string;
  /**
   * Reason labels behind a REJECTED / WITHDRAWN decision, at least one.
   * The labels are the wire contract with the server's fixed sets —
   * they must match ApplicationService's REJECT_REASONS / WITHDRAW_REASONS.
   */
  reviewReasons?: string[];
}

/** Body of PATCH /api/applications/{id}/approve — the optional approval note. */
export interface ApproveApplicationRequest {
  comment?: string;
}

/** Result of PATCH /api/applications/{id}/approve — tenant AND lease in one action. */
export interface ApplicationApprovalResponse {
  application: ApplicationResponse;
  tenant: TenantResponse;
  lease: LeaseResponse;
}

export interface LeaseResponse {
  id: number;
  unitId: number;
  propertyName: string;
  unitNumber: string;
  startDate: string;
  /** `null` = open-ended lease. */
  endDate: string | null;
  rentAmount: number;
  securityDeposit: number;
  /** True while endDate is null or in the future. */
  active: boolean;
  tenants: TenantResponse[];
}

export interface CreateLeaseRequest {
  unitId: number;
  startDate?: string;
  endDate?: string;
  rentAmount?: number;
  securityDeposit?: number;
  /** REQUIRED — at least one tenant (they come from approved applications). */
  tenantIds: number[];
}

export interface RenewLeaseRequest {
  startDate?: string;
  endDate?: string;
  rentAmount?: number;
  tenantIds?: number[];
}

export interface TerminateLeaseRequest {
  endDate: string;
}

// ---- billing ----

export interface ChargeResponse {
  id: number;
  leaseId: number;
  propertyName: string;
  unitNumber: string;
  description: string;
  amount: number;
  dueDate: string;
  status: ChargeStatus;
  frequency: ChargeFrequency;
  /** Server-computed: OPEN and past its due date. */
  overdue: boolean;
}

export interface CreateChargeRequest {
  leaseId: number;
  description: string;
  amount: number;
  dueDate: string;
  frequency?: ChargeFrequency;
  /**
   * Recurring charges create a batch (all rows returned in the 201 array).
   * ONE_TIME with occurrences > 1 is rejected by the server (400).
   */
  occurrences?: number;
}

export interface PaymentResponse {
  id: number;
  leaseId: number;
  amount: number;
  paidOn: string;
  paymentMethod: PaymentMethod;
  reference?: string;
  /** Charges this payment settled (flipped to PAID atomically). */
  settledChargeIds: number[];
}

export interface CreatePaymentRequest {
  leaseId: number;
  amount: number;
  paidOn?: string;
  paymentMethod: PaymentMethod;
  reference?: string;
  /**
   * Charges to mark PAID. They must belong to this lease and still be OPEN
   * (else 409), and the payment amount must be >= their sum — a shortfall
   * is a 400 invalid_request; overpayment is allowed as credit.
   */
  chargeIds?: number[];
}

// ---- maintenance ----

export interface VendorResponse {
  id: number;
  name: string;
  email: string;
  phone: string;
}

export interface CreateVendorRequest {
  name: string;
  email?: string;
  phone?: string;
}

export interface UpdateVendorRequest {
  name?: string;
  email?: string;
  phone?: string;
}

export interface WorkOrderResponse {
  id: number;
  propertyId: number;
  propertyName: string;
  unitId: number | null;
  unitNumber: string | null;
  title: string;
  description?: string;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  vendorId: number | null;
  vendorName: string | null;
  reportedByTenantId: number | null;
  reportedByName: string | null;
  /** ISO instant (not a LocalDate) — stamped when the order completes. */
  completedAt: string | null;
}

export interface CreateWorkOrderRequest {
  propertyId: number;
  unitId?: number;
  title: string;
  description?: string;
  priority?: WorkOrderPriority;
  vendorId?: number;
  reportedByTenantId?: number;
}

export interface UpdateWorkOrderStatusRequest {
  /**
   * State machine (server-enforced, 409 otherwise):
   *   OPEN → IN_PROGRESS | COMPLETED | CANCELLED
   *   IN_PROGRESS → COMPLETED | CANCELLED
   *   COMPLETED / CANCELLED are terminal.
   */
  status: WorkOrderStatus;
}

export interface ExpenseResponse {
  id: number;
  vendorId: number;
  vendorName: string;
  workOrderId: number | null;
  description: string;
  amount: number;
  expenseDate: string;
  invoiceNumber?: string;
}

export interface CreateExpenseRequest {
  vendorId: number;
  workOrderId?: number;
  description: string;
  amount: number;
  expenseDate?: string;
  invoiceNumber?: string;
}

// ---- owner payouts ----

export interface DisbursementResponse {
  id: number;
  ownerId: number;
  ownerName: string;
  propertyId: number;
  propertyName: string;
  amount: number;
  periodStart: string | null;
  periodEnd: string | null;
  paidOn: string;
  reference?: string;
}

export interface CreateDisbursementRequest {
  /** Must co-own `propertyId`, otherwise the server rejects with 400. */
  ownerId: number;
  propertyId: number;
  amount: number;
  periodStart?: string;
  periodEnd?: string;
  paidOn?: string;
  reference?: string;
}
