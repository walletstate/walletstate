import type {
  AccountType,
  AssetId,
  CardSide,
  RatioGoal,
  SubjectRow,
} from '../../../../api/generated';
import {
  addAmounts,
  multiplyAmounts,
  negateAmount,
  percentOf,
  signOf,
  underOnePercent,
} from '../../../../core/entries/decimal';
import { shownAmount } from '../../../../core/entries/shown-sign';
import type { Left } from '../../../../core/analytics/unpriced';

/** One of the two sums in the card's currency. */
export interface SumFigure {
  readonly amount: string;
  /** Some amount of the currency is in the sum. */
  readonly counted: boolean;
  /** Some amount has no price, so the sum does not count it. */
  readonly unpriced: boolean;
}

export type NoPercent = 'unpriced' | 'nothingToDivide' | 'wholeBelowZero' | 'belowZero';

export type RatioFigures =
  | { readonly kind: 'nothing' }
  | {
      readonly kind: 'ratio';
      /** The percentage as it reads; null when there is none, and `reason` says why. */
      readonly percent: string | null;
      /** The percentage as a number, only to draw the arc. */
      readonly value: number | null;
      readonly reason: NoPercent | null;
      readonly state: 'met' | 'missed' | null;
    };

/** The sign of `part / whole - limit %`, for a positive whole. */
const against = (part: string, whole: string, limit: number): -1 | 0 | 1 =>
  signOf(
    addAmounts(multiplyAmounts(part, '100'), negateAmount(multiplyAmounts(whole, String(limit)))),
  );

/** Whole percent, which never reads as 100 % or the goal unless it is exactly that. */
function percentageText(part: string, whole: string, goal: number | null): string {
  if (signOf(part) > 0 && underOnePercent(part, whole)) return '<1 %';
  const rounded = percentOf(part, whole) ?? 0;
  for (const limit of goal === null ? [100] : [100, goal]) {
    const side = rounded === limit ? against(part, whole, limit) : 0;
    if (side !== 0) return `${side < 0 ? '<' : '>'}${limit} %`;
  }
  return `${rounded} %`;
}

export const onlyUnpriced = (sum: SumFigure): boolean => sum.unpriced && !sum.counted;

const noPercent = (part: SumFigure, whole: SumFigure): NoPercent | null =>
  onlyUnpriced(part) || onlyUnpriced(whole)
    ? 'unpriced'
    : signOf(whole.amount) < 0
      ? 'wholeBelowZero'
      : signOf(whole.amount) === 0
        ? 'nothingToDivide'
        : signOf(part.amount) < 0
          ? 'belowZero'
          : null;

/** What the card says of its two sums: the percentage or why there is none, and how it stands to the goal. */
export function ratioFigures(
  part: SumFigure,
  whole: SumFigure,
  goal: RatioGoal | null = null,
): RatioFigures {
  if ([part, whole].every((s) => !s.counted && !s.unpriced)) return { kind: 'nothing' };
  const reason = noPercent(part, whole);
  if (reason) return { kind: 'ratio', percent: null, value: null, reason, state: null };
  const side = goal ? against(part.amount, whole.amount, goal.percent) : 0;
  return {
    kind: 'ratio',
    percent: percentageText(part.amount, whole.amount, goal?.percent ?? null),
    value: (Number(part.amount) / Number(whole.amount)) * 100,
    reason: null,
    state: !goal ? null : (goal.kind === 'AtMost' ? side <= 0 : side >= 0) ? 'met' : 'missed',
  };
}

export interface SubjectSum extends SumFigure {
  /** What the excluded subjects have in the currency, which the sum leaves out. */
  readonly leftOut: string;
  readonly left: readonly Left[];
}

/**
 * The income or the expenses of the totals by subject without the rows of the excluded subjects. Rows without a subject
 * stay. What has no price is in another asset than the currency.
 */
export function subjectSum(
  rows: readonly SubjectRow[],
  excluded: ReadonlySet<string>,
  currency: AssetId,
  side: CardSide,
): SubjectSum {
  const type: AccountType = side === 'Income' ? 'Income' : 'Expense';
  let amount = '0';
  let leftOut = '0';
  let counted = false;
  const others = new Map<AssetId, string>();
  for (const row of rows) {
    if (row.type !== type) continue;
    const shown = shownAmount(type, row.amount);
    const out = !!row.subject && excluded.has(row.subject);
    if (row.asset !== currency) {
      if (!out) others.set(row.asset, addAmounts(others.get(row.asset) ?? '0', shown));
    } else if (out) {
      leftOut = addAmounts(leftOut, shown);
    } else {
      amount = addAmounts(amount, shown);
      counted = true;
    }
  }
  const left = [...others].map(([asset, sum]): Left => ({
    asset,
    income: side === 'Income' ? sum : '0',
    expenses: side === 'Expenses' ? sum : '0',
  }));
  return {
    amount,
    counted,
    unpriced: left.some((l) => signOf(l.income) !== 0 || signOf(l.expenses) !== 0),
    leftOut,
    left,
  };
}
