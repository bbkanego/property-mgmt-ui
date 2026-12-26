import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { GoogleCallbackComponent } from './google-callback.component';
import { AuthService, type LoginResponse } from '../../services/auth.service';

const loginResponse: LoginResponse = {
  accessToken: 'token',
  tokenType: 'Bearer',
  expiresIn: 3600,
};

interface Harness {
  fixture: ComponentFixture<GoogleCallbackComponent>;
  calls: string[];
  navigations: unknown[][];
}

/**
 * Mounts the component with AuthService/Router stand-ins that record every
 * call. The query params simulate Google's redirect back to the callback
 * route; omit `code` to simulate Google's own error redirect.
 */
function setupComponent(
  complete: (code: string) => Observable<LoginResponse> = () => of(loginResponse),
  isApplicant = false,
  query: Record<string, string> = { code: 'the-code', state: 'the-state' },
): Harness {
  const calls: string[] = [];
  const navigations: unknown[][] = [];

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [GoogleCallbackComponent],
    providers: [
      provideNoopAnimations(),
      {
        provide: AuthService,
        useValue: {
          completeGoogleSignIn: (code: string) => {
            calls.push(code);
            return complete(code);
          },
          isApplicant: () => isApplicant,
        },
      },
      { provide: Router, useValue: { navigate: (commands: unknown[]) => navigations.push(commands) } },
      // The component reads the authorization code from the query params.
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
    ],
  });
  const fixture = TestBed.createComponent(GoogleCallbackComponent);
  fixture.detectChanges(); // ngOnInit runs the exchange
  return { fixture, calls, navigations };
}

/** Text of the error paragraph, or null when none is shown. */
function errorText(fixture: ComponentFixture<GoogleCallbackComponent>): string | null {
  const node = fixture.nativeElement.querySelector('[data-test="google-callback-error"]') as HTMLElement | null;
  return node?.textContent ?? null;
}

describe('GoogleCallbackComponent', () => {
  it('exchanges the code and sends staff to the dashboard', () => {
    const { fixture, calls, navigations } = setupComponent();
    const component = fixture.componentInstance;

    expect(calls).toEqual(['the-code']);
    expect(navigations).toEqual([['/dashboard']]);
    expect(component.processing()).toBe(false);
    expect(component.failed()).toBe(false);
  });

  it('sends applicants straight to the applications flow', () => {
    const { fixture, navigations } = setupComponent(() => of(loginResponse), true);

    // Google-provisioned accounts are APPLICANTs (an existing staff account
    // matched by email would land in the dashboard instead).
    expect(navigations).toEqual([['/applications']]);
  });

  it('surfaces the backend message when the exchange is rejected', () => {
    const { fixture, navigations } = setupComponent(() =>
      throwError(
        new HttpErrorResponse({
          status: 400,
          error: {
            error: 'invalid_request',
            message: 'The sign-in request expired or was already used. Please try again from the sign-in page.',
          },
        }),
      ),
    );

    expect(errorText(fixture)).toBe(
      'The sign-in request expired or was already used. Please try again from the sign-in page.',
    );
    expect(fixture.componentInstance.failed()).toBe(true);
    expect(navigations).toHaveLength(0);
  });

  it('surfaces a locally interrupted sign-in (missing saved state)', () => {
    const { fixture, navigations } = setupComponent(() =>
      throwError(new Error('The Google sign-in was interrupted. Please start it again from the sign-in page.')),
    );

    // apiErrorMessage() passes plain Errors through, so the friendly
    // message reaches the card untouched.
    expect(errorText(fixture)).toContain('interrupted');
    expect(navigations).toHaveLength(0);
  });

  it('shows an error when Google redirects back without a code', () => {
    // Google's own failure redirect: ?error=access_denied, no code.
    const { fixture, calls, navigations } = setupComponent(() => of(loginResponse), false, {
      error: 'access_denied',
    });

    expect(calls).toHaveLength(0); // nothing was exchanged
    expect(errorText(fixture)).toContain('was not completed');
    expect(navigations).toHaveLength(0);
  });
});
