import { Component, inject, signal, effect, computed } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, NavigationEnd, RouterOutlet } from '@angular/router';
import { MatIcon } from '@angular/material/icon';
import { catchError, filter, of } from 'rxjs';
import { AuthService, type UserProfile } from '../../services/auth.service';
import { labelize } from '../../utils/format';

interface NavLink {
  path: string;
  label: string;
  icon: string;
  exact: boolean;
}

interface NavSection {
  id: string;
  label: string;
  links: NavLink[];
}

/**
 * Maps known path segments to human labels; anything else (property IDs,
 * lease numbers, …) is displayed as-is, which suits muted ID styling.
 */
const SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  properties: 'Properties',
  owners: 'Owners',
  applications: 'Applications',
  leases: 'Leases',
  billing: 'Billing',
  maintenance: 'Maintenance',
  payouts: 'Payouts',
  login: 'Sign in',
  register: 'Create account',
};

/**
 * Workspace shell: a Linear/Asana-style three-column layout — sidebar nav,
 * a slim header (breadcrumbs / search / sidebar toggle), and a white canvas
 * around the router outlet.
 *
 * The chrome is hidden on the landing ('') and login routes, which keep
 * their own full-width presentation.
 */
@Component({
  selector: 'app-workspace-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatIcon],
  templateUrl: './workspace-shell.component.html',
  styleUrl: './workspace-shell.component.scss',
})
export class WorkspaceShellComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  /** Whether the sidebar + header chrome is hidden (landing / login). */
  readonly chromeHidden = signal(false);

  /** Breadcrumb segments derived from the current URL. */
  readonly breadcrumbSegments = signal<string[]>([]);

  /** Whether the sidebar is collapsed via the header toggle (desktop). */
  readonly sidebarCollapsed = signal(false);

  /** Narrow viewport (≤1024px): the sidebar becomes an overlay drawer. */
  readonly isMobile = signal(false);

  /** Overlay drawer state (mobile only); closed by default. */
  readonly drawerOpen = signal(false);

  /** Open/closed state of the collapsible nav sections. */
  private readonly openSections = signal<Set<string>>(new Set(['manage', 'operate']));

  /** Identity behind the current token (null when signed out or unavailable). */
  readonly profile = signal<UserProfile | null>(null);

  /** Initial avatar letter for the signed-in user. */
  readonly initials = computed(() => {
    const user = this.profile();
    const name = user?.username ?? user?.email ?? '';
    return name.length > 0 ? name.charAt(0).toUpperCase() : '?';
  });

  readonly overviewLinks: NavLink[] = [
    { path: '/dashboard', label: 'Dashboard', icon: 'dashboard', exact: true },
  ];

  /**
   * Sidebar nav sections for the current role. Staff see Manage +
   * Operations; applicants see Applications only (every other page is
   * route-restricted to staff anyway — hiding the links keeps the nav
   * honest about where they can actually go).
   */
  readonly sections = computed<NavSection[]>(() => {
    const manage: NavSection = {
      id: 'manage',
      label: 'Manage',
      links: [
        { path: '/properties', label: 'Properties', icon: 'home_work', exact: false },
        { path: '/owners', label: 'Owners', icon: 'group', exact: true },
        { path: '/applications', label: 'Applications', icon: 'assignment', exact: true },
      ],
    };
    const operate: NavSection = {
      id: 'operate',
      label: 'Operations',
      links: [
        { path: '/leases', label: 'Leases', icon: 'description', exact: true },
        { path: '/billing', label: 'Billing', icon: 'receipt_long', exact: true },
        { path: '/maintenance', label: 'Maintenance', icon: 'handyman', exact: true },
        { path: '/payouts', label: 'Payouts', icon: 'payments', exact: true },
      ],
    };
    return this.auth.isApplicant()
      ? [
          {
            id: 'manage',
            label: 'Manage',
            links: [{ path: '/applications', label: 'Applications', icon: 'assignment', exact: true }],
          },
        ]
      : [manage, operate];
  });

  /** Display label for the role badge (null while signed out or unresolved). */
  roleLabel(): string | null {
    const role = this.auth.userRole();
    return role === null ? null : labelize(role);
  }

  constructor() {
    // Derive chrome visibility and breadcrumbs from every navigation.
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(({ urlAfterRedirects }) => {
        const segments = (urlAfterRedirects ?? '').split('/').filter((s) => s.length > 0);
        const first = segments[0] ?? '';
        this.chromeHidden.set(first === '' || first === 'login' || first === 'register');
        this.breadcrumbSegments.set(segments.map((s) => SEGMENT_LABELS[s] ?? s));
        // Navigating away closes the mobile drawer.
        this.drawerOpen.set(false);
      });

    // Overlay drawer on narrow viewports: track the breakpoint and reset the
    // drawer when it flips so the sidebar never stays stuck open.
    const query = window.matchMedia('(max-width: 1024px)');
    this.isMobile.set(query.matches);
    query.addEventListener('change', (event: MediaQueryListEvent) => {
      this.isMobile.set(event.matches);
      this.drawerOpen.set(false);
    });

    // (Re)load the identity whenever the auth state flips (login / logout).
    effect(() => {
      if (this.auth.isAuthenticated()) {
        this.auth
          .me()
          .pipe(catchError(() => of(null)))
          .subscribe((user) => this.profile.set(user));
      } else {
        this.profile.set(null);
      }
    });
  }

  /** Whether a collapsible nav section is expanded. */
  sectionOpen(id: string): boolean {
    return this.openSections().has(id);
  }

  toggleSection(id: string): void {
    const open = new Set(this.openSections());
    if (open.has(id)) {
      open.delete(id);
    } else {
      open.add(id);
    }
    this.openSections.set(open);
  }

  /** Collapse/expand the sidebar from the header toggle (drawer on mobile). */
  toggleSidebar(): void {
    if (this.isMobile()) {
      this.drawerOpen.update((open) => !open);
    } else {
      this.sidebarCollapsed.update((collapsed) => !collapsed);
    }
  }

  /** Clears the token and returns to the landing page. */
  signOut(): void {
    this.auth.logout();
    this.profile.set(null);
    void this.router.navigate(['/']);
  }
}
