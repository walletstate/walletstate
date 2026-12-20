import type { AccountId, AccountView, AssetId, CategoryRow } from '../../api/generated';
import { addAmounts, negateAmount, percentChange, signOf, sumAmounts } from '../entries/decimal';
import { shownAmount } from '../entries/shown-sign';
import { type CheckLeaf, type CheckNode, checkNodes } from '../ledger-filter/check-nodes';
import type { FolderTree } from '../folders/folder-tree';

/** One sum of a row in one asset, in the shown sign (income and expenses both read positive). */
export interface Cell {
  readonly asset: AssetId;
  readonly amount: string;
  /** The compared period's sum; null without a comparison. */
  readonly was: string | null;
  /** The change in whole percent; null when there is no comparison or the compared sum is zero or negative. */
  readonly percent: number | null;
}

export interface TreeRow {
  /** The id of the folder or of the category. */
  readonly id: string;
  readonly label: string;
  readonly folder: boolean;
  readonly retired: boolean;
  readonly depth: number;
  /** The icon picture of a category. */
  readonly icon: string | null;
  /** The folders this row is in, outermost first: a collapsed one hides the row. */
  readonly ancestors: readonly string[];
  /** One cell per asset, in the wallet's asset order. */
  readonly cells: readonly Cell[];
}

/** Expenses or income: the rows in tree order and the total of the categories. */
export interface Side {
  readonly rows: readonly TreeRow[];
  readonly total: readonly Cell[];
}

export interface SummaryFigure {
  readonly amount: string;
  readonly was: string | null;
}

export interface SummaryRow {
  readonly asset: AssetId;
  readonly income: SummaryFigure;
  readonly expenses: SummaryFigure;
  /** Income minus expenses. */
  readonly result: SummaryFigure;
}

export interface TotalsView {
  readonly summary: readonly SummaryRow[];
  readonly expenses: Side;
  readonly income: Side;
  readonly empty: boolean;
}

export interface TotalsInput {
  readonly rows: readonly CategoryRow[];
  readonly accounts: ReadonlyMap<AccountId, AccountView>;
  readonly trees: { readonly Income: FolderTree; readonly Expense: FolderTree };
  /** The wallet's assets in its order; assets it does not list come last. */
  readonly assetOrder: readonly AssetId[];
  /** Whether the answer holds a comparison. */
  readonly compared: boolean;
}

type Sums = Map<AssetId, { amounts: string[]; was: string[] }>;

interface Branch {
  readonly node: CheckNode;
  readonly sums: Sums;
  readonly children: readonly Branch[];
}

const noBranch: Sums = new Map();

function add(into: Sums, asset: AssetId, amount: string, was: string | null): void {
  const sum = into.get(asset) ?? { amounts: [], was: [] };
  sum.amounts.push(amount);
  if (was !== null) sum.was.push(was);
  into.set(asset, sum);
}

function merge(into: Sums, from: Sums): void {
  for (const [asset, sum] of from) {
    const target = into.get(asset) ?? { amounts: [], was: [] };
    target.amounts.push(...sum.amounts);
    target.was.push(...sum.was);
    into.set(asset, target);
  }
}

/** The cells of sums in the wallet's asset order, with the comparison when `compared`. */
function cellMaker(assetOrder: readonly AssetId[], compared: boolean) {
  const order = new Map(assetOrder.map((a, i) => [a, i] as const));
  const rank = (a: AssetId): number => order.get(a) ?? Number.MAX_SAFE_INTEGER;
  const byAsset = (a: AssetId, b: AssetId): number =>
    rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
  const cell = (asset: AssetId, sums: Sums): Cell => {
    const sum = sums.get(asset);
    const amount = sumAmounts(sum?.amounts ?? []);
    const was = compared ? sumAmounts(sum?.was ?? []) : null;
    return { asset, amount, was, percent: was === null ? null : percentChange(amount, was) };
  };
  const cells = (sums: Sums): Cell[] =>
    [...sums.keys()].sort(byAsset).map((asset) => cell(asset, sums));
  return { byAsset, cell, cells };
}

/**
 * The totals of an answer as the screen shows them: a summary per asset, and for expenses and income the folders and
 * categories of the wallet in tree order with the sums of everything in a folder. Income is shown as positive amounts
 * like expenses, so each ledger amount takes the sign of its account's type; a percentage is the change of the compared
 * sum, and there is none when that is zero or negative. Everything is exact decimal arithmetic.
 */
