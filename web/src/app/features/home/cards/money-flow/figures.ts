import type {
  AccountId,
  AccountView,
  AssetId,
  CardGrouping,
  CategoryRow,
  PlacementRow,
} from '../../../../api/generated';
import { type Side, type TreeRow, totalsView } from '../../../../core/analytics/totals-view';
import { addAmounts, negateAmount, signOf, sumAmounts } from '../../../../core/entries/decimal';
import type { FolderTree } from '../../../../core/folders/folder-tree';
import { type CheckNode, itemIds } from '../../../../core/ledger-filter/check-nodes';
import { MaxIds } from '../../../../core/ledger-filter/ledger-filter';
import { categoriesOf } from '../top-categories/top-categories';
import { compareAmounts, shareText } from '../two-levels/levels';

export type FlowKind =
  'income' | 'back' | 'sold' | 'taken' | 'expenses' | 'invested' | 'deposits' | 'returned';

/** The values of the filter a row's link puts in place of the filter's own. */
export interface FlowTarget {
  readonly dimension: 'categories' | 'assets' | 'accounts';
  readonly ids: readonly string[];
}

export interface FlowRow {
  readonly id: string;
  /** Null for the difference, which is under no heading. */
  readonly kind: FlowKind | null;
  readonly type: 'item' | 'rest' | 'several' | 'difference';
  /** Null for «Решта», «Кілька активів» and the difference, which the screen names. */
  readonly name: string | null;
  /** How many rows «Решта» holds. */
  readonly count: number;
  readonly folder: boolean;
  readonly retired: boolean;
  /** Positive. */
  readonly amount: string;
  readonly share: string;
  readonly target: FlowTarget | null;
}

export type FlowSideName = 'income' | 'expenses' | 'invested' | 'deposits';

export interface FlowUnpriced {
  readonly side: FlowSideName;
  readonly asset: AssetId;
  /** With its sign: less than zero was received, taken or refunded. */
  readonly amount: string;
}

export type DifferenceName = 'left' | 'earlier' | 'difference';

export interface FlowFigures {
  readonly from: readonly FlowRow[];
  readonly to: readonly FlowRow[];
  readonly income: string;
  readonly expenses: string;
  readonly invested: string;
  readonly deposits: string;
  /** Income less the other three, with its sign. */
  readonly difference: string;
  readonly differenceName: DifferenceName;
  readonly unpriced: readonly FlowUnpriced[];
}

export interface FlowInput {
  readonly categories: readonly CategoryRow[];
  readonly placements: readonly PlacementRow[];
  /** The currency both reads were asked in: rows of other assets have no price. */
  readonly currency: AssetId;
  readonly accounts: ReadonlyMap<AccountId, AccountView>;
  readonly trees: { readonly Income: FolderTree; readonly Expense: FolderTree };
  /** The wallet's assets and accounts with their folders, in its order. */
  readonly assetNodes: readonly CheckNode[];
  readonly accountNodes: readonly CheckNode[];
  readonly assetName: (id: AssetId) => string;
  readonly groupBy: CardGrouping;
  readonly limit: number;
  /** The filter sets more than the period. */
  readonly narrowed: boolean;
}

interface Item {
  readonly id: string;
  readonly type: 'item' | 'several';
  readonly name: string | null;
  readonly folder: boolean;
  readonly retired: boolean;
  /** Signed: as shown for categories, paid less received for what was placed. */
  readonly amount: string;
  readonly target: FlowTarget | null;
}

const target = (dimension: FlowTarget['dimension'], ids: readonly string[]): FlowTarget | null =>
  ids.length === 0 || ids.length > MaxIds ? null : { dimension, ids };

const magnitude = (amount: string): string => (signOf(amount) < 0 ? negateAmount(amount) : amount);

