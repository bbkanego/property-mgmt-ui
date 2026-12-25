import { Component, computed, inject, signal } from '@angular/core';
import { MatCard } from '@angular/material/card';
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
import type { PropertyResponse } from '../../models/api-types';
import { apiErrorMessage } from '../../utils/api';
import { labelize } from '../../utils/format';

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
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly auth = inject(AuthService);
  private readonly properties = inject(PropertyService);

  readonly profile = signal<UserProfile | null>(null);
  readonly propertyList = signal<PropertyResponse[]>([]);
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
