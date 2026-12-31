import { Component, inject, signal, computed } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatSelect, MatOption } from '@angular/material/select';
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
import { PayoutService } from '../../services/payout.service';
import { OwnerService } from '../../services/owner.service';
import { PropertyService } from '../../services/property.service';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';
import { formatAmount } from '../../utils/format';
import type {
  OwnerResponse,
  PropertyResponse,
  DisbursementResponse,
} from '../../models/api-types';
import { DisbursementDialog, DIALOG_WIDTH } from '../../components/dialogs/dialogs.component';
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';

/**
 * Owner payouts.
 *
 * Server rules reflected here:
 *   - POST requires the owner to CO-OWN the property (400 otherwise). The
 *     dialog cascades: picking a property loads its owners from the detail
 *     response, so the picker only ever offers co-owners.
 *   - GET /api/disbursements returns an envelope — unwrapped by the service.
 *   - Filter precedence: ownerId wins over propertyId when both are sent;
 *     both filters are offered but the note explains the precedence.
 */
@Component({
  selector: 'app-payouts',
  imports: [
    MatButton,
    MatCard,
    MatFormField,
    MatLabel,
    MatSelect,
    MatOption,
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
  templateUrl: './payouts.component.html',
  styleUrl: './payouts.component.scss',
})
export class PayoutsComponent {
  private readonly api = inject(PayoutService);
  private readonly ownerApi = inject(OwnerService);
  private readonly propertyApi = inject(PropertyService);
  private readonly dialogs = inject(MatDialog);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly disbursements = signal<DisbursementResponse[]>([]);
  readonly owners = signal<OwnerResponse[]>([]);
  readonly properties = signal<PropertyResponse[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly disbursementColumns = [
    'id',
    'owner',
    'property',
    'amount',
    'period',
    'paidOn',
    'reference',
  ] as const;

  /** Filters — one at a time in practice; server: ownerId wins if both sent. */
  readonly filterOwnerId = signal<number | null>(null);
  readonly filterPropertyId = signal<number | null>(null);

  // ---- Client-side paging (the backend takes no page/size params) ----
  /** Either filter changes the result set, so both reset the page to 0. */
  readonly payoutPage = signal(0);
  readonly disbursementsInPage = computed(() =>
    pageSlice(this.disbursements(), () => this.payoutPage()),
  );

  // ---- KPIs (reflect the payouts currently in view) ----
  readonly paidTotal = computed(() => this.disbursements().reduce((sum, row) => sum + row.amount, 0));

  /** Most recent paidOn (yyyy-mm-dd strings sort lexicographically). */
  readonly latestPaidOn = computed<string | null>(() => {
    let latest: string | null = null;
    for (const row of this.disbursements()) {
      if (latest === null || row.paidOn > latest) {
        latest = row.paidOn;
      }
    }
    return latest;
  });

  constructor() {
    this.reload();
    this.ownerApi.list().subscribe({
      next: (items) => this.owners.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
    this.propertyApi.list().subscribe({
      next: (items) => this.properties.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  reload(): void {
    const ownerId = this.filterOwnerId();
    const propertyId = this.filterPropertyId();
    // Only one filter is sent — no reliance on server precedence.
    this.api.list(ownerId ?? undefined, ownerId === null ? propertyId ?? undefined : undefined)
      .subscribe({
        next: (items) => {
          this.disbursements.set(items);
          this.errorMessage.set(null);
        },
        error: (err) => this.errorMessage.set(apiErrorMessage(err)),
      });
  }

  /** Opens the disbursement dialog; reloads the list on success. */
  openCreate(): void {
    const ref = this.dialogs.open(DisbursementDialog, {
      width: DIALOG_WIDTH,
      data: {
        properties: this.properties(),
        owners: this.owners(),
      },
    });
    ref.afterClosed().subscribe((created) => {
      if (created) {
        this.successMessage.set(
          `Disbursement #${created.id} — ${formatAmount(created.amount)} to ${created.ownerName} ` +
            `for ${created.propertyName}.`,
        );
        this.reload();
      }
    });
  }

  /** "Jan 15, 2026" style label for yyyy-mm-dd wire dates. */
  formatDate(iso: string): string {
    const date = new Date(`${iso}T00:00:00`);
    return isNaN(date.getTime())
      ? iso
      : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /** Period display: "May 1 → Aug 31, 2026" or "one-off (no period)". */
  periodLabel(disbursement: DisbursementResponse): string {
    if (disbursement.periodStart && disbursement.periodEnd) {
      return `${this.formatDate(disbursement.periodStart)} → ${this.formatDate(disbursement.periodEnd)}`;
    }
    if (disbursement.periodStart) return `from ${this.formatDate(disbursement.periodStart)}`;
    if (disbursement.periodEnd) return `until ${this.formatDate(disbursement.periodEnd)}`;
    return '—';
  }

  /** Latest payment as a friendly label, or a dash when nothing is paid. */
  latestPaidLabel(): string {
    const latest = this.latestPaidOn();
    return latest === null ? '—' : this.formatDate(latest);
  }

  ownerLabel(owner: OwnerResponse): string {
    return `#${owner.id} — ${owner.name}`;
  }

  propertyLabel(property: PropertyResponse): string {
    return `#${property.id} — ${property.name}`;
  }

  formatAmount(amount: number): string {
    return formatAmount(amount);
  }
}
