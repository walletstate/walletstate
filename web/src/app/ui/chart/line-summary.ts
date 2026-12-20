import type { NetWorthSeries } from '../../api/generated';
import { dayBefore } from '../../core/analytics/series-points';
import { percentText } from '../../core/analytics/totals-view';
import { addAmounts, negateAmount, percentChange } from '../../core/entries/decimal';
import { shortDate } from './chart-text';

/** The last value of a line and its change since the opening one, as an amount and in whole percent. */
export interface LineSummary {
  readonly total: string;
  readonly change: {
    readonly amount: string;
    readonly percent: string;
    /** The day the opening value is of, as `31.12.2025`. */
    readonly since: string;
  } | null;
}

/** The summary of a net worth series; null without points. A line without an opening value has no change. */
export function lineSummary(series: NetWorthSeries | null | undefined): LineSummary | null {
  const last = series?.points.at(-1);
  if (!series || !last) return null;
  const opening = series.opening?.total ?? null;
  const from = series.period?.from;
  if (opening === null || !from) return { total: last.total, change: null };
  return {
    total: last.total,
    change: {
      amount: addAmounts(last.total, negateAmount(opening)),
      percent: percentText(percentChange(last.total, opening)),
      since: shortDate(dayBefore(from)),
    },
  };
}
