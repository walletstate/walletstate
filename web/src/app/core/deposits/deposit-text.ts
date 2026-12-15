import type { DepositTerms, InterestPeriod, SchedulePeriod, Term } from '../../api/generated';

/** The three-letter months of the mockups; the translation is one comma-separated list. */
const months = (): string[] =>
  $localize`:@@date.monthsShort:Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec`.split(',');

function format(iso: string, withYear: boolean): string {
  const [y, m, d] = iso.split('-').map(Number);
  const day = `${d} ${months()[(m ?? 1) - 1]}`;
  return withYear ? `${day} ${y}` : day;
}

/** A date (`2027-03-06`) as «6 бер 2027». */
export const shortDate = (iso: string): string => format(iso, true);

/** A date as «6 бер», where the year is clear from the context. */
export const dayMonth = (iso: string): string => format(iso, false);

/** A schedule period as «6 жов – 6 лис», with years when its ends fall in different years. */
export function periodText(period: Pick<SchedulePeriod, 'from' | 'to'>): string {
  const same = period.from.slice(0, 4) === period.to.slice(0, 4);
  return same
    ? `${dayMonth(period.from)} – ${dayMonth(period.to)}`
    : `${shortDate(period.from)} – ${shortDate(period.to)}`;
}

/** A percentage as «14 %» or «13,5 %»: trailing zeros dropped, a decimal comma. */
export function percentText(rate: string): string {
  const [whole = '0', fraction = ''] = rate.trim().split('.');
  const kept = fraction.replace(/0+$/, '');
  return `${whole}${kept ? `,${kept}` : ''} %`;
}

export function termText(term: Term | null | undefined, autoRenew: boolean): string {
  if (!term) return $localize`:@@deposit.noTerm:No term`;
  const count = term.count;
  const text =
    term.unit === 'Month'
      ? $localize`:@@deposit.termMonths:${count}:count: mo.`
      : $localize`:@@deposit.termDays:${count}:count: d.`;
  return autoRenew ? $localize`:@@deposit.termRenews:${text}:term:, renews` : text;
}

export function interestPeriodText(period: InterestPeriod): string {
  switch (period) {
    case 'Monthly':
      return $localize`:@@deposit.periodMonthly:Monthly`;
    case 'Quarterly':
      return $localize`:@@deposit.periodQuarterly:Quarterly`;
    case 'AtMaturity':
      return $localize`:@@deposit.periodAtMaturity:At maturity`;
  }
}

export const interestToText = (interestTo: DepositTerms['interestTo']): string =>
  interestTo === 'Capitalize'
    ? $localize`:@@deposit.capitalized:capitalized`
    : $localize`:@@deposit.paidOut:paid out`;

export const dayCountText = (dayCount: DepositTerms['dayCount']): string =>
  dayCount === 'Actual365'
    ? $localize`:@@deposit.dayCount365:actual / 365`
    : $localize`:@@deposit.dayCountActual:actual / actual`;

/** The total of the tax rates, as «23 %», without float arithmetic noise. */
export function taxTotal(taxes: DepositTerms['taxes']): string {
  const scaled = taxes.reduce((n, t) => n + Math.round(Number(t.rate) * 10000), 0);
  return percentText(String(scaled / 10000));
}
