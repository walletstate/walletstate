import { type ElementRef, type Signal, effect, untracked } from '@angular/core';

/**
 * Scrolls the page to its start when `filter` changes while the filter column is shown: the result is then read from the
 * top, and the column, which has a scroll of its own, stays as it is. Call it in an injection context.
 */
export function startAfterChange(
  page: () => ElementRef<HTMLElement> | undefined,
  column: Signal<boolean>,
  filter: () => unknown,
): void {
  let last: string | null = null;
  effect(() => {
    const now = JSON.stringify(filter());
    const changed = last !== null && now !== last;
    last = now;
    if (!changed || !untracked(column)) return;
    const area = untracked(page)?.nativeElement.closest('.scroll-area');
    if (area) area.scrollTop = 0;
  });
}
