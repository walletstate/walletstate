import type { Params } from '@angular/router';

import {
  addAmounts,
  multiplyAmounts,
  negateAmount,
  percentOf,
  signOf,
  sumAmounts,
  underOnePercent,
} from '../../../../core/entries/decimal';

/** A part has its own sector in a group when it is this high there and this large among all. */
const MaxShown = 5;
const LeastPercent = 2;

/** A group or a part of one, before it is known whether it fits. */
export interface LevelItem {
  readonly key: string;
  readonly name: string;
  readonly link: readonly string[] | null;
  readonly query?: Params;
  readonly retired: boolean;
  readonly amount: string;
}

export interface LevelRow {
  readonly key: string;
  /** Null for what did not fit, which `rest` counts. */
  readonly name: string | null;
  readonly rest: number | null;
  readonly link: readonly string[] | null;
  readonly query?: Params;
  readonly retired?: boolean;
  readonly amount: string;
  readonly share: string;
}

export interface LevelGroup extends LevelRow {
  readonly retired: boolean;
  /** Set for a folder, which has an icon. */
  readonly folder?: boolean;
  /** Empty for a group that is one sector on both rings and for the groups that did not fit. */
  readonly parts: readonly LevelRow[];
}

export const compareAmounts = (a: string, b: string): number =>
  signOf(addAmounts(a, negateAmount(b)));

/** The share of a sector in all of them, in whole percent. */
export const shareText = (part: string, whole: string): string =>
  underOnePercent(part, whole) ? '<1 %' : `${percentOf(part, whole)} %`;

export const levelRow = (item: LevelItem, sectors: string): LevelRow => ({
  key: item.key,
  name: item.name,
  rest: null,
  link: item.link,
  ...(item.query ? { query: item.query } : {}),
  ...(item.retired ? { retired: true } : {}),
  amount: item.amount,
  share: shareText(item.amount, sectors),
});

export function restRow(items: readonly LevelItem[], sectors: string): LevelRow {
  const amount = sumAmounts(items.map((i) => i.amount));
  return {
    key: 'rest',
    name: null,
    rest: items.length,
    link: null,
    amount,
    share: shareText(amount, sectors),
  };
}

/** The parts of a group that have their own sector, largest first, and the others as one; a single one left over stays itself. */
export function partRows(parts: readonly LevelItem[], sectors: string): readonly LevelRow[] {
  const least = multiplyAmounts(sectors, `${LeastPercent}`);
  const shown = parts.filter(
    (p, i) =>
      i === 0 || (i < MaxShown && compareAmounts(multiplyAmounts(p.amount, '100'), least) >= 0),
  );
  const left = parts.filter((p) => !shown.includes(p));
  return left.length > 1
    ? [...shown.map((p) => levelRow(p, sectors)), restRow(left, sectors)]
    : parts.map((p) => levelRow(p, sectors));
}
