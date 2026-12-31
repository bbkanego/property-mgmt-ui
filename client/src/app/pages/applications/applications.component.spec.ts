import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of, Subject } from 'rxjs';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ApplicationsComponent } from './applications.component';
import { LeasingService } from '../../services/leasing.service';
import { PropertyService } from '../../services/property.service';
import { AuthService } from '../../services/auth.service';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuTrigger } from '@angular/material/menu';
import type {
  ApplicationApprovalResponse,
  ApplicationResponse,
  PropertyResponse,
  UserRole,
} from '../../models/api-types';
import type { ApplicationReviewDialogResult } from '../../components/dialogs/dialogs.component';

/**
 * Two applications: one still in review (SUBMITTED — every review action
 * applies) and one terminal (APPROVED — no actions for anyone).
 */
const applications: ApplicationResponse[] = [
  {
    id: 1,
    unitId: 11,
    unitNumber: 'A-101',
    applicantName: 'Dana Sorensen',
    applicantEmail: 'dana@example.com',
    status: 'SUBMITTED',
  },
  {
    id: 2,
    unitId: 12,
    unitNumber: 'B-202',
    applicantName: 'Omar Patel',
    status: 'APPROVED',
  },
];

const properties: PropertyResponse[] = [
  { id: 1, name: 'Maple Court', address: '12 Maple Way', units: 4, status: 'active' },
];

/**
 * Plain-function stand-in mirroring AuthService's capability computeds —
 * the template only calls these, so no signals are needed here.
 */
function authStub(role: UserRole) {
  const canWrite = role === 'ADMIN' || role === 'MANAGER';
  return {
    isApplicant: () => role === 'APPLICANT',
    canWrite: () => canWrite,
    canReviewApplications: () => canWrite,
    canSubmitApplications: () => canWrite || role === 'APPLICANT',
  };
}

/**
 * Captures the most recent MatDialog.open() call so tests can assert on it.
 * `result` is the stream the dialog would close with — a test emits into it
 * to simulate the user finishing (or cancelling) the dialog.
 */
interface CapturedDialog {
  config: {
    data?: { applicationId?: number; application?: ApplicationResponse; action?: string };
    width?: string;
  };
  result: Subject<ApplicationReviewDialogResult | undefined>;
}
let lastDialogOpen: CapturedDialog | null = null;

function setupComponent(role: UserRole): ComponentFixture<ApplicationsComponent> {
  TestBed.resetTestingModule();
  lastDialogOpen = null;
  TestBed.configureTestingModule({
    imports: [ApplicationsComponent],
    providers: [
      provideNoopAnimations(),
      {
        provide: LeasingService,
        useValue: {
          listApplications: () => of(applications),
          getApplication: (id: number) =>
            of(applications.find((app) => app.id === id) ?? applications[0]),
          updateApplication: () => of(applications[0]),
          approveApplication: () => of({}),
        },
      },
      { provide: PropertyService, useValue: { list: () => of(properties) } },
      {
        provide: MatDialog,
        useValue: {
          open: (_component: unknown, config: CapturedDialog['config']) => {
            const result = new Subject<ApplicationReviewDialogResult | undefined>();
            lastDialogOpen = { config, result };
            return { afterClosed: () => result.asObservable() };
          },
        },
      },
      { provide: AuthService, useValue: authStub(role) },
    ],
  });
  const fixture = TestBed.createComponent(ApplicationsComponent);
  fixture.detectChanges();
  return fixture;
}

/** Table header labels, e.g. ['#', 'Unit', 'Applicant', 'Status', 'Actions']. */
function headerLabels(fixture: ComponentFixture<ApplicationsComponent>): string[] {
  const cells = fixture.nativeElement.querySelectorAll('th') as NodeListOf<Element>;
  return Array.from(cells).map((th) => th.textContent?.trim() ?? '');
}

/** Number of kebab-menu triggers rendered in the table (one per reviewable row). */
function rowMenuTriggerCount(fixture: ComponentFixture<ApplicationsComponent>): number {
  return fixture.nativeElement.querySelectorAll('[data-test="row-menu-trigger"]').length;
}

/**
 * Opens the kebab menu on the given table row and returns the text of its
 * menu items. mat-icon renders its ligature name as text ("visibilityView"),
 * so match with includes(). Menu items live in the overlay panel, which the
 * trigger references via aria-controls once it is open.
 */
function rowMenuLabels(fixture: ComponentFixture<ApplicationsComponent>, rowIndex: number): string[] {
  const triggers = fixture.debugElement.queryAll(By.css('[data-test="row-menu-trigger"]'));
  const menuTrigger = triggers[rowIndex].injector.get(MatMenuTrigger);
  menuTrigger.openMenu();
  fixture.detectChanges();
  const panelId = triggers[rowIndex].nativeElement.getAttribute('aria-controls');
  const panel = panelId ? document.getElementById(panelId) : null;
  const items = panel?.querySelectorAll('.mat-mdc-menu-item') ?? [];
  menuTrigger.closeMenu();
  return Array.from(items).map((item) => item.textContent ?? '');
}

