import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { RegisterComponent } from './register.component';
import { AuthService, type LoginResponse } from '../../services/auth.service';

const loginResponse: LoginResponse = {
  accessToken: 'token',
  tokenType: 'Bearer',
  expiresIn: 3600,
};

/** One captured AuthService.register() invocation. */
interface RegisterCall {
  username: string;
  email: string | null;
  password: string;
}

interface Harness {
  fixture: ComponentFixture<RegisterComponent>;
  calls: RegisterCall[];
  navigations: unknown[][];
}

/**
 * Mounts the component with AuthService/Router stand-ins that record every
 * call, so specs can assert on what (if anything) reached the API.
 */
function setupComponent(
  register: (username: string, email: string | null, password: string) => Observable<LoginResponse> = () =>
    of(loginResponse),
): Harness {
  const calls: RegisterCall[] = [];
  const navigations: unknown[][] = [];

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [RegisterComponent],
    providers: [
      provideNoopAnimations(),
      {
        provide: AuthService,
        useValue: {
          register: (username: string, email: string | null, password: string) => {
            calls.push({ username, email, password });
            return register(username, email, password);
          },
        },
      },
      { provide: Router, useValue: { navigate: (commands: unknown[]) => navigations.push(commands) } },
      // RouterLink (the "Sign in" link) only needs ActivatedRoute to exist.
      { provide: ActivatedRoute, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(RegisterComponent);
  fixture.detectChanges();
  return { fixture, calls, navigations };
}

/** Submit and flush change detection so the template reflects the result. */
function submit(fixture: ComponentFixture<RegisterComponent>): void {
  fixture.componentInstance.onSubmit();
  fixture.detectChanges();
}

/** Fill the form signals with a valid submission. */
function fillValid(component: RegisterComponent): void {
  component.username.set('newapplicant');
  component.email.set('newapplicant@example.com');
  component.password.set('applicant123');
  component.confirmPassword.set('applicant123');
}

/** Text of the error paragraph, or null when none is shown. */
function errorText(fixture: ComponentFixture<RegisterComponent>): string | null {
  const node = fixture.nativeElement.querySelector('[data-test="register-error"]') as HTMLElement | null;
  return node?.textContent ?? null;
}

describe('RegisterComponent', () => {
  it('rejects an invalid submission before touching the API', () => {
    const { fixture, calls } = setupComponent();
    const component = fixture.componentInstance;

    // Username too short.
    component.username.set('ab');
    component.password.set('applicant123');
    component.confirmPassword.set('applicant123');
    submit(fixture);
    expect(errorText(fixture)).toContain('3–64');

    // Password too short.
    component.username.set('newapplicant');
    component.password.set('short');
    component.confirmPassword.set('short');
    submit(fixture);
    expect(errorText(fixture)).toContain('8–72');

    // Malformed email.
    component.password.set('applicant123');
    component.confirmPassword.set('applicant123');
    component.email.set('not-an-email');
    submit(fixture);
    expect(errorText(fixture)).toContain("doesn't look right");

    // Confirmation mismatch.
    component.email.set('newapplicant@example.com');
    component.confirmPassword.set('different123');
    submit(fixture);
    expect(errorText(fixture)).toContain("don't match");

    // Nothing was sent to the backend in any of these cases.
    expect(calls).toHaveLength(0);
  });

  it('registers the account and lands in the applications flow', () => {
    const { fixture, calls, navigations } = setupComponent();
    fillValid(fixture.componentInstance);
    submit(fixture);

    expect(calls).toEqual([
      { username: 'newapplicant', email: 'newapplicant@example.com', password: 'applicant123' },
    ]);
    // Registration always creates an APPLICANT account → straight to filing.
    expect(navigations).toEqual([['/applications']]);
    expect(fixture.componentInstance.submitting()).toBe(false);
  });

  it('sends null for an empty email (the backend treats it as optional)', () => {
    const { fixture, calls } = setupComponent();
    fixture.componentInstance.username.set('newapplicant');
    fixture.componentInstance.email.set('');
    fixture.componentInstance.password.set('applicant123');
    fixture.componentInstance.confirmPassword.set('applicant123');
    submit(fixture);

    expect(calls).toEqual([
      { username: 'newapplicant', email: null, password: 'applicant123' },
    ]);
  });

  it('surfaces the backend message when the username is taken', () => {
    const { fixture } = setupComponent(() =>
      throwError(
        new HttpErrorResponse({
          status: 409,
          error: { error: 'conflict', message: 'That username is already taken.' },
        }),
      ),
    );
    fillValid(fixture.componentInstance);
    submit(fixture);

    expect(errorText(fixture)).toBe('That username is already taken.');
    // The form re-enables itself after a failed submit.
    expect(fixture.componentInstance.submitting()).toBe(false);
  });
});
