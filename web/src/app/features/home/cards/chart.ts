import type { ApiError, DaySpan, SeriesStep } from '../../../api/generated';
import { periodDays } from '../../../core/analytics/period-span';
import { spanText } from '../../../core/analytics/span-text';
import { stepNames } from '../../../core/analytics/currency-options';
import { dayKey } from '../../../core/entries/entry-time';
import type { ApiFailure } from '../../../core/http/api-failure';
import { periodName, periodText } from '../../../core/ledger-filter/ledger-chips';
import type { LedgerFilter } from '../../../core/ledger-filter/ledger-filter';
import type { CardData } from '../card-data';
import type { CardResult } from './card-result';
import { failedWith } from './filter';

/** The name of a chart's period, and the dates a preset covers (the answer's, else those of today). */
export function chartPeriod(
  filter: LedgerFilter,
  answered: DaySpan | null | undefined,
  data: CardData,
): { readonly period: string; readonly dates: string | null } {
  if (!filter.period) return { period: periodText(filter), dates: null };
  const days = answered ?? periodDays(filter, dayKey(Date.now(), data.zone()));
  return {
    period: periodName(filter.period),
    dates: days.from && days.to ? spanText({ from: days.from, to: days.to }) : null,
  };
}

/**
 * What a failed chart question says about the card: a step too small for the period, a currency the wallet cannot see
 * and a wallet without a reporting currency are states of the card, anything else a failure to retry.
 */
export function chartFailure(
  failure: ApiFailure<ApiError>,
  step: SeriesStep | null | undefined,
): CardResult {
  if (failedWith(failure, 'SeriesTooLong'))
    return { kind: 'stepTooSmall', step: step ? stepNames[step] : '' };
  if (failedWith(failure, 'AssetNotFound')) return { kind: 'currencyGone' };
  if (failedWith(failure, 'ValuationAssetRequired')) return { kind: 'noChartCurrency' };
  return { kind: 'failed', failure };
}
