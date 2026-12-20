import type { AccountId, AssetId, CategoryRow, FolderView } from '../../api/generated';
import { FolderTree } from '../folders/folder-tree';
import { account, folder, folders } from '../../../testing/fake-api';
import { type CheckLeaf, checkNodes } from '../ledger-filter/check-nodes';
import { type GroupedRow, groupedView, percentText, totalsView } from './totals-view';

const uah = '1' as AssetId;
const usd = '2' as AssetId;
const eur = '3' as AssetId;

const food = folder('Їжа', null, { kind: 'Expense' });
const fresh = folder('Свіже', food, { kind: 'Expense' });
const work = folder('Робота', null, { kind: 'Income' });
const [foodF, freshF] = folders(food, fresh) as [FolderView, FolderView];

const groceries = account('Продукти', 'Expense', { folder: foodF.id, idx: 1 });
const cafe = account('Кафе', 'Expense', { folder: foodF.id, idx: 0 });
const fruit = account('Фрукти', 'Expense', { folder: freshF.id });
const gym = account('Спортзал', 'Expense', { isActive: false });
const trips = account('Подорожі', 'Expense', { idx: 1 });
const salary = account('Зарплата', 'Income', { folder: work.id });
const gifts = account('Подарунки', 'Income');
const system = account('Unsorted', 'Equity', { role: 'Unsorted' });

const accounts = new Map(
  [groceries, cafe, fruit, gym, trips, salary, gifts, system].map((a) => [a.id, a]),
);
const trees = {
  Expense: new FolderTree([foodF, freshF]),
  Income: new FolderTree([work]),
};

const row = (
  a: { id: string },
  asset: AssetId,
  amount: string,
  comparedAmount?: string,
): CategoryRow =>
  ({
    category: a.id as AccountId,
    asset,
    amount,
    comparedAmount: comparedAmount ?? null,
  }) as CategoryRow;

const view = (rows: CategoryRow[], compared = rows.some((r) => r.comparedAmount !== null)) =>
  totalsView({ rows, accounts, trees, assetOrder: [uah, usd, eur], compared });

describe('totals view', () => {
  it('sums a folder from everything in it, subfolders too, and lists folders and categories in tree order', () => {
    const v = view([
      row(groceries, uah, '1000', '800'),
      row(cafe, uah, '500', '0'),
      row(fruit, uah, '250.50', '100'),
      row(trips, uah, '3000', '1200'),
    ]);
    const rows = v.expenses.rows.map((r) => [r.label, r.depth, r.folder, r.cells[0]?.amount]);
    expect(rows).toEqual([
      ['Їжа', 0, true, '1750.5'],
      ['Свіже', 1, true, '250.5'],
      ['Фрукти', 2, false, '250.5'],
      ['Кафе', 1, false, '500'],
      ['Продукти', 1, false, '1000'],
      ['Подорожі', 0, false, '3000'],
    ]);
    expect(v.expenses.rows[0]?.cells[0]).toMatchObject({ was: '900', percent: 95 });
    expect(v.expenses.rows[2]?.ancestors).toEqual([food.id, fresh.id]);
    expect(v.expenses.total).toEqual([{ asset: uah, amount: '4750.5', was: '2100', percent: 126 }]);
  });

  it('shows income as positive amounts and a refund as a smaller sum', () => {
    const v = view([
      row(salary, uah, '-40000', '-35000'),
      row(gifts, uah, '-500', '0'),
      row(groceries, uah, '1500'),
    ]);
    expect(v.income.rows.map((r) => [r.label, r.cells[0]?.amount, r.cells[0]?.was])).toEqual([
      ['Робота', '40000', '35000'],
      ['Зарплата', '40000', '35000'],
      ['Подарунки', '500', '0'],
    ]);
    expect(v.summary).toEqual([
      {
        asset: uah,
        income: { amount: '40500', was: '35000' },
        expenses: { amount: '1500', was: '0' },
        result: { amount: '39000', was: '35000' },
      },
    ]);
  });

  it('keeps assets apart, in the wallet order, and never adds them', () => {
    const v = view([
      row(trips, eur, '120', '0'),
      row(trips, uah, '3000', '1200'),
      row(groceries, usd, '10', '0'),
    ]);
    expect(
      v.expenses.rows.find((r) => r.label === 'Подорожі')?.cells.map((c) => [c.asset, c.amount]),
    ).toEqual([
      [uah, '3000'],
      [eur, '120'],
    ]);
    expect(v.summary.map((s) => [s.asset, s.expenses.amount, s.result.amount])).toEqual([
      [uah, '3000', '-3000'],
      [usd, '10', '-10'],
      [eur, '120', '-120'],
    ]);
  });

  it('marks a retired category and puts it after the active ones, and leaves out what has no sums', () => {
    const v = view([row(gym, uah, '0', '800'), row(trips, uah, '10', '5')]);
    expect(v.expenses.rows.map((r) => [r.label, r.retired])).toEqual([
      ['Подорожі', false],
      ['Спортзал', true],
    ]);
    expect(v.income.rows).toEqual([]);
    expect(v.empty).toBe(false);
    expect(view([]).empty).toBe(true);
  });

  it('has a percentage only against a positive compared sum', () => {
    const v = view([
      row(groceries, uah, '1500', '800'),
      row(cafe, uah, '500', '0'),
      row(trips, uah, '0', '400'),
      row(salary, uah, '-500', '-100'),
    ]);
    const percent = (label: string) =>
      [...v.expenses.rows, ...v.income.rows].find((r) => r.label === label)?.cells[0]?.percent;
    expect(percent('Продукти')).toBe(88);
    expect(percent('Кафе')).toBeNull();
    expect(percent('Подорожі')).toBe(-100);
    expect(percent('Зарплата')).toBe(400);
  });

  it('has no compared sums and no percentages without a comparison', () => {
    const v = view([row(groceries, uah, '1500')], false);
    expect(v.expenses.rows[1]?.cells[0]).toEqual({
      asset: uah,
      amount: '1500',
      was: null,
      percent: null,
    });
    expect(v.summary[0]?.income.was).toBeNull();
  });

  it('adds cents exactly', () => {
    const v = view([row(groceries, uah, '0.1'), row(cafe, uah, '0.2')], false);
    expect(v.expenses.total[0]?.amount).toBe('0.3');
  });

  it('skips system accounts and accounts that are not categories', () => {
    const v = view([row(system, uah, '100'), row(groceries, uah, '1')]);
    expect(v.expenses.total[0]?.amount).toBe('1');
  });
});

