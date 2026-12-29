import { Component, inject, signal, computed } from '@angular/core';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  FormArray,
  Validators,
  ReactiveFormsModule,
} from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  MatDialogModule,
} from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel, MatHint, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect, MatOption } from '@angular/material/select';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatIcon } from '@angular/material/icon';
import {
  MatDatepicker,
  MatDatepickerToggle,
  MatDatepickerInput,
} from '@angular/material/datepicker';
import { forkJoin } from 'rxjs';
import { OwnerService } from '../../services/owner.service';
import { PropertyService } from '../../services/property.service';
import { BillingService } from '../../services/billing.service';
import { MaintenanceService } from '../../services/maintenance.service';
import { LeasingService } from '../../services/leasing.service';
import { PayoutService } from '../../services/payout.service';
import { apiErrorMessage } from '../../utils/api';
import { formatAmount, labelize } from '../../utils/format';
import type {
  OwnerResponse,
  PropertyResponse,
  PropertyDetailResponse,
  UnitResponse,
  TenantResponse,
  VendorResponse,
  ChargeResponse,
  ChargeFrequency,
  PaymentMethod,
  LeaseResponse,
  WorkOrderResponse,
  CreateOwnerRequest,
  UpdateOwnerRequest,
  UpdatePropertyRequest,
  CreateUnitRequest,
  CreateWorkOrderRequest,
  CreateExpenseRequest,
  CreateVendorRequest,
  CreateChargeRequest,
  CreatePaymentRequest,
  CreateApplicationRequest,
  CreateLeaseRequest,
  RenewLeaseRequest,
  CreateDisbursementRequest,
  CreatePropertyRequest,
  InitialUnit,
  PropertyStatus,
  UnitStatus,
} from '../../models/api-types';

/**
 * Dialog components for record create/edit flows.
 *
 * Each dialog owns its form and any cascades (loads dependent lists itself
 * when the parent select changes), calls the service, closes with the result
 * on success, or shows the server error inline. Pages open dialogs via
 * MatDialog, reload their data and set a successMessage after close.
 *
 * Wire shapes follow `models/api-types.ts` exactly — numeric IDs, uppercase
 * enums (except property status, which is lowercase), dates as yyyy-mm-dd.
 */

/** Serialize a Date to the wire's yyyy-mm-dd LocalDate string. */
function wireDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Normalize a numeric form-control value for the wire. `type="number"`
 * inputs write strings (and '' when cleared), so parse rather than pass
 * through; empty/invalid reads as "not provided".
 */
function wireNumber(value: number | string | null): number | undefined {
  if (value === null || value === '') return undefined;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return isNaN(n) ? undefined : n;
}

/**
 * Comfortable width (px) shared by every dialog: Material's default ~480px
 * makes multi-field forms feel cramped, so all open() call sites pass this.
 */
// Material 22 types MatDialogConfig.width as a CSS string (numbers only work
// for minWidth/maxWidth). The pane cap is raised in styles.scss so this
// actually renders at 720px.
export const DIALOG_WIDTH = '720px';

function propertyLabel(property: PropertyResponse): string {
  const address = property.address ?? '';
  return address ? `${property.name} — ${address}` : property.name;
}

function leaseLabel(lease: LeaseResponse): string {
  const tenants = lease.tenants.map((t) => t.name).join(', ');
  return `${lease.propertyName} · ${lease.unitNumber}${tenants ? ` (${tenants})` : ''}`;
}

// ---------------------------------------------------------------------------
// Owner dialog (create + edit)
// ---------------------------------------------------------------------------

export interface OwnerDialogData {
  owner?: OwnerResponse;
}

