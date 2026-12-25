import { Component, inject, signal, computed } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardTitle, MatCardContent } from '@angular/material/card';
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
import { LeasingService } from '../../services/leasing.service';
import { PropertyService } from '../../services/property.service';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';
import { formatAmount } from '../../utils/format';
import type {
  LeaseResponse,
  PropertyResponse,
  TenantResponse,
} from '../../models/api-types';
import {
  LeaseCreateDialog,
  LeaseRenewDialog,
  LeaseTerminateDialog,
  DIALOG_WIDTH,
} from '../../components/dialogs/dialogs.component';

/**
 * Lease contracts (GET/POST /api/leases + renew/terminate).
 *
 * Signing, renewing, and terminating all happen in dialogs. Renew requires
 * an ACTIVE lease and returns a NEW lease (201) that rolls rent and tenants
 * over; terminate requires ACTIVE too and frees the unit back to VACANT.
 * Overlapping leases on a unit are a 409 — the dialog surfaces the message.
 *
 * Direct signing needs tenants, and tenants only exist via approved
 * applications, so the picker is populated from the tenants already attached
 * to known leases (no tenant list endpoint). With none known, the opener is
 * disabled with guidance.
 */
@Component({
  selector: 'app-leases',
  imports: [
    MatButton,
    MatCard,
    MatCardTitle,
    MatCardContent,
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
  ],
  templateUrl: './leases.component.html',
  styleUrl: './leases.component.scss',
})
export class LeasesComponent {
  private readonly api = inject(LeasingService);
  private readonly propertiesApi = inject(PropertyService);
  private readonly dialogs = inject(MatDialog);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly leases = signal<LeaseResponse[]>([]);
  readonly properties = signal<PropertyResponse[]>([]);
  readonly lastRenewal = signal<LeaseResponse | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  /** The actions column (Renew/Terminate) exists only for roles that can write. */
  readonly tableColumns = computed<string[]>(() =>
    this.auth.canWrite()
      ? ['id', 'contract', 'term', 'rent', 'deposit', 'tenants', 'status', 'actions']
      : ['id', 'contract', 'term', 'rent', 'deposit', 'tenants', 'status'],
  );

  /**
   * Tenants known from existing leases, deduplicated by id. There is no
   * tenant list endpoint: tenants are materialized by approving applications,
   * so they surface here through the leases that carry them.
   */
  readonly knownTenants = computed(() => {
    const seen = new Map<number, TenantResponse>();
    for (const lease of this.leases()) {
      for (const tenant of lease.tenants) {
        if (!seen.has(tenant.id)) seen.set(tenant.id, tenant);
      }
    }
    return [...seen.values()];
  });

  constructor() {
    this.reload();
    this.propertiesApi.list().subscribe({
      next: (items) => this.properties.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  reload(): void {
    this.api.listLeases().subscribe({
      next: (items) => {
        this.leases.set(items);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /** Opens the signing dialog; disabled until at least one tenant exists. */
  openCreate(): void {
    if (this.knownTenants().length === 0) return;
    const ref = this.dialogs.open(LeaseCreateDialog, {
      width: DIALOG_WIDTH,
      data: {
        properties: this.properties(),
        knownTenants: this.knownTenants(),
      },
    });
    ref.afterClosed().subscribe((created: LeaseResponse | undefined) => {
      if (created) {
        this.successMessage.set(
          `Lease #${created.id} signed for ${created.propertyName} unit ${created.unitNumber}.`,
        );
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  /** Opens the renew dialog for an active lease. */
  openRenew(lease: LeaseResponse): void {
    const ref = this.dialogs.open(LeaseRenewDialog, { data: { lease }, width: DIALOG_WIDTH });
    ref.afterClosed().subscribe((successor: LeaseResponse | undefined) => {
      if (successor) {
        // 201: the response is the NEW lease row; the old one is closed.
        this.lastRenewal.set(successor);
        this.successMessage.set(
          `Lease #${lease.id} closed; successor lease #${successor.id} opens ` +
            `${successor.startDate}${successor.endDate ? ` → ${successor.endDate}` : ' (open-ended)'}.`,
        );
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  /** Opens the terminate dialog for an active lease. */
  openTerminate(lease: LeaseResponse): void {
    const ref = this.dialogs.open(LeaseTerminateDialog, { data: { lease }, width: DIALOG_WIDTH });
    ref.afterClosed().subscribe((closed: LeaseResponse | undefined) => {
      if (closed) {
        this.successMessage.set(
          `Lease #${closed.id} terminated at ${closed.endDate} — unit ${closed.unitNumber} is vacant.`,
        );
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  /** Only active leases can be renewed or terminated. */
  isActive(lease: LeaseResponse): boolean {
    return lease.active;
  }

  formatAmount(amount: number): string {
    return formatAmount(amount);
  }

  termLabel(lease: LeaseResponse): string {
    return lease.endDate === null ? 'open-ended' : `${lease.startDate} → ${lease.endDate}`;
  }

  tenantNames(lease: LeaseResponse): string {
    return lease.tenants.map((t) => t.name).join(', ');
  }
}
