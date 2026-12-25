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
 * Posts credentials to the BFF's `/api/auth/login` endpoint (proxied to the
 * backend) and stores the returned JWT. The token is then attached to every
 * subsequent API call by the auth interceptor as
 * `Authorization: Bearer <token>`. New users without an account can jump to
 * `/register`, which provisions an APPLICANT account.
 *
 * OAuth provisioning notes
 * ------------------------
 * The AuthService.login() call is the single seam where this could later be
 * swapped for an OAuth redirect + authorization-code exchange (via the BFF)
 * without touching this page.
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
      error: (err) => {
        this.submitting.set(false);
        // Surface the backend's message (e.g. "Invalid username or password")
        // rather than a generic failure string.
        this.errorMessage.set(apiErrorMessage(err));
      },
    });
  }
}
