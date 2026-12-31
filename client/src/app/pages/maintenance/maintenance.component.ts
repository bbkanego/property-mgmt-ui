import { Component, inject, signal, computed } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatTabGroup, MatTab } from '@angular/material/tabs';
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
import { MaintenanceService } from '../../services/maintenance.service';
import { PropertyService } from '../../services/property.service';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';
import { formatAmount, labelize } from '../../utils/format';
import type {
  ExpenseResponse,
  PropertyResponse,
  VendorResponse,
  WorkOrderPriority,
  WorkOrderResponse,
  WorkOrderStatus,
} from '../../models/api-types';
import {
  WorkOrderDialog,
  ExpenseDialog,
  VendorDialog,
  DIALOG_WIDTH,
} from '../../components/dialogs/dialogs.component';
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';

/**
 * Server-enforced state machine (illegal moves → 409):
 *   OPEN         → IN_PROGRESS | COMPLETED | CANCELLED
 *   IN_PROGRESS  → COMPLETED | CANCELLED
 *   COMPLETED / CANCELLED are terminal — no transitions offered.
 */
const NEXT_STATES: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  OPEN: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * Maintenance: work orders, expenses, vendors — one tab per section inside
 * a single card.
 *
 * Creating any of the three record types happens in a dialog; status
 * transitions stay inline because they are state moves, not record edits.
 * Server rules reflected here:
 *   - Work-order status changes go through PATCH /{id}/status and the
 *     state machine above; the UI only offers legal transitions, and any
 *     409 (stale view) shows the server message.
 *   - Completing an order stamps completedAt as an ISO instant.
 *   - GET /api/work-orders accepts propertyId + status filters; expenses
 *     accept workOrderId + vendorId — both sent through to the server.
 */
