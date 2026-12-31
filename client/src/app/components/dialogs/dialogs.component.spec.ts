import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { ApplicationViewDialog, ApplicationReviewDialog, type ApplicationReviewAction } from './dialogs.component';
import { LeasingService } from '../../services/leasing.service';
import type { ApplicationApprovalResponse, ApplicationResponse, UpdateApplicationRequest } from '../../models/api-types';

/** Mirrors the live wire format: unfilled intake fields arrive as explicit
 *  nulls (not omitted), e.g. application 10 "E2E Checker" from the seed data. */
const sparseApplication: ApplicationResponse = {
  id: 10,
  unitId: 103,
  unitNumber: '103',
  applicantName: 'E2E Checker',
  applicantEmail: 'e2e@example.com',
  applicantPhone: '555-0100',
  desiredMoveInDate: '2027-01-15',
  householdAdults: null,
  householdChildren: null,
  householdPets: null,
  employer: null,
  annualIncome: null,
  emergencyContactName: null,
  emergencyContactRelationship: null,
  emergencyContactPhone: null,
  status: 'SUBMITTED',
};

/** Fully-filled intake fields, including singular/plural edge cases. */
const filledApplication: ApplicationResponse = {
  id: 11,
  unitId: 201,
  unitNumber: 'A-101',
  applicantName: 'Dana Sorensen',
  applicantEmail: 'dana@example.com',
  applicantPhone: '555-0123',
  desiredMoveInDate: '2027-02-01',
  householdAdults: 1,
  householdChildren: 2,
  householdPets: 3,
  employer: 'Acme Corp',
  annualIncome: 45000,
  emergencyContactName: 'Jane Doe',
  emergencyContactRelationship: 'Sister',
  emergencyContactPhone: '555-0101',
  status: 'SCREENING',
};

/** Ids passed to getApplication(), so tests can assert the fetch wiring. */
let fetchedIds: number[] = [];

