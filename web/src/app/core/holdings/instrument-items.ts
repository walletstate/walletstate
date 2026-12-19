import type {
  DepositOverview,
  HoldingOverview,
  HoldingPayment,
  SchedulePeriod,
} from '../../api/generated';
import { signOf } from '../entries/decimal';

/** One thing to record: a deposit's accrual or a holding's payment. */
export type DueItem =
  | {
      readonly kind: 'deposit';
      readonly date: string;
      readonly deposit: DepositOverview;
      readonly period: SchedulePeriod;
    }
  | {
      readonly kind: 'holding';
      readonly date: string;
      readonly holding: HoldingOverview;
      readonly payment: HoldingPayment;
    };

/** The due deposit accruals and holding payments of the active subjects, oldest first (a deposit before a holding on the same day). */
export function dueItems(
  deposits: readonly DepositOverview[],
  holdings: readonly HoldingOverview[],
): readonly DueItem[] {
  const items: DueItem[] = [
    ...deposits.flatMap((deposit) =>
      deposit.due.map((period): DueItem => ({ kind: 'deposit', date: period.to, deposit, period })),
    ),
    ...holdings.flatMap((holding) =>
      holding.due.map((payment): DueItem => ({
        kind: 'holding',
        date: payment.date,
        holding,
        payment,
      })),
    ),
  ];
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

/** A deposit maturing or a bond being redeemed inside the window. */
export type MaturityItem =
  | { readonly kind: 'deposit'; readonly date: string; readonly deposit: DepositOverview }
  | { readonly kind: 'holding'; readonly date: string; readonly holding: HoldingOverview };

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The deposit maturities and bond redemptions from today to `days` ahead, nearest first. `today` is the
 * current day in the wallet's zone; bonds that are no longer held are left out.
 */
export function maturityItems(
  deposits: readonly DepositOverview[],
  holdings: readonly HoldingOverview[],
  today: string,
  days: number,
): readonly MaturityItem[] {
  const within = (date: string): boolean => date >= today && date <= addDays(today, days);
  const items: MaturityItem[] = [
    ...deposits.flatMap((deposit): MaturityItem[] =>
      deposit.nextMaturity && within(deposit.nextMaturity)
        ? [{ kind: 'deposit', date: deposit.nextMaturity, deposit }]
        : [],
    ),
    ...holdings.flatMap((holding): MaturityItem[] =>
      holding.bond && signOf(holding.units) > 0 && within(holding.bond.maturesOn)
        ? [{ kind: 'holding', date: holding.bond.maturesOn, holding }]
        : [],
    ),
  ];
  return items.sort((a, b) => a.date.localeCompare(b.date));
}
