import { shiftMonths } from '../format/months';
import type { PeriodPreset } from '../ledger-filter/ledger-filter';

/** The local days a period covers; an end that is open is null. */
export interface PeriodDays {
  readonly from: string | null;
  readonly to: string | null;
}

const addDays = (iso: string, days: number): string => {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

const monthStart = (iso: string): string => `${iso.slice(0, 7)}-01`;

const weekday = (iso: string): number => {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};

/** The days a preset covers on `today`, by the rules of `wallets-ledger-filter`: `this-*` and the sliding ones end today. */
export function presetDays(preset: PeriodPreset, today: string): PeriodDays {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'this-week':
      return { from: addDays(today, -weekday(today)), to: today };
    case 'this-month':
      return { from: monthStart(today), to: today };
    case 'last-month': {
      const first = shiftMonths(monthStart(today), -1);
      return { from: first, to: addDays(monthStart(today), -1) };
    }
    case 'last-30-days':
      return { from: addDays(today, -29), to: today };
    case 'last-12-months':
      return { from: shiftMonths(monthStart(today), -11), to: today };
    case 'this-year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'last-year': {
      const year = Number(today.slice(0, 4)) - 1;
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    }
  }
}

/** The days of a filter's period: the preset's on `today`, or the range it holds. */
export function periodDays(
  period: {
    readonly period: PeriodPreset | null;
    readonly from: string | null;
    readonly to: string | null;
  },
  today: string,
): PeriodDays {
  return period.period ? presetDays(period.period, today) : { from: period.from, to: period.to };
}
