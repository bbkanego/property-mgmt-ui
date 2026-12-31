import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config';
import type {
  ApplicationApprovalResponse,
  ApplicationResponse,
  CreateApplicationRequest,
  CreateLeaseRequest,
  LeaseResponse,
  RenewLeaseRequest,
  TerminateLeaseRequest,
  UpdateApplicationRequest,
} from '../models/api-types';

/**
 * Tenant lifecycle: applications and leases (11 operations).
 *
 * Business rules the UI must honor (the server enforces them too):
 *   - Approval is a single dedicated action (PATCH .../approve) that
 *     materializes tenant + lease + deposit together. Never offer
 *     "set status = APPROVED" via a plain update as a substitute.
 *   - Renew creates a NEW lease (201) and closes the old one.
 *   - Terminate sets endDate (200): lease goes inactive, unit is freed.
 *   - A lease with endDate null is open-ended.
 */
@Injectable({ providedIn: 'root' })
export class LeasingService {
  private readonly http = inject(HttpClient);

  // ---- applications ----

  /** GET /api/applications — plain array, newest first. */
  listApplications(): Observable<ApplicationResponse[]> {
    return this.http.get<ApplicationResponse[]>(`${API_BASE_URL}/api/applications`);
  }

  /** POST /api/applications — 201, status SUBMITTED. */
  createApplication(request: CreateApplicationRequest): Observable<ApplicationResponse> {
    return this.http.post<ApplicationResponse>(`${API_BASE_URL}/api/applications`, request);
  }

  /** GET /api/applications/{id} */
  getApplication(id: number): Observable<ApplicationResponse> {
    return this.http.get<ApplicationResponse>(`${API_BASE_URL}/api/applications/${id}`);
  }

  /**
   * PATCH /api/applications/{id} — screening / reject / withdraw only.
   * REJECTED / WITHDRAWN must carry reviewComment plus at least one
   * reviewReasons label from the action's fixed set (server-validated);
   * the review fields are refused on any other move.
   */
  updateApplication(id: number, request: UpdateApplicationRequest): Observable<ApplicationResponse> {
    return this.http.patch<ApplicationResponse>(
      `${API_BASE_URL}/api/applications/${id}`,
      request,
    );
  }

  /**
   * PATCH /api/applications/{id}/approve — optional body { comment }.
   * One action creates the tenant AND the lease; the response carries all
   * three objects (application, tenant, lease). A comment is required by
   * the UI for every approval; the server stores it when supplied.
   */
  approveApplication(id: number, comment?: string): Observable<ApplicationApprovalResponse> {
    return this.http.patch<ApplicationApprovalResponse>(
      `${API_BASE_URL}/api/applications/${id}/approve`,
      comment ? { comment } : null,
    );
  }

  // ---- leases ----

  /** GET /api/leases — plain array. */
  listLeases(): Observable<LeaseResponse[]> {
    return this.http.get<LeaseResponse[]>(`${API_BASE_URL}/api/leases`);
  }

  /** POST /api/leases — 201. `tenantIds` is required (min 1). */
  createLease(request: CreateLeaseRequest): Observable<LeaseResponse> {
    return this.http.post<LeaseResponse>(`${API_BASE_URL}/api/leases`, request);
  }

  /** GET /api/leases/{id} */
  getLease(id: number): Observable<LeaseResponse> {
    return this.http.get<LeaseResponse>(`${API_BASE_URL}/api/leases/${id}`);
  }

  /**
   * PATCH /api/leases/{id}/renew — returns 201 with a NEW lease row;
   * the old lease is closed. Rent/tenants roll over by default.
   */
  renewLease(id: number, request: RenewLeaseRequest): Observable<LeaseResponse> {
    return this.http.patch<LeaseResponse>(`${API_BASE_URL}/api/leases/${id}/renew`, request);
  }

  /** PATCH /api/leases/{id}/terminate — 200; sets endDate, frees the unit. */
  terminateLease(id: number, request: TerminateLeaseRequest): Observable<LeaseResponse> {
    return this.http.patch<LeaseResponse>(`${API_BASE_URL}/api/leases/${id}/terminate`, request);
  }
}