@Component({
  selector: 'owner-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
  ],
  template: `
    <h2 mat-dialog-title>{{ isEdit() ? 'Edit owner' : 'New owner' }}</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Email</mat-label>
          <input matInput formControlName="email" type="email" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Phone</mat-label>
          <input matInput formControlName="phone" />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        {{ isEdit() ? 'Save' : 'Create' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class OwnerDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data: OwnerDialogData =
    inject<OwnerDialogData>(MAT_DIALOG_DATA, { optional: true }) ?? {};
  private readonly ref = inject(MatDialogRef<OwnerDialog>);
  private readonly owners = inject(OwnerService);

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    email: [''],
    phone: [''],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly isEdit = computed(() => this.data.owner !== undefined);

  constructor() {
    const owner = this.data.owner;
    if (owner) {
      this.form.setValue({
        name: owner.name,
        email: owner.email,
        phone: owner.phone,
      });
    }
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const owner = this.data.owner;
    const request: CreateOwnerRequest = {
      name: this.form.controls.name.value.trim(),
      email: this.form.controls.email.value.trim() || undefined,
      phone: this.form.controls.phone.value.trim() || undefined,
    };
    const call = owner
      ? this.owners.update(owner.id, request as UpdateOwnerRequest)
      : this.owners.create(request);
    call.subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Property create dialog — POST /api/properties with NESTED initial units
// (replaces the former /properties/new page; owners are loaded here)
// ---------------------------------------------------------------------------

/** One row of the initial-units FormArray. */
type UnitGroup = FormGroup<{
  unitNumber: FormControl<string>;
  bedrooms: FormControl<number | null>;
  bathrooms: FormControl<number | null>;
  monthlyRent: FormControl<number | null>;
  /** `''` = "use server default"; the control itself can also be null. */
  status: FormControl<UnitStatus | '' | null>;
}>;

@Component({
  selector: 'property-create-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatIcon,
  ],
  template: `
    <h2 mat-dialog-title>New property</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="propertyForm" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Address</mat-label>
          <input matInput formControlName="address" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Status</mat-label>
          <mat-select formControlName="status">
            @for (status of propertyStatusOptions; track status) {
              <mat-option [value]="status">{{ statusLabel(status) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Owners (optional)</mat-label>
          <mat-select formControlName="ownerIds" multiple>
            @for (owner of owners(); track owner.id) {
              <mat-option [value]="owner.id">{{ owner.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <h3 class="units-heading">
          Initial units
          <button type="button" mat-button (click)="addUnit()">
            <mat-icon>add</mat-icon>
            Add unit
          </button>
        </h3>

        @for (group of units.controls; track $index) {
          <div class="unit-row" [formGroup]="group">
            <mat-form-field>
              <mat-label>Unit #</mat-label>
              <input matInput formControlName="unitNumber" />
            </mat-form-field>
            <mat-form-field class="narrow">
              <mat-label>Bedrooms</mat-label>
              <input matInput type="number" formControlName="bedrooms" />
            </mat-form-field>
            <mat-form-field class="narrow">
              <mat-label>Bathrooms</mat-label>
              <input matInput type="number" formControlName="bathrooms" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Monthly rent</mat-label>
              <input matInput type="number" formControlName="monthlyRent" />
            </mat-form-field>
            <mat-form-field class="narrow">
              <mat-label>Status</mat-label>
              <mat-select formControlName="status">
                <mat-option value="">(default)</mat-option>
                @for (status of unitStatusOptions; track status) {
                  <mat-option [value]="status">{{ statusLabel(status) }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            @if (units.length > 1) {
              <button type="button" mat-button class="warn" (click)="removeUnit($index)">
                <mat-icon>remove</mat-icon>
              </button>
            }
          </div>
        }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button
        mat-flat-button
        color="primary"
        (click)="submit()"
        [disabled]="propertyForm.invalid || units.invalid || submitting()"
      >
        Create property
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .units-heading {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        font-size: 1rem;
        margin: 0.5rem 0 0.25rem;
      }
      .unit-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        align-items: center;
        margin-bottom: 0.25rem;
      }
      .unit-row .narrow {
        max-width: 130px;
      }
      button.warn {
        color: var(--mat-sys-error);
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class PropertyCreateDialog {
  private readonly fb = inject(FormBuilder);
  private readonly ref = inject(MatDialogRef<PropertyCreateDialog>);
  private readonly api = inject(PropertyService);
  private readonly ownersApi = inject(OwnerService);

  /** Owners onboarded so far — the dialog loads them itself. */
  readonly owners = signal<OwnerResponse[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly propertyForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    address: ['', Validators.required],
    status: this.fb.control<PropertyStatus>('active'),
    ownerIds: this.fb.control<number[]>([]),
  });

  readonly units = this.fb.array<UnitGroup>([]);

  readonly propertyStatusOptions: PropertyStatus[] = ['active', 'maintenance', 'inactive'];
  readonly unitStatusOptions: UnitStatus[] = ['VACANT', 'MAINTENANCE'];

  constructor() {
    this.ownersApi.list().subscribe({
      next: (items) => this.owners.set(items),
      error: (err) => this.errorMessage.set(apiErrorMessage(err)),
    });
  }

  statusLabel(status: string): string {
    return labelize(status);
  }

  private createUnit(): UnitGroup {
    return this.fb.nonNullable.group({
      unitNumber: ['', Validators.required],
      bedrooms: this.fb.control<number | null>(null),
      bathrooms: this.fb.control<number | null>(null),
      monthlyRent: this.fb.control<number | null>(null, [Validators.required, Validators.min(0)]),
      status: this.fb.control<UnitStatus | ''>(''),
    });
  }

  addUnit(): void {
    this.units.push(this.createUnit());
  }

  removeUnit(index: number): void {
    this.units.removeAt(index);
  }

  submit(): void {
    this.propertyForm.markAllAsTouched();
    this.units.markAllAsTouched();
    if (this.propertyForm.invalid || this.units.invalid) {
      this.errorMessage.set('Please fix the highlighted fields.');
      return;
    }

    this.submitting.set(true);
    const value = this.propertyForm.getRawValue();
    const request: CreatePropertyRequest = {
      name: value.name.trim(),
      address: value.address.trim(),
      ...(value.status ? { status: value.status } : {}),
      ownerIds: value.ownerIds && value.ownerIds.length > 0 ? value.ownerIds : undefined,
      units: this.units.controls.map((group): InitialUnit => {
        const unit = group.getRawValue();
        return {
          unitNumber: unit.unitNumber.trim(),
          bedrooms: unit.bedrooms ?? undefined,
          bathrooms: unit.bathrooms ?? undefined,
          // Required by the server; the control's validator guarantees it.
          monthlyRent: unit.monthlyRent!,
          ...(unit.status ? { status: unit.status } : {}),
        };
      }),
    };

    this.api.create(request).subscribe({
      next: (property) => {
        this.submitting.set(false);
        this.ref.close(property);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMessage.set(apiErrorMessage(err));
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Property edit dialog
// ---------------------------------------------------------------------------

export interface PropertyEditDialogData {
  property: PropertyDetailResponse;
  /** All known owners — the picker offers current co-owners plus others. */
  owners: OwnerResponse[];
}

@Component({
  selector: 'property-edit-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
  ],
  template: `
    <h2 mat-dialog-title>Edit property</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Address</mat-label>
          <input matInput formControlName="address" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Status</mat-label>
          <mat-select formControlName="status">
            <mat-option value="active">Active</mat-option>
            <mat-option value="maintenance">Maintenance</mat-option>
            <mat-option value="inactive">Inactive</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Owners</mat-label>
          <mat-select formControlName="ownerIds" multiple>
            @for (owner of owners(); track owner.id) {
              <mat-option [value]="owner.id">{{ owner.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Save
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class PropertyEditDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<PropertyEditDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PropertyEditDialog>);
  private readonly propertyService = inject(PropertyService);

  readonly owners = signal(this.data.owners);

  readonly form = this.fb.nonNullable.group({
    name: [this.data.property.name, Validators.required],
    address: [this.data.property.address ?? ''],
    status: ['active' as 'active' | 'maintenance' | 'inactive'],
    ownerIds: this.fb.control<number[]>(
      this.data.property.owners.map((owner) => owner.id),
    ),
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  constructor() {
    this.form.patchValue({ status: this.data.property.status });
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: UpdatePropertyRequest = {
      name: this.form.controls.name.value.trim(),
      address: this.form.controls.address.value.trim() || undefined,
      status: this.form.controls.status.value,
      ownerIds: this.form.controls.ownerIds.value ?? undefined,
    };
    this.propertyService.update(this.data.property.id, request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Unit add dialog (opens from a property)
// ---------------------------------------------------------------------------

export interface UnitAddDialogData {
  propertyId: number;
  propertyName: string;
}

@Component({
  selector: 'unit-add-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
  ],
  template: `
    <h2 mat-dialog-title>Add a unit to {{ propertyName }}</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Unit number</mat-label>
          <input matInput formControlName="unitNumber" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Bedrooms</mat-label>
          <input matInput formControlName="bedrooms" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Bathrooms</mat-label>
          <input matInput formControlName="bathrooms" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Monthly rent</mat-label>
          <input matInput formControlName="monthlyRent" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Status</mat-label>
          <mat-select formControlName="status">
            <mat-option value="VACANT">Vacant</mat-option>
            <mat-option value="OCCUPIED">Occupied</mat-option>
            <mat-option value="MAINTENANCE">Maintenance</mat-option>
          </mat-select>
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Add unit
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class UnitAddDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<UnitAddDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<UnitAddDialog>);
  private readonly propertyService = inject(PropertyService);

  readonly propertyName = this.data.propertyName;

  readonly form = this.fb.group({
    unitNumber: ['', Validators.required],
    bedrooms: [null as number | null],
    bathrooms: [null as number | null],
    monthlyRent: ['', Validators.required],
    status: ['VACANT' as 'VACANT' | 'OCCUPIED' | 'MAINTENANCE'],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateUnitRequest = {
      propertyId: this.data.propertyId,
      unitNumber: this.form.controls.unitNumber.value!.trim(),
      bedrooms: this.form.controls.bedrooms.value ?? undefined,
      bathrooms: this.form.controls.bathrooms.value ?? undefined,
      monthlyRent: parseFloat(this.form.controls.monthlyRent.value!),
      status: this.form.controls.status.value ?? undefined,
    };
    this.propertyService.createUnit(this.data.propertyId, request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Work order dialog
// ---------------------------------------------------------------------------

export interface WorkOrderDialogData {
  properties: PropertyResponse[];
}

@Component({
  selector: 'work-order-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
  ],
  template: `
    <h2 mat-dialog-title>Report a work order</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Property</mat-label>
          <mat-select formControlName="propertyId" (selectionChange)="onPropertyChange()">
            @for (property of properties(); track property.id) {
              <mat-option [value]="property.id">{{ propertyLabel(property) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Unit (optional)</mat-label>
          <mat-select formControlName="unitId">
            <mat-option [value]="null">Whole property</mat-option>
            @for (unit of unitsForSelectedProperty(); track unit.id) {
              <mat-option [value]="unit.id">{{ unit.unitNumber }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Title</mat-label>
          <input matInput formControlName="title" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Description (optional)</mat-label>
          <textarea matInput formControlName="description" rows="3"></textarea>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Priority (optional)</mat-label>
          <mat-select formControlName="priority">
            <mat-option [value]="null">Not set</mat-option>
            <mat-option value="LOW">Low</mat-option>
            <mat-option value="MEDIUM">Medium</mat-option>
            <mat-option value="HIGH">High</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Vendor (optional)</mat-label>
          <mat-select formControlName="vendorId">
            <mat-option [value]="null">No vendor yet</mat-option>
            @for (vendor of vendors(); track vendor.id) {
              <mat-option [value]="vendor.id">{{ vendor.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Report
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class WorkOrderDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<WorkOrderDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<WorkOrderDialog>);
  private readonly propertyService = inject(PropertyService);
  private readonly maintenance = inject(MaintenanceService);

  // Module-level helper exposed to the template (templates can't see module scope).
  protected readonly propertyLabel = propertyLabel;

  readonly properties = signal(this.data.properties);
  readonly vendors = signal<VendorResponse[]>([]);
  readonly units = signal<UnitResponse[]>([]);
  readonly unitsByProperty = signal<Record<number, UnitResponse[]>>({});

  readonly form = this.fb.group({
    propertyId: [null as number | null, Validators.required],
    unitId: [null as number | null],
    title: ['', Validators.required],
    description: [''],
    priority: [null as 'LOW' | 'MEDIUM' | 'HIGH' | null],
    vendorId: [null as number | null],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  constructor() {
    this.maintenance.listVendors().subscribe({
      next: (vendors) => this.vendors.set(vendors),
    });
  }

  readonly unitsForSelectedProperty = computed(() => {
    const id = this.form.controls.propertyId.value;
    return id !== null ? (this.unitsByProperty()[id] ?? []) : [];
  });

  private onPropertyChange(): void {
    this.form.controls.unitId.setValue(null);
    const id = this.form.controls.propertyId.value;
    if (id !== null && !this.unitsByProperty()[id]) {
      this.propertyService.listUnits(id).subscribe({
        next: (units) =>
          this.unitsByProperty.update((current) => ({ ...current, [id]: units })),
      });
    }
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateWorkOrderRequest = {
      propertyId: this.form.controls.propertyId.value!,
      unitId: this.form.controls.unitId.value ?? undefined,
      title: this.form.controls.title.value!.trim(),
      description: this.form.controls.description.value?.trim() || undefined,
      priority: this.form.controls.priority.value ?? undefined,
      vendorId: this.form.controls.vendorId.value ?? undefined,
    };
    this.maintenance.createWorkOrder(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Expense dialog
// ---------------------------------------------------------------------------

export interface ExpenseDialogData {
  vendors: VendorResponse[];
  workOrders: WorkOrderResponse[];
}

@Component({
  selector: 'expense-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>Record an expense</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Vendor</mat-label>
          <mat-select formControlName="vendorId">
            @for (vendor of vendors(); track vendor.id) {
              <mat-option [value]="vendor.id">{{ vendor.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Work order (optional)</mat-label>
          <mat-select formControlName="workOrderId">
            <mat-option [value]="null">Standalone</mat-option>
            @for (order of workOrders(); track order.id) {
              <mat-option [value]="order.id">#{{ order.id }} — {{ order.title }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Description</mat-label>
          <textarea matInput formControlName="description" rows="2"></textarea>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Amount</mat-label>
          <input matInput formControlName="amount" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Expense date</mat-label>
          <input matInput [matDatepicker]="picker" formControlName="expenseDate" />
          <mat-datepicker-toggle matSuffix [for]="picker" />
          <mat-datepicker #picker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Invoice number (optional)</mat-label>
          <input matInput formControlName="invoiceNumber" />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Record
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class ExpenseDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<ExpenseDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ExpenseDialog>);
  private readonly maintenance = inject(MaintenanceService);

  readonly vendors = signal(this.data.vendors);
  readonly workOrders = signal(this.data.workOrders);

  readonly form = this.fb.nonNullable.group({
    vendorId: [null as number | null, Validators.required],
    workOrderId: [null as number | null],
    description: ['', Validators.required],
    amount: ['', Validators.required],
    expenseDate: [new Date()],
    invoiceNumber: [''],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateExpenseRequest = {
      vendorId: this.form.controls.vendorId.value!,
      workOrderId: this.form.controls.workOrderId.value ?? undefined,
      description: this.form.controls.description.value.trim(),
      amount: parseFloat(this.form.controls.amount.value),
      expenseDate: wireDate(this.form.controls.expenseDate.value),
      invoiceNumber: this.form.controls.invoiceNumber.value.trim() || undefined,
    };
    this.maintenance.createExpense(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Vendor dialog
// ---------------------------------------------------------------------------

@Component({
  selector: 'vendor-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
  ],
  template: `
    <h2 mat-dialog-title>New vendor</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Email</mat-label>
          <input matInput formControlName="email" type="email" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Phone</mat-label>
          <input matInput formControlName="phone" />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Create
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class VendorDialog {
  private readonly fb = inject(FormBuilder);
  private readonly ref = inject(MatDialogRef<VendorDialog>);
  private readonly maintenance = inject(MaintenanceService);

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    email: [''],
    phone: [''],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateVendorRequest = {
      name: this.form.controls.name.value.trim(),
      email: this.form.controls.email.value.trim() || undefined,
      phone: this.form.controls.phone.value.trim() || undefined,
    };
    this.maintenance.createVendor(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Charge dialog — POST /api/charges returns a batch array
// ---------------------------------------------------------------------------

export interface ChargeDialogData {
  leases: LeaseResponse[];
}

@Component({
  selector: 'charge-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>New charge</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Lease</mat-label>
          <mat-select formControlName="leaseId">
            @for (lease of leases(); track lease.id) {
              <mat-option [value]="lease.id">{{ leaseLabel(lease) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Description</mat-label>
          <input matInput formControlName="description" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Amount</mat-label>
          <input matInput formControlName="amount" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Frequency</mat-label>
          <mat-select formControlName="frequency">
            <mat-option value="ONE_TIME">One time</mat-option>
            <mat-option value="MONTHLY">Monthly</mat-option>
            <mat-option value="QUARTERLY">Quarterly</mat-option>
            <mat-option value="ANNUAL">Annual</mat-option>
          </mat-select>
        </mat-form-field>
        @if (form.controls.frequency.value !== 'ONE_TIME') {
          <mat-form-field>
            <mat-label>Occurrences</mat-label>
            <input matInput formControlName="occurrences" type="number" min="1" />
          </mat-form-field>
        }
        <mat-form-field>
          <mat-label>Due date</mat-label>
          <input matInput [matDatepicker]="picker" formControlName="dueDate" />
          <mat-datepicker-toggle matSuffix [for]="picker" />
          <mat-datepicker #picker />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Create
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class ChargeDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<ChargeDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ChargeDialog>);
  private readonly billing = inject(BillingService);

  // Module-level helper exposed to the template (templates can't see module scope).
  protected readonly leaseLabel = leaseLabel;

  readonly leases = signal(this.data.leases);

  readonly form = this.fb.group({
    leaseId: [null as number | null, Validators.required],
    description: ['', Validators.required],
    amount: ['', Validators.required],
    frequency: ['ONE_TIME' as ChargeFrequency],
    occurrences: [1, [Validators.required, Validators.min(1)]],
    dueDate: [new Date()],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateChargeRequest = {
      leaseId: this.form.controls.leaseId.value!,
      description: this.form.controls.description.value!.trim(),
      amount: parseFloat(this.form.controls.amount.value!),
      dueDate: wireDate(this.form.controls.dueDate.value!),
      frequency: this.form.controls.frequency.value ?? undefined,
      occurrences:
        this.form.controls.frequency.value !== 'ONE_TIME'
          ? (this.form.controls.occurrences.value ?? undefined)
          : undefined,
    };
    this.billing.createCharge(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Payment dialog — settles OPEN charges for one lease
// ---------------------------------------------------------------------------

export interface PaymentDialogData {
  charges: ChargeResponse[];
  leases: LeaseResponse[];
}

@Component({
  selector: 'payment-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatCheckbox,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>Record a payment</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Lease</mat-label>
          <mat-select formControlName="leaseId" (selectionChange)="onLeaseChange()">
            @for (lease of leases(); track lease.id) {
              <mat-option [value]="lease.id">{{ leaseLabel(lease) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (openCharges().length > 0) {
          <div class="charge-list">
            <p class="charge-summary">
              Settle charges
              @if (selectedChargeIds().length > 0) {
                — {{ formatAmount(sumSelected()) }} selected
              } @else {
                — none selected (payment records as credit)
              }
            </p>
            @for (charge of openCharges(); track charge.id) {
              <label class="charge-row">
                <mat-checkbox
                  [checked]="isChecked(charge.id)"
                  (change)="toggleCharge(charge.id, $event.checked)"
                />
                <span>{{ charge.description }} — {{ formatAmount(charge.amount) }}</span>
              </label>
            }
          </div>
        } @else {
          <p class="charge-summary">No OPEN charges for this lease.</p>
        }
        <mat-form-field>
          <mat-label>Amount</mat-label>
          <input matInput formControlName="amount" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Payment method</mat-label>
          <mat-select formControlName="paymentMethod">
            <mat-option value="CASH">Cash</mat-option>
            <mat-option value="CARD">Card</mat-option>
            <mat-option value="CHECK">Check</mat-option>
            <mat-option value="BANK_TRANSFER">Bank transfer</mat-option>
            <mat-option value="ONLINE">Online</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Paid on</mat-label>
          <input matInput [matDatepicker]="picker" formControlName="paidOn" />
          <mat-datepicker-toggle matSuffix [for]="picker" />
          <mat-datepicker #picker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Reference (optional)</mat-label>
          <input matInput formControlName="reference" />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Record
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
      .charge-list {
        display: grid;
        gap: 0.35rem;
        margin-bottom: 0.5rem;
      }
      .charge-summary {
        margin: 0;
        font-size: 0.85rem;
        color: #6b7280;
      }
      .charge-row {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.9rem;
      }
    `,
  ],
})
export class PaymentDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<PaymentDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PaymentDialog>);
  private readonly billing = inject(BillingService);

  // Module-level helper exposed to the template (templates can't see module scope).
  protected readonly leaseLabel = leaseLabel;

  readonly charges = signal(this.data.charges);
  readonly leases = signal(this.data.leases);
  readonly selectedChargeIds = signal<number[]>([]);

  readonly form = this.fb.group({
    leaseId: [null as number | null, Validators.required],
    amount: ['', Validators.required],
    paymentMethod: ['CASH' as PaymentMethod, Validators.required],
    paidOn: [new Date()],
    reference: [''],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly openCharges = computed(() => {
    const leaseId = this.form.controls.leaseId.value;
    return leaseId !== null
      ? this.charges().filter((c) => c.leaseId === leaseId && c.status === 'OPEN')
      : [];
  });

  readonly sumSelected = computed(() =>
    this.selectedChargeIds().reduce((sum, id) => {
      const charge = this.charges().find((c) => c.id === id);
      return charge ? sum + charge.amount : sum;
    }, 0),
  );

  isChecked(id: number): boolean {
    return this.selectedChargeIds().includes(id);
  }

  toggleCharge(id: number, checked: boolean): void {
    this.selectedChargeIds.update((current) =>
      checked ? [...current, id] : current.filter((x) => x !== id),
    );
  }

  private onLeaseChange(): void {
    this.selectedChargeIds.set([]);
  }

  formatAmount(amount: number): string {
    return formatAmount(amount);
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const ids = this.selectedChargeIds();
    const request: CreatePaymentRequest = {
      leaseId: this.form.controls.leaseId.value!,
      amount: parseFloat(this.form.controls.amount.value!),
      paymentMethod: this.form.controls.paymentMethod.value!,
      chargeIds: ids.length > 0 ? ids : undefined,
      paidOn: wireDate(this.form.controls.paidOn.value!),
      reference: this.form.controls.reference.value?.trim() || undefined,
    };
    this.billing.createPayment(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Lease create dialog — tenantIds are required; tenants only exist via
// approved applications, so we offer the known tenants (deduped from
// existing leases), passed in by the page.
// ---------------------------------------------------------------------------

export interface LeaseCreateDialogData {
  properties: PropertyResponse[];
  knownTenants: TenantResponse[];
}

@Component({
  selector: 'lease-create-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>Sign a lease</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Property</mat-label>
          <mat-select formControlName="propertyId" (selectionChange)="onPropertyChange()">
            @for (property of properties(); track property.id) {
              <mat-option [value]="property.id">{{ propertyLabel(property) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Unit</mat-label>
          <mat-select formControlName="unitId">
            @for (unit of vacantUnits(); track unit.id) {
              <mat-option [value]="unit.id">{{ unit.unitNumber }}</mat-option>
            }
            @if (vacantUnits().length === 0) {
              <mat-option disabled>No vacant units</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Tenants</mat-label>
          <mat-select formControlName="tenantIds" multiple>
            @for (tenant of knownTenants(); track tenant.id) {
              <mat-option [value]="tenant.id">{{ tenant.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Start date</mat-label>
          <input matInput [matDatepicker]="picker" formControlName="startDate" />
          <mat-datepicker-toggle matSuffix [for]="picker" />
          <mat-datepicker #picker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>End date (optional)</mat-label>
          <input matInput [matDatepicker]="endPicker" formControlName="endDate" />
          <mat-datepicker-toggle matSuffix [for]="endPicker" />
          <mat-datepicker #endPicker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Rent amount (optional, defaults to unit rent)</mat-label>
          <input matInput formControlName="rentAmount" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Security deposit (optional)</mat-label>
          <input matInput formControlName="securityDeposit" type="number" />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Sign lease
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class LeaseCreateDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<LeaseCreateDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LeaseCreateDialog>);
  private readonly propertyService = inject(PropertyService);
  private readonly leasing = inject(LeasingService);

  // Module-level helper exposed to the template (templates can't see module scope).
  protected readonly propertyLabel = propertyLabel;

  readonly properties = signal(this.data.properties);
  readonly knownTenants = signal(this.data.knownTenants);
  readonly unitsByProperty = signal<Record<number, UnitResponse[]>>({});

  readonly form = this.fb.group({
    propertyId: [null as number | null, Validators.required],
    unitId: [null as number | null, Validators.required],
    tenantIds: [[] as number[], Validators.required],
    startDate: [new Date()],
    endDate: [null as Date | null],
    rentAmount: [''],
    securityDeposit: [''],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly vacantUnits = computed(() => {
    const id = this.form.controls.propertyId.value;
    return id !== null
      ? (this.unitsByProperty()[id] ?? []).filter((u) => u.status === 'VACANT')
      : [];
  });

  private onPropertyChange(): void {
    this.form.controls.unitId.setValue(null);
    const id = this.form.controls.propertyId.value;
    if (id !== null && !this.unitsByProperty()[id]) {
      this.propertyService.listUnits(id).subscribe({
        next: (units) =>
          this.unitsByProperty.update((current) => ({ ...current, [id]: units })),
      });
    }
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateLeaseRequest = {
      unitId: this.form.controls.unitId.value!,
      startDate: wireDate(this.form.controls.startDate.value!),
      endDate: this.form.controls.endDate.value ? wireDate(this.form.controls.endDate.value) : undefined,
      rentAmount: this.form.controls.rentAmount.value ? parseFloat(this.form.controls.rentAmount.value) : undefined,
      securityDeposit: this.form.controls.securityDeposit.value
        ? parseFloat(this.form.controls.securityDeposit.value)
        : undefined,
      tenantIds: this.form.controls.tenantIds.value!,
    };
    this.leasing.createLease(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Lease renew dialog — successor lease (201), rent/tenants roll over
// ---------------------------------------------------------------------------

export interface LeaseRenewDialogData {
  lease: LeaseResponse;
}

@Component({
  selector: 'lease-renew-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>Renew lease</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <p class="context">
        Renewing {{ leaseLabel(lease) }}. The old lease closes and a successor
        lease takes over rent and tenants.
      </p>
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>New start date</mat-label>
          <input matInput [matDatepicker]="picker" formControlName="startDate" />
          <mat-datepicker-toggle matSuffix [for]="picker" />
          <mat-datepicker #picker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>New end date (optional)</mat-label>
          <input matInput [matDatepicker]="endPicker" formControlName="endDate" />
          <mat-datepicker-toggle matSuffix [for]="endPicker" />
          <mat-datepicker #endPicker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>New rent (optional, defaults to current)</mat-label>
          <input matInput formControlName="rentAmount" type="number" />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Renew
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .context {
        margin: 0 0 0.75rem;
        font-size: 0.85rem;
        color: #6b7280;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class LeaseRenewDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<LeaseRenewDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LeaseRenewDialog>);
  private readonly leasing = inject(LeasingService);

  readonly lease = this.data.lease;

  readonly form = this.fb.group({
    startDate: [new Date()],
    endDate: [null as Date | null],
    rentAmount: [''],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  leaseLabel(lease: LeaseResponse): string {
    return `${lease.propertyName} · ${lease.unitNumber}`;
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: RenewLeaseRequest = {
      startDate: wireDate(this.form.controls.startDate.value!),
      endDate: this.form.controls.endDate.value ? wireDate(this.form.controls.endDate.value) : undefined,
      rentAmount: this.form.controls.rentAmount.value ? parseFloat(this.form.controls.rentAmount.value) : undefined,
    };
    this.leasing.renewLease(this.data.lease.id, request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Lease terminate dialog — sets endDate; lease goes inactive, unit frees
// ---------------------------------------------------------------------------

export interface LeaseTerminateDialogData {
  lease: LeaseResponse;
}

@Component({
  selector: 'lease-terminate-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>Terminate lease</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <p class="context">
        Ending {{ leaseLabel(lease) }}. The lease goes inactive and its unit
        becomes vacant.
      </p>
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>End date</mat-label>
          <input matInput [matDatepicker]="picker" formControlName="endDate" />
          <mat-datepicker-toggle matSuffix [for]="picker" />
          <mat-datepicker #picker />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="warn" (click)="submit()" [disabled]="form.invalid || submitting()">
        Terminate
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .context {
        margin: 0 0 0.75rem;
        font-size: 0.85rem;
        color: #6b7280;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class LeaseTerminateDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<LeaseTerminateDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LeaseTerminateDialog>);
  private readonly leasing = inject(LeasingService);

  readonly lease = this.data.lease;

  readonly form = this.fb.nonNullable.group({
    endDate: [new Date()],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  leaseLabel(lease: LeaseResponse): string {
    return `${lease.propertyName} · ${lease.unitNumber}`;
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request = { endDate: wireDate(this.form.controls.endDate.value) };
    this.leasing.terminateLease(this.data.lease.id, request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Application dialog — applicant details for a unit
//
// Filing is vacancy-driven: there is no global units endpoint, so units for
// every property are fetched in parallel when the dialog opens and both
// selects filter from that map — the property list only offers properties
// with at least one VACANT unit, and the unit picker only that property's
// vacancies. The intake groups (move-in date, household, employment,
// emergency contact) are all optional, mirroring the server's policy.
// ---------------------------------------------------------------------------

export interface ApplicationDialogData {
  properties: PropertyResponse[];
}

/** Vacant-unit option label: number, size and rent at a glance. */
function vacantUnitLabel(unit: UnitResponse): string {
  const size = `${unit.bedrooms} bd · ${unit.bathrooms} ba`;
  return `${unit.unitNumber} — ${size} — ${formatAmount(unit.monthlyRent)}/mo`;
}

@Component({
  selector: 'application-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatInput,
    MatSelect,
    MatOption,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>File an application</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      @if (unitsLoading()) {
        <p class="dialog-hint">Checking unit availability…</p>
      } @else if (filableProperties().length === 0) {
        <p class="dialog-hint">No properties have vacant units right now.</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Property</mat-label>
          <mat-select formControlName="propertyId" (selectionChange)="onPropertyChange()">
            @for (property of filableProperties(); track property.id) {
              <mat-option [value]="property.id">{{ propertyLabel(property) }}</mat-option>
            }
          </mat-select>
          <mat-hint>Only properties with vacant units</mat-hint>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Unit</mat-label>
          <mat-select formControlName="unitId">
            @for (unit of vacantUnitsForSelectedProperty(); track unit.id) {
              <mat-option [value]="unit.id">{{ vacantUnitLabel(unit) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Applicant name</mat-label>
          <input matInput formControlName="applicantName" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Applicant email (optional)</mat-label>
          <input matInput formControlName="applicantEmail" type="email" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Applicant phone (optional)</mat-label>
          <input matInput formControlName="applicantPhone" />
        </mat-form-field>

        <p class="dialog-section">Desired move-in</p>
        <mat-form-field>
          <mat-label>Move-in date (optional)</mat-label>
          <input matInput [matDatepicker]="moveInPicker" formControlName="desiredMoveInDate" />
          <mat-datepicker-toggle matSuffix [for]="moveInPicker" />
          <mat-datepicker #moveInPicker />
        </mat-form-field>

        <p class="dialog-section">Household (optional)</p>
        <div class="dialog-row three">
          <mat-form-field>
            <mat-label>Adults</mat-label>
            <input matInput type="number" formControlName="householdAdults" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Children</mat-label>
            <input matInput type="number" formControlName="householdChildren" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Pets</mat-label>
            <input matInput type="number" formControlName="householdPets" />
          </mat-form-field>
        </div>

        <p class="dialog-section">Employment (optional)</p>
        <div class="dialog-row two">
          <mat-form-field>
            <mat-label>Employer</mat-label>
            <input matInput formControlName="employer" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Annual income</mat-label>
            <input matInput type="number" formControlName="annualIncome" />
          </mat-form-field>
        </div>

        <p class="dialog-section">Emergency contact (optional)</p>
        <div class="dialog-row three">
          <mat-form-field>
            <mat-label>Name</mat-label>
            <input matInput formControlName="emergencyContactName" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Relationship</mat-label>
            <input matInput formControlName="emergencyContactRelationship" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Phone</mat-label>
            <input matInput formControlName="emergencyContactPhone" />
          </mat-form-field>
        </div>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        File application
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-row {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-row.two {
        grid-template-columns: repeat(2, 1fr);
      }
      .dialog-row.three {
        grid-template-columns: repeat(3, 1fr);
      }
      .dialog-section {
        margin: 0.25rem 0 0;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: #6b7280;
      }
      .dialog-hint {
        margin: 0 0 0.75rem;
        color: #6b7280;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class ApplicationDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<ApplicationDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ApplicationDialog>);
  private readonly propertyService = inject(PropertyService);
  private readonly leasing = inject(LeasingService);

  // Module-level helpers exposed to the template (templates can't see module scope).
  protected readonly propertyLabel = propertyLabel;
  protected readonly vacantUnitLabel = vacantUnitLabel;

  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  /**
   * Units per property, fetched in parallel when the dialog opens — filing
   * is vacancy-driven and there is no global units endpoint, so both selects
   * filter from this map instead of re-fetching per choice.
   */
  readonly unitsByProperty = signal<Record<number, UnitResponse[]>>({});
  readonly unitsLoading = signal(true);

  readonly form = this.fb.group({
    propertyId: [null as number | null, Validators.required],
    unitId: [null as number | null, Validators.required],
    applicantName: ['', Validators.required],
    applicantEmail: [''],
    applicantPhone: [''],
    desiredMoveInDate: [null as Date | null],
    householdAdults: this.fb.control<number | null>(null, Validators.min(0)),
    householdChildren: this.fb.control<number | null>(null, Validators.min(0)),
    householdPets: this.fb.control<number | null>(null, Validators.min(0)),
    employer: ['', Validators.maxLength(125)],
    annualIncome: this.fb.control<number | null>(null, Validators.min(0)),
    emergencyContactName: ['', Validators.maxLength(125)],
    emergencyContactRelationship: ['', Validators.maxLength(64)],
    emergencyContactPhone: ['', Validators.maxLength(32)],
  });

  /** Properties that actually have at least one vacant unit. */
  readonly filableProperties = computed(() =>
    this.data.properties.filter((property) => this.vacantUnits(property.id).length > 0),
  );

  /** Vacant units of the selected property (none until one is chosen). */
  readonly vacantUnitsForSelectedProperty = computed(() => {
    const id = this.form.controls.propertyId.value;
    return id !== null ? this.vacantUnits(id) : [];
  });

  constructor() {
    const ids = this.data.properties.map((property) => property.id);
    if (ids.length === 0) {
      this.unitsLoading.set(false);
      return;
    }
    forkJoin(ids.map((id) => this.propertyService.listUnits(id))).subscribe({
      next: (lists) => {
        const byProperty: Record<number, UnitResponse[]> = {};
        ids.forEach((id, index) => (byProperty[id] = lists[index]));
        this.unitsByProperty.set(byProperty);
        this.unitsLoading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.unitsLoading.set(false);
      },
    });
  }

  private vacantUnits(propertyId: number): UnitResponse[] {
    return (this.unitsByProperty()[propertyId] ?? []).filter((unit) => unit.status === 'VACANT');
  }

  /**
   * Clear the unit when the property changes; preselect it when the
   * property has exactly one vacancy (nothing else to choose).
   */
  private onPropertyChange(): void {
    const id = this.form.controls.propertyId.value;
    const vacancies = id !== null ? this.vacantUnits(id) : [];
    this.form.controls.unitId.setValue(vacancies.length === 1 ? vacancies[0].id : null);
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateApplicationRequest = {
      unitId: this.form.controls.unitId.value!,
      applicantName: this.form.controls.applicantName.value!.trim(),
      applicantEmail: this.form.controls.applicantEmail.value?.trim() || undefined,
      applicantPhone: this.form.controls.applicantPhone.value?.trim() || undefined,
      desiredMoveInDate: this.form.controls.desiredMoveInDate.value
        ? wireDate(this.form.controls.desiredMoveInDate.value)
        : undefined,
      householdAdults: wireNumber(this.form.controls.householdAdults.value),
      householdChildren: wireNumber(this.form.controls.householdChildren.value),
      householdPets: wireNumber(this.form.controls.householdPets.value),
      employer: this.form.controls.employer.value!.trim() || undefined,
      annualIncome: wireNumber(this.form.controls.annualIncome.value),
      emergencyContactName: this.form.controls.emergencyContactName.value!.trim() || undefined,
      emergencyContactRelationship: this.form.controls.emergencyContactRelationship.value!.trim() || undefined,
      emergencyContactPhone: this.form.controls.emergencyContactPhone.value!.trim() || undefined,
    };
    this.leasing.createApplication(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Disbursement dialog — "Pay an owner"; the owner must co-own the property,
// so the owner list cascades from the property's co-owners.
// ---------------------------------------------------------------------------

export interface DisbursementDialogData {
  properties: PropertyResponse[];
  owners: OwnerResponse[];
}

@Component({
  selector: 'disbursement-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatDatepicker,
    MatDatepickerToggle,
    MatDatepickerInput,
    MatSuffix,
  ],
  template: `
    <h2 mat-dialog-title>Pay an owner</h2>
    <mat-dialog-content>
      @if (errorMessage()) {
        <p class="dialog-error">{{ errorMessage() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field>
          <mat-label>Property</mat-label>
          <mat-select formControlName="propertyId" (selectionChange)="onPropertyChange()">
            @for (property of properties(); track property.id) {
              <mat-option [value]="property.id">{{ propertyLabel(property) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Owner</mat-label>
          <mat-select formControlName="ownerId">
            @for (owner of coOwners(); track owner.id) {
              <mat-option [value]="owner.id">{{ ownerLabel(owner) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Amount</mat-label>
          <input matInput formControlName="amount" type="number" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Period start (optional)</mat-label>
          <input matInput [matDatepicker]="startPicker" formControlName="periodStart" />
          <mat-datepicker-toggle matSuffix [for]="startPicker" />
          <mat-datepicker #startPicker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Period end (optional)</mat-label>
          <input matInput [matDatepicker]="endPicker" formControlName="periodEnd" />
          <mat-datepicker-toggle matSuffix [for]="endPicker" />
          <mat-datepicker #endPicker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Paid on</mat-label>
          <input matInput [matDatepicker]="paidPicker" formControlName="paidOn" />
          <mat-datepicker-toggle matSuffix [for]="paidPicker" />
          <mat-datepicker #paidPicker />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Reference (optional)</mat-label>
          <input matInput formControlName="reference" />
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button color="primary" (click)="submit()" [disabled]="form.invalid || submitting()">
        Pay owner
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      mat-dialog-content form {
        display: grid;
        gap: 0.5rem;
      }
      .dialog-error {
        color: #b91c1c;
        margin: 0 0 0.75rem;
      }
    `,
  ],
})
export class DisbursementDialog {
  private readonly fb = inject(FormBuilder);
  private readonly data = inject<DisbursementDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<DisbursementDialog>);
  private readonly propertyService = inject(PropertyService);
  private readonly payouts = inject(PayoutService);

  // Module-level helper exposed to the template (templates can't see module scope).
  protected readonly propertyLabel = propertyLabel;

  readonly properties = signal(this.data.properties);
  readonly ownersByProperty = signal<Record<number, OwnerResponse[]>>({});

  readonly form = this.fb.group({
    propertyId: [null as number | null, Validators.required],
    ownerId: [null as number | null, Validators.required],
    amount: ['', Validators.required],
    periodStart: [null as Date | null],
    periodEnd: [null as Date | null],
    paidOn: [new Date()],
    reference: [''],
  });
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly coOwners = computed(() => {
    const id = this.form.controls.propertyId.value;
    return id !== null ? (this.ownersByProperty()[id] ?? []) : [];
  });

  private onPropertyChange(): void {
    this.form.controls.ownerId.setValue(null);
    const id = this.form.controls.propertyId.value;
    if (id !== null && !this.ownersByProperty()[id]) {
      this.propertyService.get(id).subscribe({
        next: (detail) =>
          this.ownersByProperty.update((current) => ({ ...current, [id]: detail.owners })),
      });
    }
  }

  ownerLabel(owner: OwnerResponse): string {
    const email = owner.email ?? '';
    return email ? `${owner.name} (${email})` : owner.name;
  }

  submit(): void {
    if (this.form.invalid) return;
    this.submitting.set(true);
    const request: CreateDisbursementRequest = {
      ownerId: this.form.controls.ownerId.value!,
      propertyId: this.form.controls.propertyId.value!,
      amount: parseFloat(this.form.controls.amount.value!),
      periodStart: this.form.controls.periodStart.value ? wireDate(this.form.controls.periodStart.value) : undefined,
      periodEnd: this.form.controls.periodEnd.value ? wireDate(this.form.controls.periodEnd.value) : undefined,
      paidOn: wireDate(this.form.controls.paidOn.value!),
      reference: this.form.controls.reference.value?.trim() || undefined,
    };
    this.payouts.create(request).subscribe({
      next: (result) => {
        this.submitting.set(false);
        this.ref.close(result);
      },
      error: (err) => {
        this.errorMessage.set(apiErrorMessage(err));
        this.submitting.set(false);
      },
    });
  }
}
