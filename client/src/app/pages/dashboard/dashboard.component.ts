import { Component, inject, signal } from '@angular/core';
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

/**
 * Placeholder dashboard shown after sign-in.
 *
 * It demonstrates the OAuth/JWT provisioning end to end:
 *   - GET /api/me  — echoes the identity decoded from the bearer token.
 *   - GET /api/properties — a protected sample endpoint.
 * Both calls carry `Authorization: Bearer <token>` via the auth interceptor.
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