describe('ApplicationsComponent', () => {
  it('renders the applications the service returned', () => {
    const fixture = setupComponent('ADMIN');
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Dana Sorensen');
    expect(text).toContain('A-101');
  });

  it.each(['ADMIN', 'MANAGER'] as const)('%s can file applications and review rows', (role) => {
    const fixture = setupComponent(role);
    // Filing CTA is offered (server matrix: ADMIN | MANAGER | APPLICANT).
    expect(fixture.nativeElement.querySelector('[data-test="file-application"]')).toBeTruthy();
    // No applicant scope note for staff.
    expect(fixture.nativeElement.querySelector('[data-test="scope-note"]')).toBeNull();
    // The actions column exists for reviewers: one kebab trigger per row.
    expect(headerLabels(fixture)).toContain('Actions');
    expect(rowMenuTriggerCount(fixture)).toBe(applications.length);
    // The SUBMITTED row offers the full review set plus View.
    const labels = rowMenuLabels(fixture, 0);
    expect(labels.some((label) => label.includes('View'))).toBe(true);
    expect(labels.some((label) => label.includes('Screen'))).toBe(true);
    expect(labels.some((label) => label.includes('Reject'))).toBe(true);
    expect(labels.some((label) => label.includes('Withdraw'))).toBe(true);
    expect(labels.some((label) => label.includes('Approve'))).toBe(true);
    // The terminal (APPROVED) row offers View only — no review actions.
    const terminalLabels = rowMenuLabels(fixture, 1);
    expect(terminalLabels.some((label) => label.includes('View'))).toBe(true);
    expect(terminalLabels.some((label) => label.includes('Screen'))).toBe(false);
    expect(terminalLabels.some((label) => label.includes('Reject'))).toBe(false);
    expect(terminalLabels.some((label) => label.includes('Withdraw'))).toBe(false);
    expect(terminalLabels.some((label) => label.includes('Approve'))).toBe(false);
  });

  it('applicants can file but see no review actions, plus the scope note', () => {
    const fixture = setupComponent('APPLICANT');
    // Filing CTA is offered (server matrix includes APPLICANT).
    expect(fixture.nativeElement.querySelector('[data-test="file-application"]')).toBeTruthy();
    // Server-side scoping is communicated in the UI.
    expect(fixture.nativeElement.querySelector('[data-test="scope-note"]')).toBeTruthy();
    // No actions column — the empty one is dropped, not shown.
    expect(headerLabels(fixture)).not.toContain('Actions');
    // No row menu triggers anywhere.
    expect(rowMenuTriggerCount(fixture)).toBe(0);
  });

  it('viewers are read-only: no filing CTA, no scope note, no actions', () => {
    const fixture = setupComponent('VIEWER');
    expect(fixture.nativeElement.querySelector('[data-test="file-application"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-test="scope-note"]')).toBeNull();
    expect(headerLabels(fixture)).not.toContain('Actions');
    expect(rowMenuTriggerCount(fixture)).toBe(0);
  });

  it('View opens the read-only detail dialog for that application', () => {
    const fixture = setupComponent('ADMIN');
    fixture.componentInstance.view(applications[0]);
    // The dialog re-fetches by id, so it only needs the id (and the shared width).
    expect(lastDialogOpen?.config.data?.applicationId).toBe(applications[0].id);
    expect(lastDialogOpen?.config.width).toBe('720px');
  });

  it('Reject opens the review dialog and the row updates when it closes with a decision', () => {
    const fixture = setupComponent('ADMIN');
    fixture.componentInstance.openReview(applications[0], 'REJECT');
    // The dialog gets the full row (for its intro text) and the action.
    expect(lastDialogOpen?.config.data?.action).toBe('REJECT');
    expect(lastDialogOpen?.config.data?.application).toEqual(applications[0]);
    expect(lastDialogOpen?.config.width).toBe('720px');
    // The dialog closed with the updated application: success note + status pill.
    lastDialogOpen!.result.next({
      kind: 'decision',
      application: { ...applications[0], status: 'REJECTED' },
    });
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Application #1 → REJECTED.');
    expect(fixture.nativeElement.querySelector('.status-pill.danger')).toBeTruthy();
  });

  it('Approve opens the review dialog and shows the approval result card', () => {
    const fixture = setupComponent('ADMIN');
    fixture.componentInstance.openReview(applications[0], 'APPROVE');
    expect(lastDialogOpen?.config.data?.action).toBe('APPROVE');
    const approval: ApplicationApprovalResponse = {
      application: { ...applications[0], status: 'APPROVED' },
      tenant: { id: 5, name: 'Dana Sorensen', email: 'dana@example.com', phone: '555-0123' },
      lease: {
        id: 9,
        unitId: 11,
        propertyName: 'Maple Court',
        unitNumber: 'A-101',
        startDate: '2027-01-01',
        endDate: null,
        rentAmount: 1500,
        securityDeposit: 1000,
        active: true,
        tenants: [{ id: 5, name: 'Dana Sorensen', email: 'dana@example.com', phone: '555-0123' }],
      },
    };
    lastDialogOpen!.result.next({ kind: 'approval', approval });
    fixture.detectChanges();
    expect(fixture.componentInstance.lastApproval()).toBe(approval);
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Application #1 approved — tenant and lease created.');
    expect(text).toContain('Approval result — application #1');
  });
});
