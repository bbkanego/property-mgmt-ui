import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, switchMap, mapTo, map, of } from 'rxjs';
import { API_BASE_URL } from '../config';

/** Response shape of the BFF's (dummy) login endpoint. */
export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

/** Role names, mirroring the backend `Role` enum (exact wire values). */
export type UserRole = 'ADMIN' | 'MANAGER' | 'VIEWER' | 'APPLICANT';

/** Identity behind the current access token, as returned by GET /api/me. */
export interface UserProfile {
  subject: string;
  username: string | null;
  email: string | null;
  scope: string | null;
  expiresAt: number | null;
  /**
   * Caller's role (backend `Role` enum). May be absent on older servers;
   * missing or unknown values fail closed to VIEWER (see normalizeRole()).
   */
  role?: UserRole;
}

/**
 * Authentication state and token handling.
 *
 * OAuth provisioning notes
 * ------------------------
 * `login()` currently calls the BFF's dummy login endpoint, which issues a
 * short-lived JWT. It is a stand-in for the real OAuth authorization-code
 * flow: when the identity provider is available, replace this with a
 * redirect to the provider's authorization endpoint and exchange the
 * resulting authorization code for an access token (typically via the BFF,
 * so client secrets never reach the browser). Token refresh would hook in
 * here as well.
 *
 * Whatever token ends up in `accessToken` is attached to every API request
 * by `authInterceptor` as `Authorization: Bearer <token>`.
 */
/** Persisted session shape stored in sessionStorage. */
interface StoredSession {
  token: string;
  /** Epoch ms when the token expires (login `expiresIn` + login time). */
  expiresAt: number;
}

/** sessionStorage key holding the persisted session. */
const SESSION_STORAGE_KEY = 'propmax.session';