describe('percent text', () => {
  it('reads a change, a zero and no change', () => {
    expect(percentText(19)).toBe('+19 %');
    expect(percentText(-36)).toBe('−36 %');
    expect(percentText(0)).toBe('0 %');
    expect(percentText(null)).toBe('—');
  });
});

describe('totals by account', () => {
  const mono = folder('MonoBank', null, { kind: 'Accounts' });
  const [monoF] = folders(mono) as [FolderView];
  const black = account('Mono Black', 'Asset', { folder: monoF.id, idx: 0 });
  const white = account('Mono White', 'Asset', { folder: monoF.id, idx: 1 });
  const cash = account('Готівка', 'Asset', { idx: 0 });
  const old = account('Стара картка', 'Asset', { idx: 1, isActive: false });
  const leaf = (a: typeof black): CheckLeaf => ({
    id: a.id,
    label: a.name,
    folder: a.folder,
    idx: a.idx,
    retired: !a.isActive,
  });
  const nodes = checkNodes(new FolderTree([monoF]), [black, white, cash, old].map(leaf));
  const item = (a: { id: string }, type: 'Income' | 'Expense', amount: string, was?: string) =>
    ({
      key: a.id,
      source: 'item',
      type,
      asset: uah,
      amount,
      comparedAmount: was ?? null,
    }) as GroupedRow;
  const rest = (source: 'several' | 'none', amount: string): GroupedRow => ({
    key: null,
    source,
    type: 'Expense',
    asset: uah,
    amount,
    comparedAmount: null,
  });
  const grouped = (rows: GroupedRow[], compared = false) =>
    groupedView({ rows, nodes, icons: new Map(), assetOrder: [uah], compared });

  it('Spending by account: the folder sums its accounts, the shared sum follows, and the total is the same', () => {
    const v = grouped([
      item(black, 'Expense', '1000'),
      item(white, 'Expense', '500'),
      rest('several', '300'),
    ]);
    expect(v.expenses.rows.map((r) => [r.label, r.depth, r.folder, r.cells[0]?.amount])).toEqual([
      ['MonoBank', 0, true, '1500'],
      ['Mono Black', 1, false, '1000'],
      ['Mono White', 1, false, '500'],
    ]);
    expect(v.expenses.loose.map((r) => [r.kind, r.cells[0]?.amount])).toEqual([['several', '300']]);
    expect(v.expenses.total[0]?.amount).toBe('1800');
    expect(v.income.rows).toEqual([]);
    expect(v.empty).toBe(false);
  });

  it('shows income positive, an archived account marked and last, and items without sums left out', () => {
    const v = grouped([item(old, 'Income', '-200'), item(cash, 'Income', '-50')]);
    expect(v.income.rows.map((r) => [r.label, r.retired, r.cells[0]?.amount])).toEqual([
      ['Готівка', false, '50'],
      ['Стара картка', true, '200'],
    ]);
    expect(v.income.total[0]?.amount).toBe('250');
  });

  it('keeps the compared sums and an account that has only the compared one', () => {
    const v = grouped([item(black, 'Expense', '0', '900')], true);
    expect(v.expenses.rows[1]?.cells[0]).toMatchObject({ amount: '0', was: '900', percent: -100 });
  });

  it('reports an account the tree does not know: no row of its own, but its sum is in the total', () => {
    const v = grouped([item(black, 'Expense', '10'), item({ id: '9999' }, 'Expense', '5')]);
    expect(v.unknown).toEqual(['9999']);
    expect(v.expenses.total[0]?.amount).toBe('15');
    expect(v.expenses.rows.map((r) => r.label)).toEqual(['MonoBank', 'Mono Black']);
  });

  it('is not empty while the only sums are of an account the tree does not know', () => {
    expect(grouped([item({ id: '9999' }, 'Expense', '5')]).empty).toBe(false);
    expect(grouped([]).empty).toBe(true);
  });
});

describe('totals by subject', () => {
  it('Wallet without subjects: only «none», with the sums of the total', () => {
    const v = groupedView({
      rows: [
        { key: null, source: 'none', type: 'Expense', asset: uah, amount: '700' },
        { key: null, source: 'none', type: 'Income', asset: uah, amount: '-900' },
      ],
      nodes: [],
      icons: new Map(),
      assetOrder: [uah],
      compared: false,
    });
    expect(v.expenses.rows).toEqual([]);
    expect(v.expenses.loose.map((r) => [r.kind, r.cells[0]?.amount])).toEqual([['none', '700']]);
    expect(v.income.loose.map((r) => [r.kind, r.cells[0]?.amount])).toEqual([['none', '900']]);
    expect(v.empty).toBe(false);
  });
});
