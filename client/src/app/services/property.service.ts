import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '../config';
import type {
  CreatePropertyRequest,
  CreateUnitRequest,
  PropertyDetailResponse,
  PropertyResponse,
  UnitResponse,
  UpdatePropertyRequest,
  UpdateUnitStatusRequest,
} from '../models/api-types';

/**
 * Properties and units (9 operations).
 *
 * Wire quirks handled here so pages never see them:
 *   - `/api/properties` and `/api/properties/{id}/units` return envelopes
 *     (`{ properties: [...] }`, `{ units: [...] }`) — unwrapped below.
 *   - Deletes are guarded server-side: a property with units → 409, a unit
 *     with lease history / applications / work orders → 409. The error
 *     message explains what to delete first; render it (see utils/api).
 */
@Injectable({ providedIn: 'root' })
export class PropertyService {
  private readonly http = inject(HttpClient);

  // ---- properties ----

  /** GET /api/properties — envelope unwrapped. */
  list(): Observable<PropertyResponse[]> {
    return this.http
      .get<{ properties: PropertyResponse[] }>(`${API_BASE_URL}/api/properties`)
      .pipe(map((response) => response.properties));
  }

  /** POST /api/properties — 201, detail response (includes owners). */
  create(request: CreatePropertyRequest): Observable<PropertyDetailResponse> {
    return this.http.post<PropertyDetailResponse>(`${API_BASE_URL}/api/properties`, request);
  }

  /** GET /api/properties/{id} — detail response (includes owners). */
  get(id: number): Observable<PropertyDetailResponse> {
    return this.http.get<PropertyDetailResponse>(`${API_BASE_URL}/api/properties/${id}`);
  }

  /** PATCH /api/properties/{id} */
  update(id: number, request: UpdatePropertyRequest): Observable<PropertyDetailResponse> {
    return this.http.patch<PropertyDetailResponse>(
      `${API_BASE_URL}/api/properties/${id}`,
      request,
    );
  }

  /**
   * DELETE /api/properties/{id} — 204 on success.
   * 409 while the property still has units ("delete units first").
   */
  remove(id: number): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/api/properties/${id}`);
  }

  // ---- units ----

  /** GET /api/properties/{id}/units — envelope unwrapped. */
  listUnits(propertyId: number): Observable<UnitResponse[]> {
    return this.http
      .get<{ units: UnitResponse[] }>(`${API_BASE_URL}/api/properties/${propertyId}/units`)
      .pipe(map((response) => response.units));
  }

  /** POST /api/properties/{id}/units — 201. */
  createUnit(propertyId: number, request: CreateUnitRequest): Observable<UnitResponse> {
    return this.http.post<UnitResponse>(
      `${API_BASE_URL}/api/properties/${propertyId}/units`,
      request,
    );
  }

  /**
   * PATCH /api/units/{id}/status — VACANT | OCCUPIED | MAINTENANCE.
   * OCCUPIED is lease-driven on the server; a 409 means the lease state
   * disagrees — surface the message.
   */
  updateUnitStatus(unitId: number, request: UpdateUnitStatusRequest): Observable<UnitResponse> {
    return this.http.patch<UnitResponse>(
      `${API_BASE_URL}/api/units/${unitId}/status`,
      request,
    );
  }

  /**
   * DELETE /api/units/{id} — 204 on success.
   * 409 if the unit has lease history, applications, or work orders.
   */
  removeUnit(unitId: number): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/api/units/${unitId}`);
  }
}