function categoryItems(side: Side, currency: AssetId, byFolders: boolean): readonly Item[] {
  return side.rows
    .filter((r: TreeRow) => (byFolders ? r.depth === 0 : !r.folder))
    .map((r): Item => ({
      id: r.id,
      type: 'item',
      name: r.label,
      folder: r.folder,
      retired: r.retired,
      amount: r.cells.find((c) => c.asset === currency)?.amount ?? '0',
      target: target(
        'categories',
        r.folder ? categoriesOf(side, r, currency).map((c) => c.id) : [r.id],
      ),
    }));
}

function placedItems(
  nodes: readonly CheckNode[],
  sums: ReadonlyMap<string, string>,
  byFolders: boolean,
  dimension: 'assets' | 'accounts',
  nameOf: (id: string) => string,
  retired: (id: string) => boolean,
): readonly Item[] {
  const leaf = (id: string, name: string): Item => ({
    id,
    type: 'item',
    name,
    folder: false,
    retired: retired(id),
    amount: sums.get(id) ?? '0',
    target: target(dimension, [id]),
  });
  const known = new Set(itemIds(nodes));
  const strangers = [...sums.keys()]
    .filter((id) => !known.has(id))
    .map((id) => leaf(id, nameOf(id)));
  const walk = (node: CheckNode): readonly Item[] => {
    if (!node.folder) return sums.has(node.id) ? [leaf(node.id, nameOf(node.id))] : [];
    const ids = itemIds(node.children ?? []).filter((id) => sums.has(id));
    if (ids.length === 0) return [];
    return [
      {
        id: node.id,
        type: 'item',
        name: node.label,
        folder: true,
        retired: false,
        amount: sumAmounts(ids.map((id) => sums.get(id) ?? '0')),
        target: target(
          dimension,
          ids.filter((id) => signOf(sums.get(id) ?? '0') !== 0),
        ),
      },
    ];
  };
  const inOrder = byFolders
    ? nodes.flatMap(walk)
    : itemIds(nodes).flatMap((id) => (sums.has(id) ? [leaf(id, nameOf(id))] : []));
  return [...inOrder, ...strangers];
}

const sumBy = (rows: readonly PlacementRow[], key: (r: PlacementRow) => string) => {
  const sums = new Map<string, string>();
  for (const r of rows) sums.set(key(r), addAmounts(sums.get(key(r)) ?? '0', r.amount));
  return sums;
};

/** A kind's rows, largest first and equal ones in the order given, with those over the limit as one. */
function ranked(
  kind: FlowKind,
  items: readonly Item[],
  sign: 1 | -1,
  limit: number,
): readonly Omit<FlowRow, 'share'>[] {
  const rows = items
    .filter((i) => signOf(i.amount) === sign)
    .map((i) => ({ ...i, id: `${kind}:${i.id}`, kind, count: 0, amount: magnitude(i.amount) }))
    .sort((a, b) => compareAmounts(b.amount, a.amount));
  if (rows.length <= limit + 1) return rows;
  const left = rows.slice(limit);
  return [
    ...rows.slice(0, limit),
    {
      id: `${kind}:rest`,
      kind,
      type: 'rest',
      name: null,
      count: left.length,
      folder: false,
      retired: false,
      amount: sumAmounts(left.map((r) => r.amount)),
      target: null,
    },
  ];
}

function shared(rows: readonly Omit<FlowRow, 'share'>[]): readonly FlowRow[] {
  const whole = sumAmounts(rows.map((r) => r.amount));
  return rows.map((r) => ({ ...r, share: shareText(r.amount, whole) }));
}

