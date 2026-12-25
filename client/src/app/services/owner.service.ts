import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config';
import type {
  CreateOwnerRequest,
  OwnerResponse,
  UpdateOwnerRequest,
} from '../models/api-types';

/**
 * Owner CRUD (4 operations).
 *
 * The spec's endpoint catalog omits owners, but the live server serves them;
 * properties reference owners via `ownerIds`, so the UI needs them.
 * There is no delete endpoint.
 */
@Injectable({ providedIn: 'root' })
export class OwnerService {
  private readonly http = inject(HttpClient);

  /** GET /api/owners — plain array (no envelope). */
  list(): Observable<OwnerResponse[]> {
    return this.http.get<OwnerResponse[]>(`${API_BASE_URL}/api/owners`);
  }

  /** POST /api/owners — 201. `name` is required server-side. */
  create(request: CreateOwnerRequest): Observable<OwnerResponse> {
    return this.http.post<OwnerResponse>(`${API_BASE_URL}/api/owners`, request);
  }

  /** GET /api/owners/{id} */
  get(id: number): Observable<OwnerResponse> {
    return this.http.get<OwnerResponse>(`${API_BASE_URL}/api/owners/${id}`);
  }

  /** PATCH /api/owners/{id} — all fields optional. */
  update(id: number, request: UpdateOwnerRequest): Observable<OwnerResponse> {
    return this.http.patch<OwnerResponse>(`${API_BASE_URL}/api/owners/${id}`, request);
  }
}
