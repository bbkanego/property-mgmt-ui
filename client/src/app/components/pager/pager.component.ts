import { Component, computed, input, model } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

/** Rows shown per page on every result table (client-side paging — the
 *  backend endpoints take no page/size params). */
export const PAGE_SIZE = 25;

/**
 * Slice a full list down to one page. The page index is clamped, so a
 * shrinking list (filter applied, record voided) never leaves the table on
 * an empty page — it stays on the last non-empty one. Pages pair this with
 * a page signal that filters reset to 0.
 */
export function pageSlice<T>(items: T[], page: () => number): T[] {
  const lastPage = Math.max(0, Math.ceil(items.length / PAGE_SIZE) - 1);
  const current = Math.min(Math.max(page(), 0), lastPage);
  return items.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
}

/**
 * Pagination footer for result tables: "1–25 of 63" plus prev/next.
 *
 * Renders nothing while the list fits in one page, so it is safe to leave
 * in every template. `page` is a model — two-way bound with the page
 * component's signal; the pager never slices (the page does, via
 * {@link pageSlice}), it only tracks and clamps the position.
 */
@Component({
  selector: 'app-pager',
  imports: [MatIconButton, MatIcon],
  template: `
    @if (visible()) {
      <div class="pager" role="navigation" aria-label="Result pages">
        <span class="pager-range">{{ rangeStart() }}–{{ rangeEnd() }} of {{ total() }}</span>
        <span class="pager-spacer"></span>
        <button
          matIconButton
          type="button"
          [disabled]="atFirst()"
          (click)="prev()"
          aria-label="Previous page"
          data-test="pager-prev"
        >
          <mat-icon>chevron_left</mat-icon>
        </button>
        <span class="pager-page">Page {{ displayedPage() }} of {{ pageCount() }}</span>
        <button
          matIconButton
          type="button"
          [disabled]="atLast()"
          (click)="next()"
          aria-label="Next page"
          data-test="pager-next"
        >
          <mat-icon>chevron_right</mat-icon>
        </button>
      </div>
    }
  `,
  styles: [
    `
    .pager {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--ws-row-divider);
      font-size: 12px;
      color: var(--ws-text-muted);
    }
    .pager-spacer {
      flex: 1;
    }
    .pager-page {
      font-weight: 500;
      color: var(--ws-text-secondary);
      white-space: nowrap;
    }
    `,
  ],
})
export class PagerComponent {
  /** Total rows in the full (unpaged) list. */
  readonly total = input.required<number>();
  /** Current page, 0-based — two-way bound with the page component. */
  readonly page = model<number>(0);

  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  /** Hidden entirely while everything fits on one page. */
  readonly visible = computed(() => this.total() > PAGE_SIZE);
  /** Clamped for display: a shrinking list keeps the footer consistent. */
  readonly displayedPage = computed(() => Math.min(this.page(), this.pageCount() - 1) + 1);
  readonly atFirst = computed(() => this.displayedPage() === 1);
  readonly atLast = computed(() => this.displayedPage() === this.pageCount());

  readonly rangeStart = computed(() => (this.displayedPage() - 1) * PAGE_SIZE + 1);
  readonly rangeEnd = computed(() =>
    Math.min(this.total(), this.displayedPage() * PAGE_SIZE),
  );

  prev(): void {
    this.page.set(Math.max(0, this.displayedPage() - 2));
  }

  next(): void {
    this.page.set(Math.min(this.pageCount() - 1, this.displayedPage()));
  }
}
