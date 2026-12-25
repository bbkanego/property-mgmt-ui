import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../services/auth.service';

/**
 * Route guard: requires a valid session with a resolved role.
 *
 * Fails closed: no token, or an unreadable profile (GET /api/me error),
 * redirects to /login. The role is resolved here (via
 * AuthService.ensureProfile()), so guards and nav never see a half-known
 * identity — a missing or unknown role is treated as VIEWER by the
 * service, the same fail-closed behavior the backend applies to legacy
 * tokens.
 *
 * Like every UI gate, this is UX only: the server remains the source of
 * truth and re-checks every request.
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  return auth
    .ensureProfile()
    .pipe(
      map(() => true),
      catchError(() => of(router.createUrlTree(['/login']))),
    );
};

/**
 * Route guard: staff-only area (properties, owners, leases, billing,
 * maintenance, payouts). Applicants are redirected to /applications;
 * every other role passes.
 *
 * Must be listed AFTER authGuard on a route, so the session and role are
 * already resolved (and cached) by the time this runs.
 */
export const staffAreaGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.ensureProfile().pipe(
    map((role) => (role === 'APPLICANT' ? router.createUrlTree(['/applications']) : true)),
  );
};
