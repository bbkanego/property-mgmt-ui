import { Component, inject, signal, computed } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatSelect, MatOption } from '@angular/material/select';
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
import { BillingService } from '../../services/billing.service';
import { LeasingService } from '../../services/leasing.service';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';
import { formatAmount, labelize } from '../../utils/format';
import type {
  ChargeFrequency,
  ChargeResponse,
  LeaseResponse,
  PaymentMethod,
  PaymentResponse,
} from '../../models/api-types';
import { ChargeDialog, PaymentDialog, DIALOG_WIDTH } from '../../components/dialogs/dialogs.component';
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';

/**
 * Billing: charges, payments, and the AR overdue scan.
 *
 * Charge creation and payment recording (with settlement picker) live in
 * dialogs — ChargeDialog closes with the created batch (POST /api/charges
 * answers an ARRAY: recurring frequencies fan out server-side, ONE_TIME +
 * occurrences > 1 is a 400) and PaymentDialog with the PaymentResponse.
 * Only OPEN charges can be voided inline (PAID/VOID → 409, message shows).
 * Payment filters: chargeId wins over leaseId server-side; this UI only
 * ever sends leaseId.
 */
@Component({
  selector: 'app-billing',
  imports: [
    MatButton,
    MatIconButton,
    MatCard,
    MatFormField,
    MatLabel,
    MatSelect,
    MatOption,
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
  templateUrl: './billing.component.html',
  styleUrl: './billing.component.scss',
})
export class BillingComponent {
  private readonly api = inject(BillingService);
  private readonly leasingApi = inject(LeasingService);
  private readonly dialogs = inject(MatDialog);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly charges = signal<ChargeResponse[]>([]);
  readonly overdueCharges = signal<ChargeResponse[]>([]);
  readonly payments = signal<PaymentResponse[]>([]);
  readonly leases = signal<LeaseResponse[]>([]);
  readonly showOverdue = signal(false);
  readonly chargeLeaseFilter = signal<number | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly lastSettlement = signal<PaymentResponse | null>(null);
  /** The actions column (Void) exists only for roles that can write. */
  readonly chargeColumns = computed<string[]>(() =>
    this.auth.canWrite()
      ? ['id', 'contract', 'description', 'amount', 'dueDate', 'frequency', 'status', 'actions']
      : ['id', 'contract', 'description', 'amount', 'dueDate', 'frequency', 'status'],
  );
  readonly paymentColumns = ['id', 'contract', 'amount', 'paidOn', 'method', 'settled'] as const;

  // ---- Client-side paging (the backend endpoints take no page/size params) ----
  /** The charges card shares ONE position between the overdue and the normal
   *  view — only one table is on screen at a time. Filters reset it to 0. */
  readonly chargePage = signal(0);
  readonly paymentPage = signal(0);
  readonly chargesInTotal = computed(() =>
    this.showOverdue() ? this.overdueCharges().length : this.charges().length,
  );
  readonly chargesInPage = computed(() =>
    pageSlice(this.showOverdue() ? this.overdueCharges() : this.charges(), () => this.chargePage()),
  );
  readonly paymentsInPage = computed(() => pageSlice(this.payments(), () => this.paymentPage()));

  // ---- KPIs (reflect the charges currently in view) ----
  readonly openCount = computed(() => this.charges().filter((c) => c.status === 'OPEN').length);
  readonly openTotal = computed(() =>
    this.charges().filter((c) => c.status === 'OPEN').reduce((sum, c) => sum + c.amount, 0),
  );
  readonly overdueCount = computed(() => this.charges().filter((c) => c.overdue).length);
  readonly collectedTotal = computed(() =>
    this.payments().reduce((sum, p) => sum + p.amount, 0),
  );
  readonly leaseCount = computed(() => new Set(this.charges().map((c) => c.leaseId)).size);

  constructor() {
    this.reload();
    this.leasingApi.listLeases().subscribe({
      next: (items) => this.leases.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  reload(): void {
    const leaseId = this.chargeLeaseFilter();
    this.api.listCharges(leaseId ?? undefined).subscribe({
      next: (items) => {
        this.charges.set(items);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
    this.api.listPayments().subscribe({
      next: (items) => this.payments.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /** Opens the charge dialog; reloads on success (201 carries an array). */
  openCharge(): void {
    const ref = this.dialogs.open(ChargeDialog, { data: { leases: this.leases() }, width: DIALOG_WIDTH });
    ref.afterClosed().subscribe((created: ChargeResponse[] | undefined) => {
      if (created && created.length > 0) {
        this.successMessage.set(
          `Created ${created.length} charge${created.length === 1 ? '' : 's'} (#${created[0].id}` +
            `${created.length > 1 ? `–#${created[created.length - 1].id}` : ''}).`,
        );
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  /** Opens the payment dialog (settlement picker included). */
  openPayment(): void {
    const ref = this.dialogs.open(PaymentDialog, {
      width: DIALOG_WIDTH,
      data: {
        charges: this.charges(),
        leases: this.leases(),
      },
    });
    ref.afterClosed().subscribe((payment: PaymentResponse | undefined) => {
      if (payment) {
        // Settled charges flip to PAID atomically — refetch to show truth.
        this.lastSettlement.set(payment);
        this.successMessage.set(
          `Payment #${payment.id} recorded` +
            (payment.settledChargeIds.length > 0
              ? ` — settled charges #${payment.settledChargeIds.join(', #')}.`
              : '.'),
        );
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  toggleOverdue(): void {
    const showing = this.showOverdue();
    this.showOverdue.set(!showing);
    this.chargePage.set(0);
    if (!showing) {
      this.api.listOverdueCharges().subscribe({
        next: (items) => {
          this.overdueCharges.set(items);
          this.errorMessage.set(null);
        },
        error: (err) => this.errorMessage.set(apiErrorMessage(err)),
      });
    }
  }

  /** Only OPEN charges can be voided; PAID/VOID conflict on the server. */
  canVoid(charge: ChargeResponse): boolean {
    return charge.status === 'OPEN';
  }

  voidCharge(charge: ChargeResponse): void {
    this.api.voidCharge(charge.id).subscribe({
      next: (updated) => {
        const items = this.charges().map((c) => (c.id === updated.id ? updated : c));
        this.charges.set(items);
        this.successMessage.set(`Charge #${charge.id} voided.`);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /** Full pill class list for a charge's status (bound via [class]). */
  chargePillClass(charge: ChargeResponse): string {
    if (charge.overdue) return 'status-pill danger';
    return charge.status === 'PAID'
      ? 'status-pill ok'
      : charge.status === 'OPEN'
        ? 'status-pill warn'
        : 'status-pill';
  }

  /** "Jan 15, 2026" style label for yyyy-mm-dd wire dates. */
  formatDate(iso: string): string {
    const date = new Date(`${iso}T00:00:00`);
    return isNaN(date.getTime())
      ? iso
      : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /** "Bank transfer" style label for payment methods. */
  paymentMethodLabel(method: PaymentMethod): string {
    const labels: Record<PaymentMethod, string> = {
      CASH: 'Cash',
      CARD: 'Card',
      CHECK: 'Check',
      BANK_TRANSFER: 'Bank transfer',
      ONLINE: 'Online',
    };
    return labels[method];
  }

  /** "One-time" / "Monthly" style label for charge frequencies. */
  frequencyLabel(frequency: ChargeFrequency): string {
    const labels: Record<ChargeFrequency, string> = {
      ONE_TIME: 'One-time',
      MONTHLY: 'Monthly',
      QUARTERLY: 'Quarterly',
      ANNUAL: 'Annual',
    };
    return labels[frequency];
  }

  /** Look up a lease for payment rows; undefined if it's not loaded. */
  leaseFor(leaseId: number): LeaseResponse | undefined {
    return this.leases().find((lease) => lease.id === leaseId);
  }

  leaseLabel(lease: LeaseResponse): string {
    return `#${lease.id} — ${lease.propertyName} unit ${lease.unitNumber}`;
  }

  labelize(value: string): string {
    return labelize(value);
  }

  formatAmount(amount: number): string {
    return formatAmount(amount);
  }
}
