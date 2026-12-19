import type { HoldingOverview } from '../../../api/generated';

/** Maturities this many days ahead are listed under «Погашення». */
export const MaturityDays = 60;

/** The bond holdings, the nearest maturity first; bonds without terms last. */
export function byMaturity(holdings: readonly HoldingOverview[]): HoldingOverview[] {
  return holdings
    .filter((h) => h.kind === 'Bond')
    .sort((a, b) => (a.bond?.maturesOn ?? '9999').localeCompare(b.bond?.maturesOn ?? '9999'));
}

/** The fund and stock holdings: those with something to record first, then the nearest next payment, then by name. */
export function fundsAndStocks(holdings: readonly HoldingOverview[]): HoldingOverview[] {
  const key = (h: HoldingOverview): string =>
    h.due.length > 0 ? '0' : (h.nextPayment?.date ?? '9999-99-99');
  return holdings
    .filter((h) => h.kind === 'Fund' || h.kind === 'Stock')
    .sort(
      (a, b) =>
        key(a).localeCompare(key(b)) || a.subject.name.localeCompare(b.subject.name, 'uk-UA'),
    );
}
