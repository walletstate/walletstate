import type { AssetId, FlowPoint, NetWorthPoint } from '../../api/generated';
import { signOf, sumAmounts } from '../entries/decimal';
import type { AmountAsset } from '../format/amount';

export interface UnpricedItem {
  readonly id: AssetId;
  readonly unit: AmountAsset;
  readonly amount: string;
  /** What the amount is, where income and expenses are told apart. */
  readonly note: string | null;
}

const sideNote = (side: 'income' | 'expenses'): string =>
  side === 'income'
    ? $localize`:@@analytics.unpriced.income:(income)`
    : $localize`:@@analytics.unpriced.expenses:(expenses)`;

/** What has no price at one point of net worth. */
export function pointUnpriced(
  point: Pick<NetWorthPoint, 'unconverted'> | undefined,
  assetOf: (id: AssetId) => AmountAsset,
): readonly UnpricedItem[] {
  return (point?.unconverted ?? []).map((u) => ({
    id: u.asset,
    unit: assetOf(u.asset),
    amount: u.amount,
    note: null,
  }));
}

/** What has no price in an asset: the income and the expenses of it that no figure counts. */
export interface Left {
  readonly asset: AssetId;
  readonly income: string;
  readonly expenses: string;
}

export type Side = 'income' | 'expenses';

/** How a note names the side of an amount: «(витрати)» under a chart of its own, a bare word in a card. */
export type SideNotes = (side: Side) => string;

/**
 * The items of what has no price, one per asset and shown side that is not zero. Income and expenses are told apart by a
 * note when both are shown (and, with `always`, whenever more than one side can be).
 */
export function leftItems(
  left: readonly Left[],
  assetOf: (id: AssetId) => AmountAsset,
  shown: readonly Side[] = ['expenses', 'income'],
  notes: SideNotes = sideNote,
  always = false,
): readonly UnpricedItem[] {
  return left.flatMap(({ asset, income, expenses }) => {
    const unit = assetOf(asset);
    const sides = shown
      .map((side) => ({ side, amount: side === 'income' ? income : expenses }))
      .filter((s) => signOf(s.amount) !== 0);
    const tell = always ? shown.length > 1 : sides.length > 1;
    return sides.map(({ side, amount }) => ({
      id: asset,
      unit,
      amount,
      note: tell ? notes(side) : null,
    }));
  });
}

/**
 * What the points have no price for, per asset, summed over the points of the shown sides; income and expenses are
 * told apart where both are there.
 */
export function flowUnpriced(
  points: readonly Pick<FlowPoint, 'unconverted'>[],
  assetOf: (id: AssetId) => AmountAsset,
  shown: readonly Side[] = ['expenses', 'income'],
  notes: SideNotes = sideNote,
  always = false,
): readonly UnpricedItem[] {
  const assets = [...new Set(points.flatMap((p) => p.unconverted.map((u) => u.asset)))];
  const sum = (asset: AssetId, side: Side) =>
    sumAmounts(
      points.flatMap((p) => p.unconverted.filter((u) => u.asset === asset).map((u) => u[side])),
    );
  return leftItems(
    assets.map((asset) => ({
      asset,
      income: sum(asset, 'income'),
      expenses: sum(asset, 'expenses'),
    })),
    assetOf,
    shown,
    notes,
    always,
  );
}
