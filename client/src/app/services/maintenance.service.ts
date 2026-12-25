import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config';
import { toParams } from '../utils/api';
import type {
  CreateExpenseRequest,
  CreateVendorRequest,
  CreateWorkOrderRequest,
  ExpenseResponse,
  UpdateVendorRequest,
  UpdateWorkOrderStatusRequest,
  VendorResponse,
  WorkOrderResponse,
} from '../models/api-types';

/**
 * Maintenance: vendors, work orders, expenses (11 operations).
 *
 * Work-order state machine (server-enforced; illegal moves → 409):
 *   OPEN         → IN_PROGRESS | COMPLETED | CANCELLED
 *   IN_PROGRESS  → COMPLETED | CANCELLED
 *   COMPLETED / CANCELLED are terminal — offer no transitions.
 * Completing stamps `completedAt` (an ISO instant, not a LocalDate).
 */
@Injectable({ providedIn: 'root' })
export class MaintenanceService {
  private readonly http = inject(HttpClient);

  // ---- vendors ----

  /** GET /api/vendors — plain array. */
  listVendors(): Observable<VendorResponse[]> {
    return this.http.get<VendorResponse[]>(`${API_BASE_URL}/api/vendors`);
  }

  /** POST /api/vendors — 201. */
  createVendor(request: CreateVendorRequest): Observable<VendorResponse> {
    return this.http.post<VendorResponse>(`${API_BASE_URL}/api/vendors`, request);
  }

  /** GET /api/vendors/{id} */
  getVendor(id: number): Observable<VendorResponse> {
    return this.http.get<VendorResponse>(`${API_BASE_URL}/api/vendors/${id}`);
  }

  /** PATCH /api/vendors/{id} */
  updateVendor(id: number, request: UpdateVendorRequest): Observable<VendorResponse> {
    return this.http.patch<VendorResponse>(`${API_BASE_URL}/api/vendors/${id}`, request);
  }

  // ---- work orders ----

  /** GET /api/work-orders — optional propertyId / status filters. */
  listWorkOrders(propertyId?: number, status?: string): Observable<WorkOrderResponse[]> {
    return this.http.get<WorkOrderResponse[]>(`${API_BASE_URL}/api/work-orders`, {
      params: toParams({ propertyId, status }),
    });
  }

  /** POST /api/work-orders — 201. */
  createWorkOrder(request: CreateWorkOrderRequest): Observable<WorkOrderResponse> {
    return this.http.post<WorkOrderResponse>(`${API_BASE_URL}/api/work-orders`, request);
  }

  /** GET /api/work-orders/{id} */
  getWorkOrder(id: number): Observable<WorkOrderResponse> {
    return this.http.get<WorkOrderResponse>(`${API_BASE_URL}/api/work-orders/${id}`);
  }

  /**
   * PATCH /api/work-orders/{id}/status — only legal transitions succeed;
   * anything else is a 409 with an explanatory message.
   */
  updateWorkOrderStatus(id: number, request: UpdateWorkOrderStatusRequest): Observable<WorkOrderResponse> {
    return this.http.patch<WorkOrderResponse>(
      `${API_BASE_URL}/api/work-orders/${id}/status`,
      request,
    );
  }

  // ---- expenses ----

  /** GET /api/expenses — optional workOrderId / vendorId filters. */
  listExpenses(workOrderId?: number, vendorId?: number): Observable<ExpenseResponse[]> {
    return this.http.get<ExpenseResponse[]>(`${API_BASE_URL}/api/expenses`, {
      params: toParams({ workOrderId, vendorId }),
    });
  }

  /** POST /api/expenses — 201. */
  createExpense(request: CreateExpenseRequest): Observable<ExpenseResponse> {
    return this.http.post<ExpenseResponse>(`${API_BASE_URL}/api/expenses`, request);
  }

  /** GET /api/expenses/{id} */
  getExpense(id: number): Observable<ExpenseResponse> {
    return this.http.get<ExpenseResponse>(`${API_BASE_URL}/api/expenses/${id}`);
  }
}
