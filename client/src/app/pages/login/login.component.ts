import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';

/**
 * Sign-in page.
 *
 * Password sign-in posts credentials to the backend's `/api/auth/login`
 * endpoint and stores the returned JWT; the token is then attached to every
 * subsequent API call by the auth interceptor as
 * `Authorization: Bearer <token>`. New users without an account can jump to
 * `/register`, which provisions an APPLICANT account.
 *
 * "Continue with Google" starts the OAuth authorization-code flow:
 * AuthService.startGoogleSignIn() fetches the authorization URL from the
 * backend (which also issues the single-use state token) and the browser
 * navigates there. Google redirects back to `/auth/google/callback`, where
 * the code is exchanged for an app session — the client secret never
 * reaches this page.
 */
@Component({
  selector: 'app-login',
  imports: [
    FormsModule,
    RouterLink,
    MatFormField,
    MatLabel,
    MatInput,
    MatButton,
    MatCard,
    MatCardContent,
    MatIcon,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly username = signal('');
  readonly password = signal('');
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  /** Posts the credentials and, on success, routes by role. */
  onSubmit(): void {
    const username = this.username().trim();
    const password = this.password();

    if (!username || !password) {
      this.errorMessage.set('Username and password are required.');
      return;
    }

    this.errorMessage.set(null);
    this.submitting.set(true);

    this.auth.login(username, password).subscribe({
      next: () => {
        this.submitting.set(false);
        // login() primes the role before resolving: applicants land in
        // their application pipeline, staff land in the dashboard.
        const destination = this.auth.isApplicant() ? '/applications' : '/dashboard';
        this.router.navigate([destination]);
      },
      error: (err) => {
        this.submitting.set(false);
        // Surface the backend's message (e.g. "Invalid username or password")
        // rather than a generic failure string.
        this.errorMessage.set(apiErrorMessage(err));
      },
    });
  }

  /**
   * Starts the Google sign-in: fetches the authorization URL (and state,
   * persisted by the service) and hands the browser to Google with a
   * full-page navigation — the OAuth round-trip leaves the SPA and returns
   * via the /auth/google/callback route.
   */
  startGoogle(): void {
    this.errorMessage.set(null);
    this.submitting.set(true);

    this.auth.startGoogleSignIn().subscribe({
      next: (response) => {
        this.submitting.set(false);
        window.location.href = response.url;
      },
      error: (err) => {
        // e.g. the backend's "not configured" 400, shown as-is.
        this.submitting.set(false);
        this.errorMessage.set(apiErrorMessage(err));
      },
    });
  }
}
