import { Component, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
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
import { PropertyService } from '../../services/property.service';
import { OwnerService } from '../../services/owner.service';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';
import { formatAmount, labelize } from '../../utils/format';
import type {
  OwnerResponse,
  PropertyDetailResponse,
  PropertyStatus,
  UnitResponse,
  UnitStatus,
} from '../../models/api-types';
import { PropertyEditDialog, UnitAddDialog, DIALOG_WIDTH } from '../../components/dialogs/dialogs.component';
import { PagerComponent, pageSlice } from '../../components/pager/pager.component';

/**
 * Property detail page: edit the property and add units via dialogs.
 *
 * Unit status changes go through PATCH /api/units/{id}/status — OCCUPIED is
 * lease-driven on the server, so a 409 ("unit has no active lease" etc.) is
 * surfaced to the user instead of being hidden. Unit deletes are guarded
 * (lease history / applications / work orders → 409 with guidance); the
 * server message is rendered. Deleting this property navigates back to the
 * list. Status changes and deletes are inline (they are actions, not record
 * create/edit).
 */
@Component({
  selector: 'app-property-detail',
  imports: [
    MatButton,
    MatCard,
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
  templateUrl: './property-detail.component.html',
  styleUrl: './property-detail.component.scss',
})
export class PropertyDetailComponent {
  private readonly api = inject(PropertyService);
  private readonly ownersApi = inject(OwnerService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialogs = inject(MatDialog);

  /**
   * Role capabilities for template gating (server re-checks everything;
   * this is UX only). Public because the template reads it.
   */
  readonly auth = inject(AuthService);

  readonly propertyId = Number(this.route.snapshot.paramMap.get('id'));

  readonly property = signal<PropertyDetailResponse | null>(null);
  readonly units = signal<UnitResponse[]>([]);

  // ---- Client-side paging (the backend takes no page/size params) ----
  readonly page = signal(0);
  readonly unitsInPage = computed(() => pageSlice(this.units(), () => this.page()));
  readonly owners = signal<OwnerResponse[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  /** The actions column (Delete) exists only for roles that can write. */
  readonly tableColumns = computed<string[]>(() =>
    this.auth.canWrite()
      ? ['unitNumber', 'bedrooms', 'bathrooms', 'monthlyRent', 'status', 'actions']
      : ['unitNumber', 'bedrooms', 'bathrooms', 'monthlyRent', 'status'],
  );

  readonly propertyStatusOptions: PropertyStatus[] = ['active', 'maintenance', 'inactive'];
  readonly unitStatusOptions: UnitStatus[] = ['VACANT', 'OCCUPIED', 'MAINTENANCE'];

  // ---- Unit KPIs for the overview strip ----
  readonly totalUnits = computed(() => this.units().length);
  readonly occupiedUnits = computed(
    () => this.units().filter((u) => u.status === 'OCCUPIED').length,
  );
  readonly vacantUnits = computed(
    () => this.units().filter((u) => u.status === 'VACANT').length,
  );
  readonly maintenanceUnits = computed(
    () => this.units().filter((u) => u.status === 'MAINTENANCE').length,
  );

  /** Property status → full status-pill class list (base + variant). */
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

  /** Unit status → full status-pill class list (base + variant). */
  unitPillClass(status: UnitStatus): string {
    switch (status) {
      case 'OCCUPIED':
        return 'status-pill ok';
      case 'MAINTENANCE':
        return 'status-pill warn';
      default:
        return 'status-pill info'; // VACANT
    }
  }

  constructor() {
    this.ownersApi.list().subscribe({
      next: (items) => this.owners.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
    this.reload();
  }

  reload(): void {
    this.api.get(this.propertyId).subscribe({
      next: (property) => {
        this.property.set(property);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
    this.api.listUnits(this.propertyId).subscribe({
      next: (items) => {
        this.units.set(items);
        this.errorMessage.set(null);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  /** Opens the edit dialog; reloads on success. */
  openEdit(): void {
    const property = this.property();
    if (!property) return;
    const ref = this.dialogs.open(PropertyEditDialog, {
      width: DIALOG_WIDTH,
      data: { property, owners: this.owners() },
    });
    ref.afterClosed().subscribe((result) => {
      if (result) {
        this.successMessage.set('Property updated.');
        this.reload();
      }
    });
  }

  /** Opens the add-unit dialog; reloads on success. */
  openAddUnit(): void {
    const property = this.property();
    if (!property) return;
    const ref = this.dialogs.open(UnitAddDialog, {
      width: DIALOG_WIDTH,
      data: {
        propertyId: this.propertyId,
        propertyName: property.name,
      },
    });
    ref.afterClosed().subscribe((created) => {
      if (created) {
        this.successMessage.set(`Unit ${created.unitNumber} added.`);
        this.reload();
      }
    });
  }

  statusLabel(status: string): string {
    return labelize(status);
  }

  formatAmount(amount: number): string {
    return formatAmount(amount);
  }

  changeUnitStatus(unit: UnitResponse, status: UnitStatus | ''): void {
    if (!status) return;
    this.api.updateUnitStatus(unit.id, { status }).subscribe({
      next: (updated) => {
        const items = this.units().map((u) => (u.id === updated.id ? updated : u));
        this.units.set(items);
        this.successMessage.set(`Unit ${unit.unitNumber} is now ${status}.`);
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  removeUnit(unit: UnitResponse): void {
    this.api.removeUnit(unit.id).subscribe({
      next: () => {
        this.successMessage.set(`Deleted unit ${unit.unitNumber}.`);
        this.reload();
      },
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  removeProperty(): void {
    const property = this.property();
    if (!property) return;
    this.api.remove(this.propertyId).subscribe({
      next: () => {
        this.router.navigate(['/properties']);
      },
      // 409 with units present — the guard message is surfaced above.
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }
}