function setupDialog(application: ApplicationResponse): ComponentFixture<ApplicationViewDialog> {
  TestBed.resetTestingModule();
  fetchedIds = [];
  TestBed.configureTestingModule({
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: { applicationId: sparseApplication.id } },
      {
        provide: LeasingService,
        useValue: {
          getApplication: (id: number) => {
            fetchedIds.push(id);
            return of(application);
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ApplicationViewDialog);
  fixture.detectChanges();
  return fixture;
}

/** Text of the detail-table row's cell for the given label, e.g. 'Household'. */
function detailRowText(fixture: ComponentFixture<ApplicationViewDialog>, label: string): string {
  const rows = fixture.nativeElement.querySelectorAll('table.detail-table tr');
  for (const row of Array.from(rows)) {
    const th = (row as HTMLTableRowElement).querySelector('th');
    if (th?.textContent?.trim() === label) {
      return (row as HTMLTableRowElement).querySelector('td')?.textContent?.trim() ?? '';
    }
  }
  return '';
}

describe('ApplicationViewDialog', () => {
  it('fetches the application named in the dialog data', () => {
    setupDialog(sparseApplication);
    expect(fetchedIds).toEqual([10]);
  });

  it('renders explicit-null intake fields as "Not provided"', () => {
    const fixture = setupDialog(sparseApplication);
    // Regression guard: the wire format sends explicit nulls, so the old
    // `!== undefined` checks rendered "null adults · null children · null
    // pets" and a null.toFixed() TypeError blanked the income/emergency cells.
    expect(detailRowText(fixture, 'Household')).toBe('Not provided');
    expect(detailRowText(fixture, 'Employer')).toBe('Not provided');
    expect(detailRowText(fixture, 'Annual income')).toBe('Not provided');
    expect(detailRowText(fixture, 'Emergency contact')).toBe('Not provided');
    // Collected fields still render alongside the nulls.
    expect(detailRowText(fixture, 'Desired move-in')).toBe('2027-01-15');
    expect(detailRowText(fixture, 'Unit')).toBe('103');
    const text = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('E2E Checker');
    expect(text).toContain('e2e@example.com');
    expect(text).toContain('555-0100');
    // Status pill: SUBMITTED → info variant; labelize leaves the wire value as-is.
    const pill = fixture.nativeElement.querySelector('.detail-status span');
    expect(pill?.textContent).toBe('SUBMITTED');
    expect(pill?.classList.contains('info')).toBe(true);
  });

  it('renders filled intake fields with formatting', () => {
    const fixture = setupDialog(filledApplication);
    expect(detailRowText(fixture, 'Household')).toBe('1 adult · 2 children · 3 pets');
    expect(detailRowText(fixture, 'Employer')).toBe('Acme Corp');
    expect(detailRowText(fixture, 'Annual income')).toBe('45000.00');
    expect(detailRowText(fixture, 'Emergency contact')).toBe('Jane Doe (Sister) — 555-0101');
  });

  it('helpers are null-safe for the explicit-null wire format', () => {
    const fixture = setupDialog(sparseApplication);
    const dialog = fixture.componentInstance;
    // incomeLabel used to throw (null.toFixed) on an explicit null income.
    expect(() => dialog.incomeLabel(sparseApplication)).not.toThrow();
    expect(dialog.incomeLabel(sparseApplication)).toBe('Not provided');
    expect(dialog.incomeLabel({ ...sparseApplication, annualIncome: 1234.5 })).toBe('1234.50');
    expect(dialog.householdLabel(sparseApplication)).toBe('Not provided');
    expect(dialog.householdLabel({ ...sparseApplication, householdAdults: 1 })).toBe('1 adult');
    expect(dialog.emergencyLabel(sparseApplication)).toBe('Not provided');
  });
});

/** The approval triple the approve stub returns (application + tenant + lease). */
const approvalResult: ApplicationApprovalResponse = {
  application: { ...sparseApplication, status: 'APPROVED' },
  tenant: { id: 5, name: 'Dana Sorensen', email: 'dana@example.com', phone: '555-0123' },
  lease: {
    id: 9,
    unitId: 103,
    propertyName: 'Maple Court',
    unitNumber: '103',
    startDate: '2027-02-01',
    endDate: null,
    rentAmount: 1500,
    securityDeposit: 1000,
    active: true,
    tenants: [{ id: 5, name: 'Dana Sorensen', email: 'dana@example.com', phone: '555-0123' }],
  },
};

/** Calls captured by the review-dialog service stubs, in order. */
let capturedUpdates: Array<{ id: number; request: UpdateApplicationRequest }> = [];
let capturedApprovals: Array<{ id: number; comment?: string }> = [];
/** Values passed to MatDialogRef.close(), in order. */
let closedResults: unknown[] = [];

function setupReview(
  action: ApplicationReviewAction,
  decisionFails = false,
): ComponentFixture<ApplicationReviewDialog> {
  TestBed.resetTestingModule();
  capturedUpdates = [];
  capturedApprovals = [];
  closedResults = [];
  TestBed.configureTestingModule({
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: { application: sparseApplication, action } },
      {
        provide: LeasingService,
        useValue: {
          updateApplication: (id: number, request: UpdateApplicationRequest) => {
            capturedUpdates.push({ id, request });
            return decisionFails
              ? throwError(
                  new Error('At least one reason is required to reject an application.'),
                )
              : of({ ...sparseApplication, status: request.status! });
          },
          approveApplication: (id: number, comment?: string) => {
            capturedApprovals.push({ id, comment });
            return of(approvalResult);
          },
        },
      },
      { provide: MatDialogRef, useValue: { close: (result: unknown) => closedResults.push(result) } },
    ],
  });
  const fixture = TestBed.createComponent(ApplicationReviewDialog);
  fixture.detectChanges();
  return fixture;
}

describe('ApplicationReviewDialog', () => {
  it('each action offers its own reason labels; approve is comment-only', () => {
    // The reason labels are the wire contract with the server's fixed
    // REJECT_REASONS / WITHDRAW_REASONS sets, so assert them directly.
    // (mat-select options render in an overlay, not the component's DOM.)
    const reject = setupReview('REJECT');
    expect(reject.componentInstance.reasonOptions).toEqual([
      'Bad Credit',
      'Background Check Failed',
      'Income Insufficient',
      'Visa/Citizenship Issues',
    ]);
    const rejectText = reject.nativeElement.textContent ?? '';
    expect(rejectText).toContain('Reject application #10');
    // Comment + reasons form fields.
    expect(reject.debugElement.queryAll(By.css('mat-form-field')).length).toBe(2);
    expect(reject.debugElement.query(By.css('mat-select'))).toBeTruthy();

    const withdraw = setupReview('WITHDRAW');
    expect(withdraw.componentInstance.reasonOptions).toEqual([
      'Applicant backed out',
      'Non availability of Units',
    ]);
    expect((withdraw.nativeElement.textContent ?? '')).toContain('Withdraw application #10');

    const approve = setupReview('APPROVE');
    expect(approve.componentInstance.reasonOptions).toEqual([]);
    expect((approve.nativeElement.textContent ?? '')).toContain('Approve application #10');
    // Comment field only — no reasons select.
    expect(approve.debugElement.queryAll(By.css('mat-form-field')).length).toBe(1);
    expect(approve.debugElement.query(By.css('mat-select'))).toBeNull();
  });

  it('reject requires BOTH a comment and at least one reason', () => {
    const fixture = setupReview('REJECT');
    const dialog = fixture.componentInstance;
    expect(dialog.form.invalid).toBe(true);
    dialog.submit(); // no-op while invalid
    expect(capturedUpdates).toHaveLength(0);
    expect(closedResults).toHaveLength(0);
    // A comment alone is not enough — reasons are required too.
    dialog.form.controls.comment.setValue('Income does not cover the rent.');
    expect(dialog.form.invalid).toBe(true);
    // A reason alone is not enough — the comment is required too.
    dialog.form.controls.comment.setValue('');
    dialog.form.controls.reasons.setValue(['Income Insufficient']);
    expect(dialog.form.invalid).toBe(true);
    // Both together validate.
    dialog.form.controls.comment.setValue('Income does not cover the rent.');
    expect(dialog.form.valid).toBe(true);
  });

  it('reject PATCHes the trimmed comment and reasons, then closes with the updated row', () => {
    const fixture = setupReview('REJECT');
    const dialog = fixture.componentInstance;
    dialog.form.controls.comment.setValue('  Income does not cover the rent.  ');
    dialog.form.controls.reasons.setValue(['Income Insufficient', 'Bad Credit']);
    dialog.submit();
    expect(capturedUpdates).toEqual([
      {
        id: 10,
        request: {
          status: 'REJECTED',
          reviewComment: 'Income does not cover the rent.',
          reviewReasons: ['Income Insufficient', 'Bad Credit'],
        },
      },
    ]);
    expect(closedResults).toEqual([
      { kind: 'decision', application: { ...sparseApplication, status: 'REJECTED' } },
    ]);
  });

  it('withdraw PATCHes WITHDRAWN with its own reason set', () => {
    const fixture = setupReview('WITHDRAW');
    const dialog = fixture.componentInstance;
    dialog.form.controls.comment.setValue('Tenant found housing elsewhere.');
    dialog.form.controls.reasons.setValue(['Applicant backed out']);
    dialog.submit();
    expect(capturedUpdates).toHaveLength(1);
    expect(capturedUpdates[0].request.status).toBe('WITHDRAWN');
    expect(capturedUpdates[0].request.reviewReasons).toEqual(['Applicant backed out']);
    expect(closedResults).toHaveLength(1);
  });

  it('approve sends the comment to the approve endpoint — no reasons needed', () => {
    const fixture = setupReview('APPROVE');
    const dialog = fixture.componentInstance;
    dialog.form.controls.comment.setValue('Unit and income check out.');
    expect(dialog.form.valid).toBe(true);
    dialog.submit();
    expect(capturedApprovals).toEqual([{ id: 10, comment: 'Unit and income check out.' }]);
    expect(capturedUpdates).toHaveLength(0);
    expect(closedResults).toEqual([{ kind: 'approval', approval: approvalResult }]);
  });

  it('a server-side rejection of the decision surfaces inline and closes nothing', () => {
    const fixture = setupReview('REJECT', true);
    const dialog = fixture.componentInstance;
    dialog.form.controls.comment.setValue('Checking the failure path.');
    dialog.form.controls.reasons.setValue(['Bad Credit']);
    dialog.submit();
    expect(capturedUpdates).toHaveLength(1); // the call was made...
    expect(dialog.errorMessage()).toBe('At least one reason is required to reject an application.');
    expect(closedResults).toHaveLength(0); // ...but nothing closed
    expect(dialog.submitting()).toBe(false);
  });
});