/** A restored token is dropped if it expires within this window (ms). */
const EXPIRY_MARGIN_MS = 30_000;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  /**
   * Current access token, or null when signed out.
   *
   * The signal is seeded from sessionStorage so a page refresh keeps the
   * user signed in; the value is rewritten on login and removed on logout.
   */
  private readonly accessToken = signal<string | null>(restoreStoredSession());

  /** Read-only view of the current token (used by the interceptor and pages). */
  readonly token = this.accessToken.asReadonly();

  /** Whether a token is currently held. */
  readonly isAuthenticated = computed(() => this.accessToken() !== null);

  /**
   * Resolved role of the current user, or null when signed out or the
   * profile hasn't been fetched yet. Guards resolve the role via
   * ensureProfile() before consulting this; missing/unknown roles
   * normalize to VIEWER.
   */
  private readonly role = signal<UserRole | null>(null);

  /** Read-only view of the resolved role (badge, nav, pages). */
  readonly userRole = this.role.asReadonly();

  /** Whether the signed-in user is an applicant (self-service only). */
  readonly isApplicant = computed(() => this.role() === 'APPLICANT');

  /** Whether the user holds a staff role (ADMIN, MANAGER, or VIEWER). */
  readonly isStaff = computed(
    () => this.role() === 'ADMIN' || this.role() === 'MANAGER' || this.role() === 'VIEWER',
  );

  /**
   * Whether the user may perform write actions. Server matrix: ADMIN and
   * MANAGER only — viewer is read-only, applicant is limited to filing
   * applications. Mirrors the backend's @PreAuthorize checks; the server
   * stays the source of truth.
   */
  readonly canWrite = computed(() => this.role() === 'ADMIN' || this.role() === 'MANAGER');

  /** Whether the user may review applications (screen/reject/withdraw/approve). */
  readonly canReviewApplications = computed(
    () => this.role() === 'ADMIN' || this.role() === 'MANAGER',
  );

  /** Whether the user may file applications (server matrix: ADMIN, MANAGER, APPLICANT). */
  readonly canSubmitApplications = computed(
    () => this.role() === 'ADMIN' || this.role() === 'MANAGER' || this.role() === 'APPLICANT',
  );

  /**
   * Sign in: posts credentials to the BFF, stores the returned JWT in
   * memory AND sessionStorage (survives refresh), and records its expiry.
   * TODO: swap for the OAuth authorization-code flow (see notes above).
   */
  login(username: string, password: string): Observable<LoginResponse> {
    return this.signIn(`${API_BASE_URL}/api/auth/login`, { username, password });
  }

  /**
   * Self-service registration: posts to /api/auth/register, which provisions
   * an APPLICANT account and returns a token for it in the same LoginResponse
   * shape login() uses. The session is stored exactly as after login, so the
   * new user lands signed in and can file applications immediately.
   *
   * Email is optional (the backend column is nullable); pass null to skip it.
   */
  register(username: string, email: string | null, password: string): Observable<LoginResponse> {
    return this.signIn(`${API_BASE_URL}/api/auth/register`, { username, email, password });
  }

  /**
   * Shared POST + session handling for login and register: both hand back a
   * LoginResponse, so storing the token and priming the profile is identical.
   */
  private signIn(
    url: string,
    body: { username: string; email?: string | null; password: string },
  ): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(url, body)
      .pipe(
        tap((response) => {
          this.accessToken.set(response.accessToken);
          // New token: the role must be re-derived for this session.
          this.role.set(null);
          persistSession({
            token: response.accessToken,
            expiresAt: Date.now() + response.expiresIn * 1000,
          });
        }),
        // Prime the role (GET /api/me) before the call resolves so the
        // post-login redirect and first guarded navigation see it.
        switchMap((response) => this.ensureProfile().pipe(mapTo(response))),
      );
  }

  /** Identity behind the current bearer token (GET /api/me). */
  me(): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${API_BASE_URL}/api/me`);
  }

  /**
   * Resolves the caller's role, fetching GET /api/me when it isn't known
   * yet (e.g. a page refresh restored a stored token). Emits the resolved
   * role; request errors propagate so guards can fail closed to /login.
   */
  ensureProfile(): Observable<UserRole> {
    const known = this.role();
    if (known !== null) {
      return of(known);
    }
    return this.me().pipe(
      map((profile) => {
        const normalized = normalizeRole(profile.role);
        this.role.set(normalized);
        return normalized;
      }),
    );
  }

  /** Clears the stored token and resolved role from memory and sessionStorage (no server-side revocation in the dummy flow). */
  logout(): void {
    this.accessToken.set(null);
    this.role.set(null);
    clearSession();
  }
}

/**
 * Reads a still-valid token from sessionStorage.
 *
 * sessionStorage is tab-scoped and cleared when the tab closes, which suits
 * a short-lived JWT: the session survives a refresh but not a new visit.
 * Expired (or near-expiry) entries are dropped so a dead token never comes
 * back. All access is guarded because sessionStorage is unavailable in
 * non-browser contexts (unit tests, SSR).
 */
function restoreStoredSession(): string | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const session: StoredSession = JSON.parse(raw);
    const valid =
      typeof session.token === 'string' &&
      session.token.length > 0 &&
      session.expiresAt > Date.now() + EXPIRY_MARGIN_MS;
    return valid ? session.token : null;
  } catch {
    return null;
  }
}

/** Writes the session to sessionStorage (best-effort). */
function persistSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Persistence unavailable: the session simply won't survive a refresh.
  }
}

/** Removes the persisted session. */
function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Nothing to clean up when sessionStorage is unavailable.
  }
}

/** Role values accepted from the server; anything else fails closed. */
const VALID_ROLES: readonly UserRole[] = ['ADMIN', 'MANAGER', 'VIEWER', 'APPLICANT'];

/**
 * Maps a wire role to a known UserRole, defaulting to VIEWER when the
 * field is missing or unrecognized — the same fail-closed behavior the
 * backend applies to legacy tokens without a role claim.
 */
function normalizeRole(role: string | undefined): UserRole {
  const known = VALID_ROLES.find((candidate) => candidate === role);
  return known ?? 'VIEWER';
}
