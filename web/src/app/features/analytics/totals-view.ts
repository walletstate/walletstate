import type { AccountId, AccountView, AssetId, CategoryRow } from '../../api/generated';
import {
  addAmounts,
  negateAmount,
  percentChange,
  signOf,
  sumAmounts,
} from '../../core/entries/decimal';
import { shownAmount } from '../../core/entries/shown-sign';
import { type CheckLeaf, type CheckNode, checkNodes } from '../../core/ledger-filter/check-nodes';
import type { FolderTree } from '../../core/folders/folder-tree';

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

/**
 * The totals of an answer as the screen shows them: a summary per asset, and for expenses and income the folders and
 * categories of the wallet in tree order with the sums of everything in a folder. Income is shown as positive amounts
 * like expenses, so each ledger amount takes the sign of its account's type; a percentage is the change of the compared
 * sum, and there is none when that is zero or negative. Everything is exact decimal arithmetic.
 */
export function totalsView(input: TotalsInput): TotalsView {
  const order = new Map(input.assetOrder.map((a, i) => [a, i] as const));
  const rank = (a: AssetId): number => order.get(a) ?? Number.MAX_SAFE_INTEGER;
  const byAsset = (a: AssetId, b: AssetId): number =>
    rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);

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

  const cell = (asset: AssetId, sums: Sums): Cell => {
    const sum = sums.get(asset);
    const amount = sumAmounts(sum?.amounts ?? []);
    const was = input.compared ? sumAmounts(sum?.was ?? []) : null;
    return { asset, amount, was, percent: was === null ? null : percentChange(amount, was) };
  };
  const cells = (sums: Sums): Cell[] =>
    [...sums.keys()].sort(byAsset).map((asset) => cell(asset, sums));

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
