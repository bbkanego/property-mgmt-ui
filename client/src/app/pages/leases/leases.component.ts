import { Component, inject, signal, computed } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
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
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';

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
    MatIconButton,
    MatCard,
    MatIcon,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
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

  // ---- Client-side paging (the backend takes no page/size params) ----
  readonly page = signal(0);
  readonly leasesInPage = computed(() => pageSlice(this.leases(), () => this.page()));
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

  // ---- KPIs (reflect the leases currently in view) ----
  readonly activeCount = computed(() => this.leases().filter((lease) => lease.active).length);
  readonly monthlyRent = computed(() =>
    this.leases().filter((lease) => lease.active).reduce((sum, lease) => sum + lease.rentAmount, 0),
  );
  readonly depositTotal = computed(() =>
    this.leases().filter((lease) => lease.active).reduce((sum, lease) => sum + lease.securityDeposit, 0),
  );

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
            `${this.formatDate(successor.startDate)}` +
            `${successor.endDate ? ` → ${this.formatDate(successor.endDate)}` : ' (open-ended)'}.`,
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
          `Lease #${closed.id} terminated` +
            `${closed.endDate ? ` on ${this.formatDate(closed.endDate)}` : ''} — ` +
            `unit ${closed.unitNumber} is vacant.`,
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

  /** "Jan 5, 2026 → Mar 31, 2027" style label; open-ended leases show their start. */
  termLabel(lease: LeaseResponse): string {
    const start = this.formatDate(lease.startDate);
    return lease.endDate === null ? `from ${start}` : `${start} → ${this.formatDate(lease.endDate)}`;
  }

  /** Full pill class list for a lease's status (bound via [class]). */
  leasePillClass(lease: LeaseResponse): string {
    return lease.active ? 'status-pill ok' : 'status-pill';
  }

  /** "Jan 15, 2026" style label for yyyy-mm-dd wire dates. */
  formatDate(iso: string): string {
    const date = new Date(`${iso}T00:00:00`);
    return isNaN(date.getTime())
      ? iso
      : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  tenantNames(lease: LeaseResponse): string {
    return lease.tenants.map((t) => t.name).join(', ');
  }
}
