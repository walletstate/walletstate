import type { SeriesStep } from '../../api/generated';
import { spanText } from '../../core/analytics/span-text';

const parts = (iso: string): { year: number; month: number; day: number } => {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return { year, month, day };
};

const at = (iso: string): Date => {
  const { year, month, day } = parts(iso);
  return new Date(Date.UTC(year, month - 1, day));
};

const monthName = (iso: string): string =>
  new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', month: 'long' }).format(at(iso));

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The first three letters of the month's name: «лип», «сер». */
const monthShort = (iso: string): string => monthName(iso).slice(0, 3);

const quarterOf = (iso: string): number => Math.floor((parts(iso).month - 1) / 3) + 1;

/** The points of a chart as the texts name them. `from` and `to` are the days the step covers. */
export interface Span {
  readonly from: string;
  readonly to: string;
}

/** What the axis says under a step: «5», «7 гру», «гру», «4 кв.», «2026». */
export function axisText(step: SeriesStep, span: Span, manyYears: boolean, first: boolean): string {
  const { year, day } = parts(span.from);
  const yy = String(year % 100).padStart(2, '0');
  switch (step) {
    case 'day':
      return first || day === 1 ? `${day} ${monthShort(span.from)}` : String(day);
    case 'week':
      return `${day} ${monthShort(span.from)}`;
    case 'month':
      return manyYears ? `${monthShort(span.from)} ${yy}` : monthShort(span.from);
    case 'quarter': {
      const q = $localize`:@@chart.quarterShort:Q${quarterOf(span.from)}:quarter:`;
      return manyYears ? `${q} ${yy}` : q;
    }
    case 'year':
      return String(year);
  }
}

/** The dates of a step in full: «1–13 грудня 2026». */
export const whenText = (span: Span): string => spanText(span);

/** The first column of the table: «Грудень 2026», «5 грудня 2026», «7–13 грудня 2026», «2026». */
export function rowText(step: SeriesStep, span: Span): string {
  const { year } = parts(span.from);
  switch (step) {
    case 'day':
    case 'week':
      return spanText(span);
    case 'month':
      return `${capital(monthName(span.from))} ${year}`;
    case 'quarter':
      return $localize`:@@chart.quarterRow:Q${quarterOf(span.from)}:quarter: ${year}:year:`;
    case 'year':
      return String(year);
  }
}

/** What the step's column in the table is called. */
export function stepName(step: SeriesStep): string {
  switch (step) {
    case 'day':
      return $localize`:@@chart.step.dayOne:Day`;
    case 'week':
      return $localize`:@@chart.step.weekOne:Week`;
    case 'month':
      return $localize`:@@chart.step.monthOne:Month`;
    case 'quarter':
      return $localize`:@@chart.step.quarterOne:Quarter`;
    case 'year':
      return $localize`:@@chart.step.yearOne:Year`;
  }
}

/** «by days»: how a chart's text name says its step. */
export function byStep(step: SeriesStep): string {
  switch (step) {
    case 'day':
      return $localize`:@@chart.by.day:by days`;
    case 'week':
      return $localize`:@@chart.by.week:by weeks`;
    case 'month':
      return $localize`:@@chart.by.month:by months`;
    case 'quarter':
      return $localize`:@@chart.by.quarter:by quarters`;
    case 'year':
      return $localize`:@@chart.by.year:by years`;
  }
}

/** A date as `31.12.2025`. */
export const shortDate = (iso: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(at(iso));

/** Whether the spans of the points are of more than one year. */
export const manyYears = (spans: readonly Span[]): boolean =>
  new Set(spans.map((s) => parts(s.from).year)).size > 1;
