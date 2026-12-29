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
import { LeasingService } from '../../services/leasing.service';
import { PropertyService } from '../../services/property.service';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';
import { formatAmount, labelize } from '../../utils/format';
import type {
  ApplicationApprovalResponse,
  ApplicationResponse,
  ApplicationStatus,
  PropertyResponse,
} from '../../models/api-types';
import { ApplicationDialog, DIALOG_WIDTH } from '../../components/dialogs/dialogs.component';

/**
 * Application pipeline (GET/POST /api/applications + transitions).
 *
 * Filing happens in a dialog. State machine (server-enforced):
 *   SUBMITTED → SCREENING → APPROVED | REJECTED | WITHDRAWN
 *   - APPROVED happens ONLY through the dedicated approve action, which
 *     materializes tenant + lease + deposit charge in one transaction.
 *   - Terminal applications cannot change at all (409); the UI offers no
 *     actions on them.
 *   - PATCH accepts SCREENING | REJECTED | WITHDRAWN only.
 *
 * Approval is blocked (409) when the unit is under maintenance or already
 * under lease — the server message is surfaced.
 */
@Component({
  selector: 'app-applications',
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
  ],
  templateUrl: './applications.component.html',
  styleUrl: './applications.component.scss',
})
export class ApplicationsComponent {
  private readonly api = inject(LeasingService);
  private readonly propertiesApi = inject(PropertyService);
  private readonly dialogs = inject(MatDialog);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly applications = signal<ApplicationResponse[]>([]);
  readonly properties = signal<PropertyResponse[]>([]);
  readonly statusFilter = signal<ApplicationStatus | ''>('');
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly lastApproval = signal<ApplicationApprovalResponse | null>(null);

  /**
   * The actions column only exists for roles that can review applications
   * (ADMIN / MANAGER — the server's PATCH/approve matrix). Applicant and
   * viewer get a read-only table without the empty column.
   */
  readonly tableColumns = computed<string[]>(() =>
    this.auth.canReviewApplications()
      ? ['id', 'unitNumber', 'applicant', 'status', 'actions']
      : ['id', 'unitNumber', 'applicant', 'status'],
  );

  readonly statusOptions: ApplicationStatus[] = [
    'SUBMITTED',
    'SCREENING',
    'APPROVED',
    'REJECTED',
    'WITHDRAWN',
  ];

  /** Client-side filter — GET /api/applications takes no query params. */
  readonly visible = computed(() => {
    const filter = this.statusFilter();
    return filter ? this.applications().filter((a) => a.status === filter) : this.applications();
  });

  constructor() {
    this.reload();
    this.propertiesApi.list().subscribe({
      next: (items) => this.properties.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  reload(): void {
    this.api.listApplications().subscribe({
      next: (items) => {
        this.applications.set(items);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /**
   * Opens the filing dialog; reloads on success. All properties are passed —
   * the dialog fetches each property's units up front and narrows both
   * selects to vacancies (properties without one are not filable).
   */
  openCreate(): void {
    const ref = this.dialogs.open(ApplicationDialog, {
      width: DIALOG_WIDTH,
      data: { properties: this.properties() },
    });
    ref.afterClosed().subscribe((created: ApplicationResponse | undefined) => {
      if (created) {
        this.successMessage.set(`Application #${created.id} filed for unit ${created.unitNumber}.`);
        this.reload();
      }
    });
  }

  statusLabel(status: string): string {
    return labelize(status);
  }

  /** Application status → full status-pill class list (base + variant). */
  statusPillClass(status: string): string {
    switch (status) {
      case 'APPROVED':
        return 'status-pill ok';
      case 'REJECTED':
        return 'status-pill danger';
      case 'SCREENING':
        return 'status-pill warn';
      case 'WITHDRAWN':
        return 'status-pill'; // neutral
      default:
        return 'status-pill info'; // SUBMITTED
    }
  }

  formatAmount(amount: number): string {
    return formatAmount(amount);
  }

  /** Only SUBMITTED applications can be moved into screening. */
  canScreen(application: ApplicationResponse): boolean {
    return application.status === 'SUBMITTED';
  }

  /** REJECTED / WITHDRAWN are legal PATCH targets while not terminal. */
  canRejectOrWithdraw(application: ApplicationResponse): boolean {
    return application.status === 'SUBMITTED' || application.status === 'SCREENING';
  }

  /** The dedicated approve action: tenant + lease materialize together. */
  canApprove(application: ApplicationResponse): boolean {
    return application.status === 'SUBMITTED' || application.status === 'SCREENING';
  }

  moveStatus(application: ApplicationResponse, status: ApplicationStatus): void {
    this.api.updateApplication(application.id, { status }).subscribe({
      next: (updated) => {
        const items = this.applications().map((a) => (a.id === updated.id ? updated : a));
        this.applications.set(items);
        this.successMessage.set(`Application #${application.id} → ${status}.`);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  approve(application: ApplicationResponse): void {
    this.api.approveApplication(application.id).subscribe({
      next: (result) => {
        // Show all three objects the approve transaction created.
        this.lastApproval.set(result);
        this.successMessage.set(
          `Application #${application.id} approved — tenant and lease created.`,
        );
        this.reload();
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }
}