function unpricedOf(input: FlowInput): readonly FlowUnpriced[] {
  const { currency } = input;
  const view = totalsView({
    rows: input.categories.filter((r) => r.asset !== currency),
    accounts: input.accounts,
    trees: input.trees,
    assetOrder: [],
    compared: false,
  });
  const categories = (['income', 'expenses'] as const).flatMap((side) =>
    view.summary.map((s) => ({ side, asset: s.asset, amount: s[side].amount })),
  );
  const placed = (['invested', 'deposits'] as const).flatMap((side) => {
    const rows = input.placements.filter(
      (r) => r.asset !== currency && (r.kind === 'Deposit') === (side === 'deposits'),
    );
    // Paid and received stay apart: added up, a swap of two holdings would be nothing.
    return [1, -1].flatMap((sign) =>
      [
        ...sumBy(
          rows.filter((r) => signOf(r.amount) === sign),
          (r) => r.asset,
        ),
      ].map(([asset, amount]) => ({ side, asset: asset as AssetId, amount })),
    );
  });
  return [...categories.filter((u) => signOf(u.amount) !== 0), ...placed];
}

/** The figures of «Рух коштів»: both sides with their rows, equal in sum, and the sums above them. */
export function flowFigures(input: FlowInput): FlowFigures {
  const { currency, limit } = input;
  const byFolders = input.groupBy === 'Folders';
  const view = totalsView({
    rows: input.categories.filter((r) => r.asset === currency),
    accounts: input.accounts,
    trees: input.trees,
    assetOrder: [currency],
    compared: false,
  });
  const placements = input.placements.filter((r) => r.asset === currency);
  const income = categoryItems(view.income, currency, byFolders);
  const expenses = categoryItems(view.expenses, currency, byFolders);

  const several = sumAmounts(
    placements.filter((r) => r.kind === 'SeveralAssets').map((r) => r.amount),
  );
  const assets: readonly Item[] = [
    ...placedItems(
      input.assetNodes,
      sumBy(
        placements.filter((r) => r.kind === 'Asset'),
        (r) => r.placed ?? '',
      ),
      byFolders,
      'assets',
      (id) => input.assetName(id as AssetId),
      () => false,
    ),
    {
      id: 'several',
      type: 'several',
      name: null,
      folder: false,
      retired: false,
      amount: several,
      target: null,
    },
  ];
  const deposits = placedItems(
    input.accountNodes,
    sumBy(
      placements.filter((r) => r.kind === 'Deposit'),
      (r) => r.deposit ?? '',
    ),
    byFolders,
    'accounts',
    (id) => input.accounts.get(id as AccountId)?.name ?? id,
    (id) => input.accounts.get(id as AccountId)?.isActive === false,
  );

  const summary = view.summary[0];
  const earned = summary?.income.amount ?? '0';
  const spent = summary?.expenses.amount ?? '0';
  const invested = sumAmounts(placements.filter((r) => r.kind !== 'Deposit').map((r) => r.amount));
  const deposited = sumAmounts(placements.filter((r) => r.kind === 'Deposit').map((r) => r.amount));
  const difference = [spent, invested, deposited].reduce(
    (left, amount) => addAmounts(left, negateAmount(amount)),
    earned,
  );

  const from = [
    ...ranked('income', income, 1, limit),
    ...ranked('back', expenses, -1, limit),
    ...ranked('sold', assets, -1, limit),
    ...ranked('taken', deposits, -1, limit),
  ];
  const to = [
    ...ranked('expenses', expenses, 1, limit),
    ...ranked('invested', assets, 1, limit),
    ...ranked('deposits', deposits, 1, limit),
    ...ranked('returned', income, -1, limit),
  ];
  const rest: Omit<FlowRow, 'share'> = {
    id: 'difference',
    kind: null,
    type: 'difference',
    name: null,
    count: 0,
    folder: false,
    retired: false,
    amount: magnitude(difference),
    target: null,
  };
  if (signOf(difference) > 0) to.push(rest);
  if (signOf(difference) < 0) from.push(rest);

  return {
    from: shared(from),
    to: shared(to),
    income: earned,
    expenses: spent,
    invested,
    deposits: deposited,
    difference,
    differenceName: input.narrowed ? 'difference' : signOf(difference) < 0 ? 'earlier' : 'left',
    unpriced: unpricedOf(input),
  };
}
