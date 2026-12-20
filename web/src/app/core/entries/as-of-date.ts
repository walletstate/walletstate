import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import { dayKey } from './entry-time';

/** Whether a string is a real calendar date written `2026-11-30`. */
export function isDay(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const made = new Date(Date.UTC(y, m - 1, d));
  return made.getUTCFullYear() === y && made.getUTCMonth() === m - 1 && made.getUTCDate() === d;
}

/** A date that is before today in the zone; today, a later date and anything that is not a date give null. */
export function pastDay(
  value: string | null | undefined,
  zone: string,
  now: number = Date.now(),
): string | null {
  return isDay(value) && value < dayKey(now, zone) ? value : null;
}

/** `30.11.2026` for a date `2026-11-30`. */
export function dottedDay(day: string): string {
  return day.split('-').reverse().join('.');
}

/** Writes the date of the figures into the address (`?date=2026-11-30`, nothing meaning today), keeping the other parameters. */
@Injectable({ providedIn: 'root' })
export class AsOfRoute {
  private readonly router = inject(Router);

  set(date: string | null, replace = false): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: { date },
      queryParamsHandling: 'merge',
    });
  }
}

/**
 * When a date field commits what it holds. A browser fires `change` on every keystroke that completes a value (typing
 * 2025 gives 0002-…, 0020-…, 0202-…, 2025-…), so a `change` that follows a keystroke is only held; Enter or leaving the
 * field commits it. A `change` with no keystroke before it (the picker, a script) commits at once.
 */
export class DateFieldCommit {
  private typing = false;

  constructor(private readonly commit: (field: HTMLInputElement) => void) {}

  keydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.typing = false;
      this.commit(event.target as HTMLInputElement);
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey) this.typing = true;
  }

  change(field: HTMLInputElement): void {
    if (!this.typing) this.commit(field);
  }

  blur(field: HTMLInputElement): void {
    if (!this.typing) return;
    this.typing = false;
    this.commit(field);
  }
}