@Component({
  selector: 'app-maintenance',
  imports: [
    MatButton,
    MatIconButton,
    MatCard,
    MatTabGroup,
    MatTab,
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
  templateUrl: './maintenance.component.html',
  styleUrl: './maintenance.component.scss',
})
export class MaintenanceComponent {
  private readonly api = inject(MaintenanceService);
  private readonly propertyApi = inject(PropertyService);
  private readonly dialogs = inject(MatDialog);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly vendors = signal<VendorResponse[]>([]);
  readonly workOrders = signal<WorkOrderResponse[]>([]);
  readonly expenses = signal<ExpenseResponse[]>([]);
  readonly properties = signal<PropertyResponse[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  /** The actions column (status transitions) exists only for roles that can write. */
  readonly workOrderColumns = computed<string[]>(() =>
    this.auth.canWrite()
      ? ['id', 'contract', 'title', 'status', 'priority', 'vendor', 'completed', 'actions']
      : ['id', 'contract', 'title', 'status', 'priority', 'vendor', 'completed'],
  );
  readonly expenseColumns = [
    'id',
    'vendor',
    'workOrder',
    'description',
    'amount',
    'expenseDate',
    'invoice',
  ] as const;
  readonly vendorColumns = ['name', 'email', 'phone'] as const;

  readonly statuses: WorkOrderStatus[] = ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

  /** Server filters for the work-order list. */
  readonly woPropertyFilter = signal<number | null>(null);
  readonly woStatusFilter = signal<WorkOrderStatus | null>(null);

  // ---- Client-side paging (the backend endpoints take no page/size params) ----
  /** One position per tab; the work-order filters reset it to 0. */
  readonly woPage = signal(0);
  readonly expensePage = signal(0);
  readonly vendorPage = signal(0);
  readonly workOrdersInPage = computed(() => pageSlice(this.workOrders(), () => this.woPage()));
  readonly expensesInPage = computed(() => pageSlice(this.expenses(), () => this.expensePage()));
  readonly vendorsInPage = computed(() => pageSlice(this.vendors(), () => this.vendorPage()));

  // ---- KPIs (reflect the work orders currently in view) ----
  readonly openCount = computed(() => this.workOrders().filter((order) => order.status === 'OPEN').length);
  readonly inProgressCount = computed(
    () => this.workOrders().filter((order) => order.status === 'IN_PROGRESS').length,
  );
  readonly expenseTotal = computed(() => this.expenses().reduce((sum, expense) => sum + expense.amount, 0));

  constructor() {
    this.reload();
    this.propertyApi.list().subscribe({
      next: (items) => this.properties.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  reload(): void {
    this.api
      .listWorkOrders(this.woPropertyFilter() ?? undefined, this.woStatusFilter() ?? undefined)
      .subscribe({
        next: (items) => {
          this.workOrders.set(items);
          this.errorMessage.set(null);
        },
        error: (err) => this.errorMessage.set(apiErrorMessage(err)),
      });
    this.api.listExpenses().subscribe({
      next: (items) => this.expenses.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
    this.api.listVendors().subscribe({
      next: (items) => this.vendors.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /** Opens the work-order dialog (cascades property → units inside). */
  openWorkOrder(): void {
    const ref = this.dialogs.open(WorkOrderDialog, {
      width: DIALOG_WIDTH,
      data: { properties: this.properties() },
    });
    ref.afterClosed().subscribe((created: WorkOrderResponse | undefined) => {
      if (created) {
        this.successMessage.set(`Work order #${created.id} reported.`);
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  /** Opens the expense dialog with the current vendor list + open work orders. */
  openExpense(): void {
    const ref = this.dialogs.open(ExpenseDialog, {
      width: DIALOG_WIDTH,
      data: {
        vendors: this.vendors(),
        workOrders: this.workOrders(),
      },
    });
    ref.afterClosed().subscribe((created: ExpenseResponse | undefined) => {
      if (created) {
        this.successMessage.set(`Expense #${created.id} recorded.`);
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  /** Opens the vendor dialog; no data needed. */
  openVendor(): void {
    const ref = this.dialogs.open(VendorDialog, { width: DIALOG_WIDTH });
    ref.afterClosed().subscribe((created: VendorResponse | undefined) => {
      if (created) {
        this.successMessage.set(`Vendor "${created.name}" added.`);
        this.errorMessage.set(null);
        this.reload();
      }
    });
  }

  /** Legal next states per the server-enforced machine; [] = terminal. */
  nextStates(status: WorkOrderStatus): WorkOrderStatus[] {
    return NEXT_STATES[status];
  }

  transitionLabel(target: WorkOrderStatus): string {
    return labelize(target);
  }

  transitionIcon(target: WorkOrderStatus): string {
    switch (target) {
      case 'IN_PROGRESS':
        return 'play_arrow';
      case 'COMPLETED':
        return 'task_alt';
      case 'CANCELLED':
        return 'cancel';
      default:
        return 'help';
    }
  }

  /** PATCH /{id}/status — stale views surface the server's 409 message. */
  transition(order: WorkOrderResponse, target: WorkOrderStatus): void {
    this.api.updateWorkOrderStatus(order.id, { status: target }).subscribe({
      next: (updated) => {
        const items = this.workOrders().map((o) => (o.id === updated.id ? updated : o));
        this.workOrders.set(items);
        this.successMessage.set(`Work order #${order.id} → ${labelize(target)}.`);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /** completedAt is an ISO instant — render as local date + time. */
  formatInstant(iso: string): string {
    return new Date(iso).toLocaleString();
  }

  /** "Jan 15, 2026" style label for yyyy-mm-dd wire dates. */
  formatDate(iso: string): string {
    const date = new Date(`${iso}T00:00:00`);
    return isNaN(date.getTime())
      ? iso
      : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /** Full pill class list for a work-order status (bound via [class]). */
  woStatusPillClass(status: WorkOrderStatus): string {
    switch (status) {
      case 'OPEN':
        return 'status-pill warn'; // reported, waiting to be picked up
      case 'IN_PROGRESS':
        return 'status-pill info'; // actively being worked on
      case 'COMPLETED':
        return 'status-pill ok';
      case 'CANCELLED':
        return 'status-pill'; // terminal, neutral
    }
  }

  /** HIGH priority reads as urgent; anything else stays neutral. */
  priorityPillClass(priority: WorkOrderPriority): string {
    return priority === 'HIGH' ? 'status-pill danger' : 'status-pill';
  }

  propertyLabel(property: PropertyResponse): string {
    return `#${property.id} — ${property.name}`;
  }

  labelize(value: string): string {
    return labelize(value);
  }

  formatAmount(amount: number): string {
    return formatAmount(amount);
  }
}