export function totalsView(input: TotalsInput): TotalsView {
  const { byAsset, cell, cells } = cellMaker(input.assetOrder, input.compared);

  const own = new Map<AccountId, Sums>();
  for (const row of input.rows) {
    const account = input.accounts.get(row.category);
    if (!account || (account.type !== 'Income' && account.type !== 'Expense')) continue;
    const sums = own.get(row.category) ?? new Map();
    add(
      sums,
      row.asset,
      shownAmount(account.type, row.amount),
      input.compared ? shownAmount(account.type, row.comparedAmount ?? '0') : null,
    );
    own.set(row.category, sums);
  }

  const side = (type: 'Income' | 'Expense'): { side: Side; sums: Sums } => {
    const leaves: CheckLeaf[] = [...input.accounts.values()]
      .filter((a) => !a.role && a.type === type && own.has(a.id))
      .map((a) => ({
        id: a.id,
        label: a.name,
        folder: a.folder ?? null,
        idx: a.idx,
        retired: !a.isActive,
      }));
    const retired = new Set(leaves.filter((l) => l.retired).map((l) => l.id as string));
    const icons = new Map(
      [...input.accounts.values()].map((a) => [a.id as string, a.icon ?? null]),
    );
    const grow = (node: CheckNode): Branch | null => {
      if (!node.folder)
        return { node, sums: own.get(node.id as AccountId) ?? noBranch, children: [] };
      const children = (node.children ?? []).flatMap((n) => grow(n) ?? []);
      if (children.length === 0) return null;
      const sums: Sums = new Map();
      for (const child of children) merge(sums, child.sums);
      return { node, sums, children };
    };
    const branches = checkNodes(input.trees[type], leaves).flatMap((n) => grow(n) ?? []);
    const rows: TreeRow[] = [];
    const walk = (branch: Branch, depth: number, ancestors: readonly string[]): void => {
      const { node } = branch;
      rows.push({
        id: node.id,
        label: node.label,
        folder: !!node.folder,
        retired: retired.has(node.id),
        depth,
        icon: node.folder ? null : (icons.get(node.id) ?? null),
        ancestors,
        cells: cells(branch.sums),
      });
      for (const child of branch.children)
        walk(child, depth + 1, node.folder ? [...ancestors, node.id] : ancestors);
    };
    for (const branch of branches) walk(branch, 0, []);
    const total: Sums = new Map();
    for (const leaf of leaves) merge(total, own.get(leaf.id as AccountId) ?? noBranch);
    return { side: { rows, total: cells(total) }, sums: total };
  };

  const expenses = side('Expense');
  const income = side('Income');

  const figure = (sums: Sums, asset: AssetId): SummaryFigure => {
    const c = cell(asset, sums);
    return { amount: c.amount, was: c.was };
  };
  const minus = (a: SummaryFigure, b: SummaryFigure): SummaryFigure => ({
    amount: addAmounts(a.amount, negateAmount(b.amount)),
    was: a.was === null || b.was === null ? null : addAmounts(a.was, negateAmount(b.was)),
  });
  const assets = [...new Set([...expenses.sums.keys(), ...income.sums.keys()])].sort(byAsset);
  const summary = assets.map((asset): SummaryRow => {
    const earned = figure(income.sums, asset);
    const spent = figure(expenses.sums, asset);
    return { asset, income: earned, expenses: spent, result: minus(earned, spent) };
  });

  return {
    summary,
    expenses: expenses.side,
    income: income.side,
    empty: expenses.side.rows.length === 0 && income.side.rows.length === 0,
  };
}

/** Whether a sum is zero (shown muted and not as a link). */
export const isZero = (amount: string): boolean => signOf(amount) === 0;

/** The change as it reads: «+19 %», «−36 %», «0 %», and «—» where there is none. */
export function percentText(percent: number | null): string {
  if (percent === null) return '—';
  if (percent === 0) return '0 %';
  return `${percent > 0 ? '+' : '−'}${Math.abs(percent)} %`;
}

/** A sum of an account or a subject: of an item of the tree, or of what has none (several accounts, no account, no subject). */
export interface GroupedRow {
  /** The id of the account or subject; null for `several` and `none`. */
  readonly key: string | null;
  readonly source: 'item' | 'several' | 'none';
  readonly type: 'Income' | 'Expense';
  readonly asset: AssetId;
  readonly amount: string;
  readonly comparedAmount?: string | null;
}

/** A row after the tree: «Кілька рахунків», «Без рахунку» or «Без об'єкта». It is never a link. */
export interface LooseRow {
  readonly kind: 'several' | 'none';
  readonly cells: readonly Cell[];
}

