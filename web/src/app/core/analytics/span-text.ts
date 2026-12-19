import type { DaySpan } from '../../api/generated';

const parts = (iso: string): { year: number; month: number; day: number } => {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return { year, month, day };
};

const at = (iso: string): Date => {
  const { year, month, day } = parts(iso);
  return new Date(Date.UTC(year, month - 1, day));
};

const format = (iso: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', ...options }).format(at(iso));

const monthName = (iso: string): string =>
  format(iso, { day: 'numeric', month: 'long' }).replace(/^\d+\s*/, '');

/**
 * A span of local dates as people read it: «1–13 грудня 2026», «1 листопада – 13 грудня 2026», «з 1 січня 2026»,
 * «до 30 листопада 2026». `withYear` false leaves the year out (a column heading when every date is of one year).
 */
export function spanText(span: DaySpan, withYear = true): string {
  const { from, to } = span;
  const year = (iso: string) => (withYear ? ` ${parts(iso).year}` : '');
  const full = (iso: string) => `${parts(iso).day} ${monthName(iso)}${year(iso)}`;
  if (from && to) {
    if (from === to) return full(from);
    const a = parts(from);
    const b = parts(to);
    if (a.year === b.year && a.month === b.month)
      return `${a.day}–${b.day} ${monthName(to)}${year(to)}`;
    if (a.year === b.year || !withYear)
      return `${a.day} ${monthName(from)} – ${b.day} ${monthName(to)}${year(to)}`;
    return `${full(from)} – ${full(to)}`;
  }
  if (from) return $localize`:@@analytics.span.from:from ${full(from)}:date:`;
  if (to) return $localize`:@@analytics.span.to:to ${full(to)}:date:`;
  return $localize`:@@analytics.span.all:all time`;
}

/** Whether every date of the spans is of one year. */
export function oneYear(...spans: readonly (DaySpan | null | undefined)[]): boolean {
  const years = new Set(
    spans.flatMap((s) => [s?.from, s?.to]).flatMap((d) => (d ? [parts(d).year] : [])),
  );
  return years.size <= 1;
}
