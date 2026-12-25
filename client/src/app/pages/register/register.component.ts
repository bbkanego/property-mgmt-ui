import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatFormField, MatLabel, MatHint } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';

/**
 * Self-service registration for new applicants.
 *
 * Posts to the backend's POST /api/auth/register, which provisions an
 * APPLICANT-role account (staff roles stay administrator-provisioned) and
 * returns a signed-in token — the same LoginResponse shape login() uses.
 * On success the new user is dropped straight into the applications flow.
 *
 * The client-side checks below mirror the backend's RegisterRequest limits
 * (username 3–64, password 8–72, optional email); the server re-validates
 * every request regardless, and its messages (e.g. "That username is
 * already taken.") surface through apiErrorMessage().
 */
@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink, MatFormField, MatLabel, MatHint, MatInput, MatButton, MatCard, MatCardContent, MatIcon],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly username = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  /** Loose format check for the optional email; the backend re-validates. */
  private static readonly EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  onSubmit(): void {
    const username = this.username().trim();
    const email = this.email().trim();
    const password = this.password();

    if (!username || username.length < 3 || username.length > 64) {
      this.errorMessage.set('Username must be 3–64 characters.');
      return;
    }
    if (email !== '' && !RegisterComponent.EMAIL_PATTERN.test(email)) {
      this.errorMessage.set('That email address doesn\'t look right.');
      return;
    }
    if (password.length < 8 || password.length > 72) {
      this.errorMessage.set('Password must be 8–72 characters.');
      return;
    }
    if (password !== this.confirmPassword()) {
      this.errorMessage.set('Passwords don\'t match.');
      return;
    }

    this.errorMessage.set(null);
    this.submitting.set(true);

    this.auth.register(username, email === '' ? null : email, password).subscribe({
      next: () => {
        this.submitting.set(false);
        // Registration always creates an APPLICANT account, and register()
        // primes the role like login() does: go straight to filing.
        this.router.navigate(['/applications']);
      },
      error: (err) => {
        this.submitting.set(false);
        // Show the backend's user-facing message (e.g. 409 duplicate).
        this.errorMessage.set(apiErrorMessage(err));
      },
    });
  }
}
