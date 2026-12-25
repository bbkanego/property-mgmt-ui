import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config';
import { toParams } from '../utils/api';
import type {
  ChargeResponse,
  CreateChargeRequest,
  CreatePaymentRequest,
  PaymentResponse,
} from '../models/api-types';

/**
 * Billing: charges and payments (8 operations).
 *
 * Wire quirks and rules handled/encoded here:
 *   - POST /api/charges returns ChargeResponse[] — recurring charges create
 *     a whole batch in one call. ONE_TIME + occurrences > 1 → 400.
 *   - GET /api/payments filters: `chargeId` wins over `leaseId` when both
 *     are sent (precedence is server-side; the UI should not send both).
 *   - Payment settlement: `chargeIds` must belong to the payment's lease and
 *     still be OPEN (else 409), and the amount must be >= the sum of those
 *     charges (shortfall → 400 invalid_request; overpayment = credit).
 *     After settling, refetch charges — they flip to PAID atomically.
 *     The response reports `settledChargeIds`.
 */
@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);

  // ---- charges ----

  /** GET /api/charges — optional leaseId filter. */
  listCharges(leaseId?: number): Observable<ChargeResponse[]> {
    return this.http.get<ChargeResponse[]>(`${API_BASE_URL}/api/charges`, {
      params: toParams({ leaseId }),
    });
  }

  /** GET /api/charges/overdue — server-computed overdue flag. */
  listOverdueCharges(): Observable<ChargeResponse[]> {
    return this.http.get<ChargeResponse[]>(`${API_BASE_URL}/api/charges/overdue`);
  }

  /** GET /api/charges/{id} */
  getCharge(id: number): Observable<ChargeResponse> {
    return this.http.get<ChargeResponse>(`${API_BASE_URL}/api/charges/${id}`);
  }

  /**
   * POST /api/charges — 201 with an ARRAY: one row for ONE_TIME, a batch
   * for recurring (frequency + occurrences, max 120).
   */
  createCharge(request: CreateChargeRequest): Observable<ChargeResponse[]> {
    return this.http.post<ChargeResponse[]>(`${API_BASE_URL}/api/charges`, request);
  }

  /** PATCH /api/charges/{id}/void — status becomes VOID. */
  voidCharge(id: number): Observable<ChargeResponse> {
    return this.http.patch<ChargeResponse>(`${API_BASE_URL}/api/charges/${id}/void`, null);
  }

  // ---- payments ----

  /**
   * GET /api/payments — optional leaseId / chargeId filters.
   * If both are given the server lets chargeId win; prefer sending one.
   */
  listPayments(leaseId?: number, chargeId?: number): Observable<PaymentResponse[]> {
    return this.http.get<PaymentResponse[]>(`${API_BASE_URL}/api/payments`, {
      params: toParams({ leaseId, chargeId }),
    });
  }

  /** POST /api/payments — 201. See settlement rules in the class comment. */
  createPayment(request: CreatePaymentRequest): Observable<PaymentResponse> {
    return this.http.post<PaymentResponse>(`${API_BASE_URL}/api/payments`, request);
  }

  /** GET /api/payments/{id} */
  getPayment(id: number): Observable<PaymentResponse> {
    return this.http.get<PaymentResponse>(`${API_BASE_URL}/api/payments/${id}`);
  }
}
