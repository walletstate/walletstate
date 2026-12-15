import type { AccountId, AccountView, AssetId, ReportRow } from '../../../api/generated';
import { addAmounts, negateAmount, signOf, sumAmounts } from '../../../core/entries/decimal';

/** Accounts by id, system accounts included. */
export type Accounts = ReadonlyMap<AccountId, AccountView>;

type Side = 'income' | 'expense' | 'other';

function sideOf(account: AccountView | undefined): Side {
  if (!account || account.role) return 'other';
  return account.type === 'Income' ? 'income' : account.type === 'Expense' ? 'expense' : 'other';
}

/** Income and expenses of one asset; the result is income minus expenses. Amounts are decimal strings. */
export interface AssetSummary {
  readonly asset: AssetId;
  readonly income: string;
  readonly expenses: string;
  readonly result: string;
}

const inOrder = (order: ReadonlyMap<AssetId, number> | undefined, asset: AssetId): number =>
  order?.get(asset) ?? Number.MAX_SAFE_INTEGER;

function assetsOf(
  rows: readonly ReportRow[],
  order?: ReadonlyMap<AssetId, number>,
): readonly AssetId[] {
  return [...new Set(rows.map((r) => r.asset))].sort(
    (a, b) => inOrder(order, a) - inOrder(order, b),
  );
}

/**
 * Per asset: income is minus the sum on `Income` accounts, expenses the sum on `Expense` accounts, the result their
 * difference. Other accounts take no part. An asset only seen on other accounts is left out; assets keep the wallet's
 * order (`order`), else the order of first appearance.
 */
export function summary(
  rows: readonly ReportRow[],
  accounts: Accounts,
  order?: ReadonlyMap<AssetId, number>,
): AssetSummary[] {
  return assetsOf(rows, order).flatMap((asset) => {
    const mine = rows.filter((r) => r.asset === asset);
    const sum = (side: Side) =>
      sumAmounts(mine.filter((r) => sideOf(accounts.get(r.account)) === side).map((r) => r.amount));
    const hasCategories = mine.some((r) => sideOf(accounts.get(r.account)) !== 'other');
    if (!hasCategories) return [];
    const income = negateAmount(sum('income'));
    const expenses = sum('expense');
    return [{ asset, income, expenses, result: addAmounts(income, negateAmount(expenses)) }];
  });
}

/** One period of a category table: the amount per category (income positive, expenses positive) and the result. */
export interface CategoryPeriod {
  readonly period: string;
  readonly cells: ReadonlyMap<AccountId, string>;
  readonly result: string;
}

/** Periods by category for one asset, with a total row. */
export interface CategoryTable {
  readonly asset: AssetId;
  readonly income: readonly AccountId[];
  readonly expense: readonly AccountId[];
  readonly periods: readonly CategoryPeriod[];
  readonly total: CategoryPeriod;
}

const byPeriod = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The period × category table per asset: income categories first, then expense categories, each in order of first
 * appearance; income shown as positive amounts like expenses; the result of a period is income minus expenses.
 */
export function byCategory(
  rows: readonly ReportRow[],
  accounts: Accounts,
  order?: ReadonlyMap<AssetId, number>,
): CategoryTable[] {
  return assetsOf(rows, order).flatMap((asset) => {
    const mine = rows.filter(
      (r) => r.asset === asset && sideOf(accounts.get(r.account)) !== 'other',
    );
    if (mine.length === 0) return [];
    const ofSide = (side: Side) => [
      ...new Set(
        mine.filter((r) => sideOf(accounts.get(r.account)) === side).map((r) => r.account),
      ),
    ];
    const income = ofSide('income');
    const expense = ofSide('expense');
    const shown = (r: ReportRow) =>
      sideOf(accounts.get(r.account)) === 'income' ? negateAmount(r.amount) : r.amount;
    const period = (name: string, from: readonly ReportRow[]): CategoryPeriod => {
      const cells = new Map<AccountId, string>();
      for (const account of [...income, ...expense]) {
        const own = from.filter((r) => r.account === account).map(shown);
        if (own.length > 0) cells.set(account, sumAmounts(own));
      }
      const total = (list: readonly AccountId[]) =>
        sumAmounts(list.map((a) => cells.get(a) ?? '0'));
      return {
        period: name,
        cells,
        result: addAmounts(total(income), negateAmount(total(expense))),
      };
    };
    const periods = [...new Set(mine.map((r) => r.period))].sort(byPeriod).map((p) =>
      period(
        p,
        mine.filter((r) => r.period === p),
      ),
    );
    return [{ asset, income, expense, periods, total: period('', mine) }];
  });
}

/** One column of the movements table: an account in an asset. */
export interface MovementColumn {
  readonly key: string;
  readonly account: AccountId;
  readonly asset: AssetId;
}

export interface MovementPeriod {
  readonly period: string;
  readonly cells: ReadonlyMap<string, string>;
}

/** The sums on accounts that are not categories, per period and per account and asset. */
export interface MovementTable {
  readonly columns: readonly MovementColumn[];
  readonly periods: readonly MovementPeriod[];
  readonly total: MovementPeriod;
}

const columnKey = (account: AccountId, asset: AssetId): string => `${account}/${asset}`;

/**
 * «Рух по рахунках»: the postings on accounts that are not income or expense categories (money accounts and system
 * accounts), per account and asset; they are shown apart and are not part of the result. Null when there are none.
 */
export function movements(
  rows: readonly ReportRow[],
  accounts: Accounts,
  order?: ReadonlyMap<AssetId, number>,
): MovementTable | null {
  const mine = rows.filter((r) => sideOf(accounts.get(r.account)) === 'other');
  if (mine.length === 0) return null;
  const seen = new Map<string, MovementColumn>();
  for (const r of mine)
    seen.set(columnKey(r.account, r.asset), {
      key: columnKey(r.account, r.asset),
      account: r.account,
      asset: r.asset,
    });
  const columns = [...seen.values()].sort(
    (a, b) => inOrder(order, a.asset) - inOrder(order, b.asset),
  );
  const period = (name: string, from: readonly ReportRow[]): MovementPeriod => {
    const cells = new Map<string, string>();
    for (const c of columns) {
      const own = from.filter((r) => r.account === c.account && r.asset === c.asset);
      if (own.length > 0) cells.set(c.key, sumAmounts(own.map((r) => r.amount)));
    }
    return { period: name, cells };
  };
  const periods = [...new Set(mine.map((r) => r.period))].sort(byPeriod).map((p) =>
    period(
      p,
      mine.filter((r) => r.period === p),
    ),
  );
  return { columns, periods, total: period('', mine) };
}

/** Whether a figure is above, below or at zero. */
export const toneOf = (amount: string): 'pos' | 'neg' | 'zero' => {
  const s = signOf(amount);
  return s > 0 ? 'pos' : s < 0 ? 'neg' : 'zero';
};
