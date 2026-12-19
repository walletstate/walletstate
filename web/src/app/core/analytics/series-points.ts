import type { SeriesStep } from '../../api/generated';
import { SeriesSteps } from './view-address';

/** The most points a series may have; the server refuses more. */
export const MaxSeriesPoints = 400;

const parts = (iso: string): { year: number; month: number; day: number } => {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return { year, month, day };
};

const dayNumber = (iso: string): number => {
  const { year, month, day } = parts(iso);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
};

/** Days from Monday of the week the date is in (the epoch day 0 was a Thursday). */
const weekIndex = (iso: string): number => Math.floor((dayNumber(iso) + 3) / 7);

/** How many calendar steps of this kind a period of whole local dates touches, both ends included. */
export function pointCount(step: SeriesStep, from: string, to: string): number {
  const a = parts(from);
  const b = parts(to);
  switch (step) {
    case 'day':
      return dayNumber(to) - dayNumber(from) + 1;
    case 'week':
      return weekIndex(to) - weekIndex(from) + 1;
    case 'month':
      return (b.year - a.year) * 12 + b.month - a.month + 1;
    case 'quarter':
      return (
        (b.year - a.year) * 4 + Math.floor((b.month - 1) / 3) - Math.floor((a.month - 1) / 3) + 1
      );
    case 'year':
      return b.year - a.year + 1;
  }
}

/**
 * The steps that can be chosen for a period: those that give at most `MaxSeriesPoints` points. Without a known
 * period (an end is open, nothing loaded yet) every step is offered, and `SeriesTooLong` tells the rest.
 */
export function stepsFor(
  period: { from?: string | null; to?: string | null } | null,
): readonly SeriesStep[] {
  if (!period?.from || !period.to) return SeriesSteps;
  const { from, to } = period;
  return SeriesSteps.filter((step) => pointCount(step, from, to) <= MaxSeriesPoints);
}

/** The local date before `iso`. */
export function dayBefore(iso: string): string {
  const { year, month, day } = parts(iso);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}
