import type { PriceSeriesView, SeriesStep } from '../../api/generated';
import { axisText, manyYears } from '../../ui/chart/chart-text';
import type { LinePoint } from '../../ui/chart/line-chart';
import { pointCount } from '../analytics/series-points';
import {
  addAmounts,
  atLeastOne,
  negateAmount,
  percentOf,
  reciprocalAmount,
  roundAmount,
  signOf,
} from '../entries/decimal';
import { dateOf } from '../entries/entry-time';
import { formatAmount } from '../format/amount';
import { shiftMonths } from '../format/months';
import { presetDays } from '../analytics/period-span';
import { type PriceAsset, priceTime, sourceLabel } from './price-line';

export type ChartPeriod = '30d' | '6m' | '12m' | 'all';

/** The first day of the period that ends today; null for the whole history. */
export function periodStart(period: ChartPeriod, today: string): string | null {
  switch (period) {
    case '30d':
      return presetDays('last-30-days', today).from;
    case '6m':
      return shiftMonths(`${today.slice(0, 7)}-01`, -5);
    case '12m':
      return presetDays('last-12-months', today).from;
    case 'all':
      return null;
  }
}

const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const utc = (day: string): number => Date.parse(`${day}T00:00:00Z`);

/** The last day of the calendar step the day is in. */
function stepEnd(step: SeriesStep, day: string): string {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  switch (step) {
    case 'day':
      return day;
    case 'week':
      return iso(Date.UTC(y, m - 1, d + 6 - ((new Date(utc(day)).getUTCDay() + 6) % 7)));
    case 'month':
      return iso(Date.UTC(y, m, 0));
    case 'quarter':
      return iso(Date.UTC(y, Math.ceil(m / 3) * 3, 0));
    case 'year':
      return `${y}-12-31`;
  }
}

/** The steps of a period, the first and the last cut by it. */
export function stepSpans(step: SeriesStep, from: string, to: string) {
  const spans: { from: string; to: string }[] = [];
  for (let start = from; start <= to;) {
    const end = stepEnd(step, start);
    spans.push({ from: start, to: end < to ? end : to });
    start = iso(utc(end) + 86_400_000);
  }
  return spans;
}

/**
 * What the axis says under the steps of a price: every day of up to two months, else the months, or the years of a
 * long history, at the step that holds their first day.
 */
function axisTexts(step: SeriesStep, spans: readonly { from: string; to: string }[]): string[] {
  const first = spans[0];
  const last = spans[spans.length - 1];
  if (!first || !last) return [];
  const many = manyYears(spans);
  const months = pointCount('month', first.from, last.to);
  if (step === 'day' && months <= 2) return spans.map((s, i) => axisText('day', s, many, i === 0));
  const yearly = months > 30;
  const key = (day: string) => day.slice(0, yearly ? 4 : 7);
  return spans.map((span, i) => {
    const before = spans[i - 1];
    const starts = before
      ? key(span.to) !== key(before.to)
      : span.from.endsWith(yearly ? '-01-01' : '-01');
    if (!starts) return '';
    const of = { from: span.to, to: span.to };
    return axisText(yearly ? 'year' : 'month', of, many, false);
  });
}

export interface PriceChange {
  readonly amount: string;
  readonly percent: string;
  /** The date of the price it is compared with, as `31.12.2025`. */
  readonly since: string;
}

export interface PriceChartView {
  /** Whether there is a line to draw: two prices, the opening one included; `none` is no price up to today. */
  readonly state: 'line' | 'few' | 'none';
  /** Whether a longer period has a price this one lacks. */
  readonly more: boolean;
  /** `1 DUBHAI` and `₴` of the pair's name. */
  readonly unit: string;
  readonly counter: string;
  readonly counterAsset: PriceAsset;
  readonly latest: { readonly text: string; readonly date: string } | null;
  readonly change: PriceChange | null;
  readonly points: readonly LinePoint[];
  readonly opening: string | null;
  readonly step: SeriesStep;
}

const percentFormat = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const signed = (sign: -1 | 0 | 1): string => (sign > 0 ? '+' : sign < 0 ? '−' : '');

/**
 * The chart of a series answer. The server gives the price of the asset in the counter-asset; when the latest one is
 * below 1 the whole line is turned over, by the rule of the table applied once.
 */
export function priceChartView(
  series: PriceSeriesView,
  asset: PriceAsset,
  counter: PriceAsset,
  zone: string,
): PriceChartView {
  const opening = series.opening ?? null;
  const last = series.points.at(-1) ?? opening;
  const inverted = last !== null && !atLeastOne(last.value);
  const unitAsset = inverted ? counter : asset;
  const counterAsset = inverted ? asset : counter;
  const value = (v: string) => (inverted ? reciprocalAmount(v) : v);
  const text = (v: string) => formatAmount(roundAmount(v), counterAsset).full;

  const drawn = series.points.length + (opening ? 1 : 0);
  const state = drawn === 0 ? 'none' : drawn < 2 ? 'few' : 'line';

  let change: PriceChange | null = null;
  const base = opening ?? series.points[0];
  if (state === 'line' && base && last) {
    const from = value(base.value);
    const difference = addAmounts(value(last.value), negateAmount(from));
    const sign = signOf(difference);
    const abs = sign < 0 ? negateAmount(difference) : difference;
    const percent = percentOf(abs, from, 1) ?? 0;
    change = {
      amount: `${signed(signOf(roundAmount(abs)) === 0 ? 0 : sign)}${text(abs)}`,
      percent: `${signed(percent === 0 ? 0 : sign)}${percentFormat.format(percent)} %`,
      since: dateOf(base.at, zone),
    };
  }

  const period = series.period;
  const spans = period ? stepSpans(series.step, period.from, period.to) : [];
  const axis = axisTexts(series.step, spans);
  const byStart = new Map(series.points.map((p) => [p.from, p]));
  const points = spans.map((span, i): LinePoint => {
    const point = byStart.get(span.from);
    const step = { ...span, complete: true, axis: axis[i] ?? '' };
    if (!point) return { ...step, total: null };
    const shown = value(point.value);
    return {
      ...step,
      total: shown,
      text: text(shown),
      when: priceTime(point.at, zone),
      notes: [sourceLabel(point.source)],
      ...(point.source === 'Market'
        ? {}
        : { mark: point.source === 'Manual' ? ('manual' as const) : ('exchange' as const) }),
    };
  });

  return {
    state,
    more: opening !== null,
    unit: unitAsset.symbol ?? unitAsset.ticker,
    counter: counterAsset.symbol ?? counterAsset.ticker,
    counterAsset,
    latest: last ? { text: text(value(last.value)), date: dateOf(last.at, zone) } : null,
    change,
    points,
    opening: opening ? value(opening.value) : null,
    step: series.step,
  };
}
