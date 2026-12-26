import { Routes } from '@angular/router';
import { authGuard, staffAreaGuard } from './guards/auth.guard';

/**
 * Every page route lazy-loads its component so the initial bundle stays
 * small. The shared dialog components + datepickers (used by six pages)
 * are split into per-page/shared chunks by the bundler instead of
 * shipping upfront. Landing and login are small and needed immediately,
 * but they are lazy-loaded too so nothing page-specific is in the shell
 * bundle.
 *
 * Access control (UX layer — the server re-checks every request):
 *   - `authGuard` on every workspace route: a valid session with a
 *     resolved role is required (no token or unreadable profile → /login).
 *   - `staffAreaGuard` on the staff-only pages (properties, owners,
 *     leases, billing, maintenance, payouts): applicants are redirected
 *     to /applications; all other roles pass. Applicants keep Dashboard
 *     and Applications only.
 */
export const routes: Routes = [
  {
    path: '',
    loadComponent: async () =>
      (await import('./pages/landing/landing.component')).LandingComponent,
  },
  {
    path: 'login',
    loadComponent: async () =>
      (await import('./pages/login/login.component')).LoginComponent,
  },
  {
    // Public: new applicants self-register here (backend provisions an
    // APPLICANT account and returns a signed-in token).
    path: 'register',
    loadComponent: async () =>
      (await import('./pages/register/register.component')).RegisterComponent,
  },
  {
    // Public: Google redirects back here after authorization with
    // ?code=...&state=...; the page exchanges them for an app session via
    // the backend (which owns the OAuth exchange). No guard: the session
    // doesn't exist yet — this route creates it.
    path: 'auth/google/callback',
    loadComponent: async () =>
      (await import('./pages/google-callback/google-callback.component')).GoogleCallbackComponent,
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadComponent: async () =>
      (await import('./pages/dashboard/dashboard.component')).DashboardComponent,
  },
  {
    path: 'properties',
    canActivate: [authGuard, staffAreaGuard],
    loadComponent: async () =>
      (await import('./pages/properties/properties.component')).PropertiesComponent,
  },
  {
    path: 'properties/:id',
    canActivate: [authGuard, staffAreaGuard],
    loadComponent: async () =>
      (await import('./pages/property-detail/property-detail.component')).PropertyDetailComponent,
  },
  {
    path: 'owners',
    canActivate: [authGuard, staffAreaGuard],
    loadComponent: async () =>
      (await import('./pages/owners/owners.component')).OwnersComponent,
  },
  {
    path: 'applications',
    canActivate: [authGuard],
    loadComponent: async () =>
      (await import('./pages/applications/applications.component')).ApplicationsComponent,
  },
  {
    path: 'leases',
    canActivate: [authGuard, staffAreaGuard],
    loadComponent: async () =>
      (await import('./pages/leases/leases.component')).LeasesComponent,
  },
  {
    path: 'billing',
    canActivate: [authGuard, staffAreaGuard],
    loadComponent: async () =>
      (await import('./pages/billing/billing.component')).BillingComponent,
  },
  {
    path: 'maintenance',
    canActivate: [authGuard, staffAreaGuard],
    loadComponent: async () =>
      (await import('./pages/maintenance/maintenance.component')).MaintenanceComponent,
  },
  {
    path: 'payouts',
    canActivate: [authGuard, staffAreaGuard],
    loadComponent: async () =>
      (await import('./pages/payouts/payouts.component')).PayoutsComponent,
  },
  { path: '**', redirectTo: '' },
];
