import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '../config';
import { toParams } from '../utils/api';
import type {
  CreateDisbursementRequest,
  DisbursementResponse,
} from '../models/api-types';

/**
 * Owner payouts: disbursements (3 operations).
 *
 * Rules encoded here:
 *   - GET /api/disbursements returns an envelope ({ disbursements: [...] })
 *     — unwrapped below.
 *   - Creating one requires the ownerId to co-own the propertyId, otherwise
 *     the server rejects with 400 — surface the message.
 *   - Filter precedence: ownerId wins over propertyId when both are sent;
 *     the UI should offer one filter at a time.
 */
@Injectable({ providedIn: 'root' })
export class PayoutService {
  private readonly http = inject(HttpClient);

  /** GET /api/disbursements — envelope unwrapped. Optional ownerId / propertyId. */
  list(ownerId?: number, propertyId?: number): Observable<DisbursementResponse[]> {
    return this.http
      .get<{ disbursements: DisbursementResponse[] }>(`${API_BASE_URL}/api/disbursements`, {
        params: toParams({ ownerId, propertyId }),
      })
      .pipe(map((response) => response.disbursements));
  }

  /** POST /api/disbursements — 201. Owner must co-own the property. */
  create(request: CreateDisbursementRequest): Observable<DisbursementResponse> {
    return this.http.post<DisbursementResponse>(`${API_BASE_URL}/api/disbursements`, request);
  }

  /** GET /api/disbursements/{id} */
  get(id: number): Observable<DisbursementResponse> {
    return this.http.get<DisbursementResponse>(`${API_BASE_URL}/api/disbursements/${id}`);
  }
}