export interface GroupedSide {
  /** Folders and items in tree order, the same rows as a side by category. */
  readonly rows: readonly TreeRow[];
  readonly loose: readonly LooseRow[];
  /** Everything of the side: the items of the tree and the loose rows. */
  readonly total: readonly Cell[];
}

export interface GroupedView {
  readonly expenses: GroupedSide;
  readonly income: GroupedSide;
  /** Ids of the answer that the tree does not hold (not loaded yet): their sums wait for a reload. */
  readonly unknown: readonly string[];
  readonly empty: boolean;
}

export interface GroupedInput {
  readonly rows: readonly GroupedRow[];
  /** The wallet's folders and items of this kind in tree order. */
  readonly nodes: readonly CheckNode[];
  readonly icons: ReadonlyMap<string, string | null>;
  readonly assetOrder: readonly AssetId[];
  readonly compared: boolean;
}

/**
 * The tables by account or by subject: the wallet's tree with the sums of everything in a folder (the same rows,
 * columns and signs as by category), then the rows that belong to no item. A tree item without a sum is left out, and
 * so is a folder without any. The sums of ids the tree does not know yet have no row but count in the total, so that it
 * always equals the total by category.
 */
export function groupedView(input: GroupedInput): GroupedView {
  const { cells } = cellMaker(input.assetOrder, input.compared);
  const known = new Set<string>();
  const mark = (nodes: readonly CheckNode[]): void => {
    for (const n of nodes) {
      if (n.folder) mark(n.children ?? []);
      else known.add(n.id);
    }
  };
  mark(input.nodes);

  const unknown = new Set<string>();
  const sums = (type: 'Income' | 'Expense') => {
    const own = new Map<string, Sums>();
    const loose = new Map<'several' | 'none', Sums>();
    const strangers: Sums = new Map();
    for (const row of input.rows) {
      if (row.type !== type) continue;
      let target: Sums;
      if (row.source === 'item' && row.key !== null) {
        if (known.has(row.key)) {
          target = own.get(row.key) ?? new Map();
          own.set(row.key, target);
        } else {
          unknown.add(row.key);
          target = strangers;
        }
      } else {
        const kind = row.source === 'several' ? 'several' : 'none';
        target = loose.get(kind) ?? new Map();
        loose.set(kind, target);
      }
      add(
        target,
        row.asset,
        shownAmount(type, row.amount),
        input.compared ? shownAmount(type, row.comparedAmount ?? '0') : null,
      );
    }
    return { own, loose, strangers };
  };

  const side = (type: 'Income' | 'Expense'): GroupedSide => {
    const { own, loose, strangers } = sums(type);
    const grow = (node: CheckNode): Branch | null => {
      if (!node.folder) {
        const mine = own.get(node.id);
        return mine ? { node, sums: mine, children: [] } : null;
      }
      const children = (node.children ?? []).flatMap((n) => grow(n) ?? []);
      if (children.length === 0) return null;
      const all: Sums = new Map();
      for (const child of children) merge(all, child.sums);
      return { node, sums: all, children };
    };
    const rows: TreeRow[] = [];
    const walk = (branch: Branch, depth: number, ancestors: readonly string[]): void => {
      const { node } = branch;
      rows.push({
        id: node.id,
        label: node.label,
        folder: !!node.folder,
        retired: !!node.retired,
        depth,
        icon: node.folder ? null : (input.icons.get(node.id) ?? null),
        ancestors,
        cells: cells(branch.sums),
      });
      for (const child of branch.children)
        walk(child, depth + 1, node.folder ? [...ancestors, node.id] : ancestors);
    };
    for (const branch of input.nodes.flatMap((n) => grow(n) ?? [])) walk(branch, 0, []);
    const total: Sums = new Map();
    for (const mine of own.values()) merge(total, mine);
    for (const mine of loose.values()) merge(total, mine);
    merge(total, strangers);
    return {
      rows,
      loose: (['several', 'none'] as const).flatMap((kind) => {
        const mine = loose.get(kind);
        return mine ? [{ kind, cells: cells(mine) }] : [];
      }),
      total: cells(total),
    };
  };

  const expenses = side('Expense');
  const income = side('Income');
  return {
    expenses,
    income,
    unknown: [...unknown].sort(),
    empty:
      unknown.size === 0 &&
      expenses.rows.length + expenses.loose.length + income.rows.length + income.loose.length === 0,
  };
}
