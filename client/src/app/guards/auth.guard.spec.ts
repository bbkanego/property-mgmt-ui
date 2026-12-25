import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { firstValueFrom, of, throwError, type Observable } from 'rxjs';
import { authGuard, staffAreaGuard } from './auth.guard';
import { AuthService, type UserRole } from '../services/auth.service';

const route = {} as ActivatedRouteSnapshot;
const state = {} as RouterStateSnapshot;

/**
 * The guards only read `isAuthenticated()` and `ensureProfile()`, so a
 * plain object providing those two members is enough to drive them.
 * (AuthService's real members are branded signals; the stub is wired in
 * via useValue, which is deliberately untyped.)
 */
function stubAuth(isAuthenticated: boolean, profile: Observable<UserRole>) {
  return {
    isAuthenticated: () => isAuthenticated,
    ensureProfile: () => profile,
  };
}

/** Fresh TestBed with the stub wired in; returns the real router for URL assertions. */
function configure(auth: ReturnType<typeof stubAuth>): Router {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
  });
  return TestBed.inject(Router);
}

/** Collapses a guard result (sync UrlTree or observable) into one value. */
async function settle(result: unknown): Promise<boolean | UrlTree> {
  return result instanceof UrlTree
    ? result
    : firstValueFrom(result as Observable<boolean | UrlTree>);
}

describe('authGuard', () => {
  it('redirects to /login when no session is held', async () => {
    const router = configure(stubAuth(false, of('VIEWER')));
    const result = await settle(TestBed.runInInjectionContext(() => authGuard(route, state)));
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
  });

  it('redirects to /login when the profile cannot be read (fails closed)', async () => {
    const router = configure(stubAuth(true, throwError(new Error('GET /api/me failed'))));
    const result = await settle(TestBed.runInInjectionContext(() => authGuard(route, state)));
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
  });

  it('passes when the session is valid and the profile resolves', async () => {
    configure(stubAuth(true, of('MANAGER')));
    const result = await settle(TestBed.runInInjectionContext(() => authGuard(route, state)));
    expect(result).toBe(true);
  });
});

describe('staffAreaGuard', () => {
  it.each(['ADMIN', 'MANAGER', 'VIEWER'] as const)('lets %s through', async (role) => {
    configure(stubAuth(true, of(role)));
    const result = await settle(TestBed.runInInjectionContext(() => staffAreaGuard(route, state)));
    expect(result).toBe(true);
  });

  it('redirects applicants to /applications', async () => {
    const router = configure(stubAuth(true, of('APPLICANT')));
    const result = await settle(TestBed.runInInjectionContext(() => staffAreaGuard(route, state)));
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/applications');
  });
});
