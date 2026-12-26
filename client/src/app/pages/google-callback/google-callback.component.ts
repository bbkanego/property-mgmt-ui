import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { AuthService } from '../../services/auth.service';
import { apiErrorMessage } from '../../utils/api';

/**
 * Landing page for the Google sign-in redirect (public route).
 *
 * Google returns here with `?code=...&state=...` once the user authorizes.
 * The state token AuthService.startGoogleSignIn() persisted in
 * sessionStorage is presented back along with the code; the backend
 * verifies it server-side, exchanges the code at Google (its client secret
 * never reaches this browser), provisions or matches the account, and
 * issues the app's own JWT — the same LoginResponse shape every other
 * sign-in flow returns, so the session is stored identically and the role
 * is primed before this page routes anywhere.
 *
 * On success the user lands where their role belongs (applicants in the
 * applications flow, everyone else in the dashboard). On any failure —
 * denied consent, an upstream Google error, or an expired/replayed state —
 * an error card explains what happened and links back to the sign-in page
 * to start over.
 */
@Component({
  selector: 'app-google-callback',
  imports: [RouterLink, MatButton, MatCard, MatCardContent, MatIcon],
  templateUrl: './google-callback.component.html',
  styleUrl: './google-callback.component.scss',
})
export class GoogleCallbackComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** True while the code exchange is in flight. */
  readonly processing = signal(true);
  /** The failure message to show; null until (unless) something went wrong. */
  readonly errorMessage = signal<string | null>(null);

  /** Whether the exchange failed — the card shows the error instead of the spinner. */
  readonly failed = computed(() => this.errorMessage() !== null);

  ngOnInit(): void {
    const code = this.route.snapshot.queryParamMap.get('code');
    if (!code) {
      // Google redirects here with ?error=... when the user denied consent
      // or something went wrong upstream — there is nothing to exchange.
      this.processing.set(false);
      this.errorMessage.set('Google sign-in was not completed. Please try again from the sign-in page.');
      return;
    }

    this.auth.completeGoogleSignIn(code).subscribe({
      next: () => {
        this.processing.set(false);
        // completeGoogleSignIn() primed the role like login() does: route
        // by it, exactly as the login page does after a successful sign-in.
        const destination = this.auth.isApplicant() ? '/applications' : '/dashboard';
        this.router.navigate([destination]);
      },
      error: (err) => {
        this.processing.set(false);
        // The backend's user-facing message (e.g. expired/replayed state,
        // or "Google could not complete the sign-in").
        this.errorMessage.set(apiErrorMessage(err));
      },
    });
  }
}
