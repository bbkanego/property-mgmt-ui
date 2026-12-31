import { Component, computed, inject, signal } from '@angular/core';
import { MatCard } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatCell,
  MatCellDef,
  MatRow,
  MatRowDef,
} from '@angular/material/table';
import { AuthService, type UserProfile } from '../../services/auth.service';
import { PropertyService } from '../../services/property.service';
import type { PropertyResponse, PropertyStatus } from '../../models/api-types';
import { apiErrorMessage } from '../../utils/api';
import { labelize } from '../../utils/format';
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';

/**
 * Dashboard shown after sign-in.
 *
 * Profile card: a friendly greeting built from the identity behind the
 * bearer token (GET /api/me) plus a role chip — no raw JWT internals.
 * Below it, the properties table (GET /api/properties, a protected
 * endpoint). Both calls carry `Authorization: Bearer <token>` via the
 * auth interceptor.
 */
@Component({
  selector: 'app-dashboard',
  imports: [
    MatCard,
    MatIcon,
    MatTable,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatCell,
    MatCellDef,
    MatRow,
    MatRowDef,
    PagerComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly auth = inject(AuthService);
  private readonly properties = inject(PropertyService);

  readonly profile = signal<UserProfile | null>(null);
  readonly propertyList = signal<PropertyResponse[]>([]);

  // ---- Client-side paging (the backend takes no page/size params) ----
  readonly page = signal(0);
  readonly propertyListInPage = computed(() => pageSlice(this.propertyList(), () => this.page()));
  readonly errorMessage = signal<string | null>(null);
  readonly tableColumns = ['name', 'address', 'units', 'status'] as const;

  /** Name to greet by: username, else email, else a neutral fallback. */
  readonly displayName = computed(() => {
    const p = this.profile();
    return p?.username ?? p?.email ?? 'there';
  });

  /**
   * Display label for the role chip (null until the profile resolves).
   * The auth service already fails closed to VIEWER on missing/unknown roles.
   */
  readonly roleLabel = computed(() => {
    const role = this.auth.userRole();
    return role === null ? null : labelize(role);
  });

  // ---- KPIs derived from the property list (GET /api/properties) ----

  /** Count of all properties in the portfolio. */
  readonly totalProperties = computed(() => this.propertyList().length);

  /** Sum of unit counts across every property. */
  readonly totalUnits = computed(() =>
    this.propertyList().reduce((sum, p) => sum + p.units, 0),
  );

  /** Properties currently in the 'active' state. */
  readonly activeProperties = computed(
    () => this.propertyList().filter((p) => p.status === 'active').length,
  );

  /** Properties needing attention (maintenance or inactive). */
  readonly attentionProperties = computed(
    () => this.propertyList().filter((p) => p.status !== 'active').length,
  );

  /** Capitalized label for a property status (template-safe wrapper). */
  statusLabel(status: PropertyStatus): string {
    return labelize(status);
  }

  /** Status → full status-pill class list (base + variant). */
  statusPillClass(status: PropertyStatus): string {
    switch (status) {
      case 'active':
        return 'status-pill ok';
      case 'maintenance':
        return 'status-pill warn';
      default:
        return 'status-pill danger';
    }
  }

  constructor() {
    // authGuard already verified the session before this page loaded.
    this.auth.me().subscribe({
      next: (profile) => this.profile.set(profile),
      error: (err) =>
        this.errorMessage.set(apiErrorMessage(err) || 'Could not load your profile.'),
    });

    this.properties.list().subscribe({
      next: (items) => this.propertyList.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

}
