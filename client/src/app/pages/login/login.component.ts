import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { AuthService } from '../../services/auth.service';

/**
 * Dummy login page.
 *
 * Posts credentials to the BFF's placeholder `/api/auth/login` endpoint and
 * stores the returned JWT. The token is then attached to every subsequent
 * API call by the auth interceptor as `Authorization: Bearer <token>`.
 *
 * OAuth provisioning notes
 * ------------------------
 * This page is deliberately minimal because it will be replaced by (or sit
 * alongside) the real OAuth flow: a redirect to the identity provider's
 * authorization endpoint, with the authorization code exchanged for an
 * access token (via the BFF). The AuthService.login() call is the single
 * seam where that swap happens.
 */
@Component({
  selector: 'app-login',
  imports: [FormsModule, MatFormField, MatLabel, MatInput, MatButton, MatCard, MatCardContent, MatIcon],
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

  /** Any non-empty credentials are accepted by the dummy endpoint for now. */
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
      error: () => {
        this.submitting.set(false);
        this.errorMessage.set(
          'Sign-in failed. Make sure the server is running (npm run dev inside server/).',
        );
      },
    });
  }
}
