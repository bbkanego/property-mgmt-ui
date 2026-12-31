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
import { OwnerService } from '../../services/owner.service';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';
import type { OwnerResponse } from '../../models/api-types';
import { OwnerDialog, DIALOG_WIDTH } from '../../components/dialogs/dialogs.component';
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';

/**
 * Owners page: list with create/edit handled in a dialog.
 *
 * Properties reference owners via `ownerIds`, so owners are onboarded here
 * first. The server has no delete endpoint for owners — the UI offers none.
 */
@Component({
  selector: 'app-owners',
  imports: [MatButton, MatIconButton, MatCard, MatIcon,
    MatMenu, MatMenuItem, MatMenuTrigger,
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
  templateUrl: './owners.component.html',
  styleUrl: './owners.component.scss',
})
export class OwnersComponent {
  private readonly ownersApi = inject(OwnerService);
  private readonly dialogs = inject(MatDialog);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly owners = signal<OwnerResponse[]>([]);

  // ---- Client-side paging (the backend takes no page/size params) ----
  readonly page = signal(0);
  readonly ownersInPage = computed(() => pageSlice(this.owners(), () => this.page()));
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  /** The actions column (Edit) exists only for roles that can write. */
  readonly tableColumns = computed<string[]>(() =>
    this.auth.canWrite() ? ['id', 'name', 'email', 'phone', 'actions'] : ['id', 'name', 'email', 'phone'],
  );

  constructor() {
    this.reload();
  }

  reload(): void {
    this.ownersApi.list().subscribe({
      next: (items) => {
        this.owners.set(items);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /** Opens the owner dialog in create mode. */
  openCreate(): void {
    const ref = this.dialogs.open(OwnerDialog, { width: DIALOG_WIDTH });
    ref.afterClosed().subscribe((result) => {
      if (result) {
        this.successMessage.set('Owner created.');
        this.reload();
      }
    });
  }

  /** Opens the owner dialog pre-filled for editing. */
  openEdit(owner: OwnerResponse): void {
    const ref = this.dialogs.open(OwnerDialog, { data: { owner }, width: DIALOG_WIDTH });
    ref.afterClosed().subscribe((result) => {
      if (result) {
        this.successMessage.set(`Owner #${owner.id} updated.`);
        this.reload();
      }
    });
  }
}
