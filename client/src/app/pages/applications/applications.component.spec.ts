import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ApplicationsComponent } from './applications.component';
import { LeasingService } from '../../services/leasing.service';
import { PropertyService } from '../../services/property.service';
import { AuthService } from '../../services/auth.service';
import { MatDialog } from '@angular/material/dialog';
import type { ApplicationResponse, PropertyResponse, UserRole } from '../../models/api-types';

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

function setupComponent(role: UserRole): ComponentFixture<ApplicationsComponent> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ApplicationsComponent],
    providers: [
      provideNoopAnimations(),
      {
        provide: LeasingService,
        useValue: {
          listApplications: () => of(applications),
          updateApplication: () => of(applications[0]),
          approveApplication: () => of({}),
        },
      },
      { provide: PropertyService, useValue: { list: () => of(properties) } },
      { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(undefined) }) } },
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

/**
 * Text content of every button inside the table. mat-icon renders its
 * ligature name as text ("searchScreen"), so match with includes().
 */
function rowButtonLabels(fixture: ComponentFixture<ApplicationsComponent>): string[] {
  const buttons = fixture.nativeElement.querySelectorAll('table button') as NodeListOf<HTMLElement>;
  return Array.from(buttons).map((button) => button.textContent ?? '');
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
    // The actions column exists for reviewers.
    expect(headerLabels(fixture)).toContain('Actions');
    // The SUBMITTED row offers the full review set.
    const labels = rowButtonLabels(fixture);
    expect(labels.some((label) => label.includes('Screen'))).toBe(true);
    expect(labels.some((label) => label.includes('Reject'))).toBe(true);
    expect(labels.some((label) => label.includes('Withdraw'))).toBe(true);
    expect(labels.some((label) => label.includes('Approve'))).toBe(true);
  });

  it('applicants can file but see no review actions, plus the scope note', () => {
    const fixture = setupComponent('APPLICANT');
    // Filing CTA is offered (server matrix includes APPLICANT).
    expect(fixture.nativeElement.querySelector('[data-test="file-application"]')).toBeTruthy();
    // Server-side scoping is communicated in the UI.
    expect(fixture.nativeElement.querySelector('[data-test="scope-note"]')).toBeTruthy();
    // No actions column — the empty one is dropped, not shown.
    expect(headerLabels(fixture)).not.toContain('Actions');
    // No review buttons anywhere in the table.
    expect(rowButtonLabels(fixture)).toHaveLength(0);
  });

  it('viewers are read-only: no filing CTA, no scope note, no actions', () => {
    const fixture = setupComponent('VIEWER');
    expect(fixture.nativeElement.querySelector('[data-test="file-application"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-test="scope-note"]')).toBeNull();
    expect(headerLabels(fixture)).not.toContain('Actions');
    expect(rowButtonLabels(fixture)).toHaveLength(0);
  });
});
