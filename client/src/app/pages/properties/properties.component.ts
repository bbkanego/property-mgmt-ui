import { Component, inject, signal, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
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
import { PropertyService } from '../../services/property.service';
import { AuthService } from '../../services/auth.service';
import { PropertyCreateDialog, DIALOG_WIDTH } from '../../components/dialogs/dialogs.component';
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';
import { apiErrorMessage } from '../../utils/api';
import { labelize } from '../../utils/format';
import type { PropertyDetailResponse, PropertyResponse, PropertyStatus } from '../../models/api-types';

/**
 * Properties list (GET /api/properties — envelope unwrapped by the service).
 *
 * Deletes are guarded server-side: a property that still has units is
 * rejected with 409 ("delete its units first"). The server's message is
 * rendered so the user knows what to clean up.
 */
@Component({
  selector: 'app-properties',
  imports: [
    RouterLink,
    MatButton,
    MatCard,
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
    PagerComponent,
  ],
  templateUrl: './properties.component.html',
  styleUrl: './properties.component.scss',
})
export class PropertiesComponent {
  private readonly api = inject(PropertyService);
  private readonly dialogs = inject(MatDialog);
  private readonly router = inject(Router);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly properties = signal<PropertyResponse[]>([]);

  // ---- Client-side paging (the backend takes no page/size params) ----
  readonly page = signal(0);
  readonly propertiesInPage = computed(() => pageSlice(this.properties(), () => this.page()));

  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly tableColumns = ['name', 'address', 'units', 'status', 'actions'] as const;

  constructor() {
    this.reload();
  }

  reload(): void {
    this.api.list().subscribe({
      next: (items) => {
        this.properties.set(items);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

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

  /**
   * Opens the create-property dialog (it carries the initial units inline);
   * on success the user lands on the new property's detail page.
   */
  openNew(): void {
    const ref = this.dialogs.open(PropertyCreateDialog, { width: DIALOG_WIDTH });
    ref.afterClosed().subscribe((created: PropertyDetailResponse | undefined) => {
      if (created) {
        void this.router.navigate(['/properties', created.id]);
      }
    });
  }

  remove(property: PropertyResponse): void {
    this.api.remove(property.id).subscribe({
      next: () => {
        this.successMessage.set(`Deleted "${property.name}".`);
        this.reload();
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }
}
