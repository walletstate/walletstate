import type {
  AccountView,
  AssetId,
  CardGrouping,
  CategoryRow,
  FolderView,
  PlacementRow,
} from '../../../../api/generated';
import { FolderTree } from '../../../../core/folders/folder-tree';
import type { CheckNode } from '../../../../core/ledger-filter/check-nodes';
import { account, folder } from '../../../../../testing/fake-api';
import { type FlowFigures, type FlowInput, flowFigures } from './figures';

const uah = 'uah' as AssetId;
const usd = 'usd' as AssetId;

const home = folder('Дім', null, { kind: 'Expense' });
const food = folder('Їжа', null, { kind: 'Expense' });
const work = account('Робота', 'Income');
const rent = account('Оренда', 'Income');
const salary = account('Зарплата', 'Income');
const housing = account('Житло', 'Expense', { folder: home.id });
const groceries = account('Продукти', 'Expense', { folder: food.id });
const cafe = account('Кафе', 'Expense', { folder: food.id });
const taxi = account('Таксі', 'Expense');
const clothes = account('Одяг', 'Expense');
const folders = ['A', 'B', 'C', 'D', 'E'].map((name) => folder(name, null, { kind: 'Expense' }));
const inFolders = folders.map((f) => account(`у ${f.name}`, 'Expense', { folder: f.id }));
const savings = account('Скарбничка', 'Asset');
const accounts: readonly AccountView[] = [
  work,
  rent,
  salary,
  housing,
  groceries,
  cafe,
  taxi,
  clothes,
  ...inFolders,
  savings,
];
const expenseFolders: readonly FolderView[] = [home, food, ...folders];

const assetNodes: readonly CheckNode[] = [
  {
    id: 'bonds',
    label: 'Облігації',
    folder: true,
    children: [
      { id: 'bondA', label: 'Bond A' },
      { id: 'bondB', label: 'Bond B' },
    ],
  },
  { id: 'fundA', label: 'Fund A' },
];
const assetNames: Record<string, string> = { bondA: 'Bond A', bondB: 'Bond B', fundA: 'Fund A' };

const earned = (category: AccountView, amount: string): CategoryRow => ({
  category: category.id,
  asset: uah,
  amount: `-${amount}`,
});
const spent = (category: AccountView, amount: string, asset: AssetId = uah): CategoryRow => ({
  category: category.id,
  asset,
  amount,
});
const bought = (placed: string, amount: string): PlacementRow => ({
  kind: 'Asset',
  placed: placed as AssetId,
  asset: uah,
  amount,
});
const deposited = (amount: string): PlacementRow => ({
  kind: 'Deposit',
  deposit: savings.id,
  asset: uah,
  amount,
});

function figures(
  categories: readonly CategoryRow[],
  placements: readonly PlacementRow[] = [],
  more: { groupBy?: CardGrouping; limit?: number; narrowed?: boolean } = {},
): FlowFigures {
  const input: FlowInput = {
    categories,
    placements,
    currency: uah,
    accounts: new Map(accounts.map((a) => [a.id, a])),
    trees: { Income: new FolderTree([]), Expense: new FolderTree(expenseFolders) },
    assetNodes,
    accountNodes: [{ id: savings.id, label: savings.name }],
    assetName: (id) => assetNames[id] ?? id,
    groupBy: 'Folders',
    limit: 5,
    narrowed: false,
    ...more,
  };
  return flowFigures(input);
}

const lines = (rows: FlowFigures['from']) =>
  rows.map((r) => `${r.kind ?? 'difference'} ${r.name ?? r.type} ${r.amount} ${r.share}`);

describe('the figures of «Рух коштів»', () => {
  it('Month with money spent, invested, deposited and left', () => {
    const f = figures(
      [
        earned(work, '40000'),
        earned(rent, '10000'),
        spent(housing, '18000'),
        spent(groceries, '12000'),
        spent(taxi, '5000'),
      ],
      [bought('bondA', '6000'), bought('fundA', '3000'), deposited('4000')],
    );
    expect(lines(f.from)).toEqual(['income Робота 40000 80 %', 'income Оренда 10000 20 %']);
    expect(lines(f.to)).toEqual([
      'expenses Дім 18000 36 %',
      'expenses Їжа 12000 24 %',
      'expenses Таксі 5000 10 %',
      'invested Облігації 6000 12 %',
      'invested Fund A 3000 6 %',
      'deposits Скарбничка 4000 8 %',
      'difference difference 2000 4 %',
    ]);
    expect([f.income, f.expenses, f.invested, f.deposits, f.difference]).toEqual([
      '50000',
      '35000',
      '9000',
      '4000',
      '2000',
    ]);
    expect(f.differenceName).toBe('left');
  });

  it('Spent and invested above income', () => {
    const f = figures([earned(work, '20000'), spent(housing, '16000')], [bought('bondA', '10000')]);
    expect(lines(f.from)).toEqual(['income Робота 20000 77 %', 'difference difference 6000 23 %']);
    expect(lines(f.to)).toEqual(['expenses Дім 16000 62 %', 'invested Облігації 10000 38 %']);
    expect(f.differenceName).toBe('earlier');
    expect(f.difference).toBe('-6000');
  });

  it('Sold for more than was bought', () => {
    const f = figures(
      [earned(work, '10000'), spent(taxi, '6000')],
      [bought('fundA', '2000'), bought('fundA', '-7000')],
    );
    expect(lines(f.from)).toEqual(['income Робота 10000 67 %', 'sold Fund A 5000 33 %']);
    expect(lines(f.to)).toEqual(['expenses Таксі 6000 40 %', 'difference difference 9000 60 %']);
    expect(f.invested).toBe('-5000');
  });

  it('Deposit returned in the period', () => {
    const f = figures([earned(work, '10000'), spent(taxi, '6000')], [deposited('-20000')]);
    expect(lines(f.from)).toEqual(['income Робота 10000 33 %', 'taken Скарбничка 20000 67 %']);
    expect(lines(f.to)).toEqual(['expenses Таксі 6000 20 %', 'difference difference 24000 80 %']);
  });

  it('Refund above spending', () => {
    const f = figures(
      [earned(salary, '10000'), spent(groceries, '4000'), spent(clothes, '-500')],
      [],
      { groupBy: 'Categories' },
    );
    expect(lines(f.from)).toEqual(['income Зарплата 10000 95 %', 'back Одяг 500 5 %']);
    expect(lines(f.to)).toEqual(['expenses Продукти 4000 38 %', 'difference difference 6500 62 %']);
    expect([f.income, f.expenses]).toEqual(['10000', '3500']);
  });

  it('More rows than the limit', () => {
    const sums = ['500', '400', '300', '200', '100'];
    const f = figures(
      inFolders.map((a, i) => spent(a, sums[i]!)),
      [bought('fundA', '1000')],
      { limit: 3 },
    );
    expect(lines(f.to)).toEqual([
      'expenses A 500 20 %',
      'expenses B 400 16 %',
      'expenses C 300 12 %',
      'expenses rest 300 12 %',
      'invested Fund A 1000 40 %',
    ]);
    expect(f.to[3]!.count).toBe(2);
    expect(f.to[3]!.target).toBeNull();
  });

  it('shows the one row over the limit itself', () => {
    const f = figures(
      inFolders.slice(0, 4).map((a) => spent(a, '100')),
      [],
      { limit: 3 },
    );
    expect(lines(f.to).map((l) => l.split(' ')[1])).toEqual(['A', 'B', 'C', 'D']);
  });

  it('By categories and assets', () => {
    const f = figures(
      [spent(groceries, '1000'), spent(cafe, '500')],
      [bought('bondA', '800'), bought('bondB', '700')],
      { groupBy: 'Categories' },
    );
    expect(f.to.map((r) => r.name)).toEqual(['Продукти', 'Кафе', 'Bond A', 'Bond B']);
    expect(f.to.some((r) => r.folder)).toBe(false);
  });

  it('gives a folder the ids of what it holds, and none for more than 50', () => {
    const many = Array.from({ length: 51 }, (_, i) =>
      account(`к${i}`, 'Expense', { folder: food.id }),
    );
    const f = flowFigures({
      categories: many.map((a) => spent(a, '1')),
      placements: [bought('bondA', '5'), bought('bondB', '5')],
      currency: uah,
      accounts: new Map(many.map((a) => [a.id, a])),
      trees: { Income: new FolderTree([]), Expense: new FolderTree([food]) },
      assetNodes,
      accountNodes: [],
      assetName: (id) => id,
      groupBy: 'Folders',
      limit: 5,
      narrowed: false,
    });
    expect(f.to[0]!.target).toBeNull();
    expect(f.to[1]!.target).toEqual({ dimension: 'assets', ids: ['bondA', 'bondB'] });
  });

  it('keeps what has no price apart, by the side it belongs to', () => {
    const f = figures(
      [spent(groceries, '3000'), spent(groceries, '2', usd)],
      [{ kind: 'Asset', placed: 'fundA' as AssetId, asset: usd, amount: '-7' }],
    );
    expect(f.expenses).toBe('3000');
    expect(f.invested).toBe('0');
    expect(f.unpriced).toEqual([
      { side: 'expenses', asset: 'usd', amount: '2' },
      { side: 'invested', asset: 'usd', amount: '-7' },
    ]);
  });

  it('lists both halves of a swap without a price', () => {
    const btc = 'btc' as AssetId;
    const f = figures(
      [],
      [
        { kind: 'Asset', placed: 'fundA' as AssetId, asset: btc, amount: '1' },
        { kind: 'Asset', placed: btc, asset: btc, amount: '-1' },
      ],
    );
    expect(f.unpriced).toEqual([
      { side: 'invested', asset: 'btc', amount: '1' },
      { side: 'invested', asset: 'btc', amount: '-1' },
    ]);
    expect([...f.from, ...f.to]).toEqual([]);
  });

  it('puts income below zero under «Повернуто доходи»', () => {
    const f = figures([earned(rent, '900'), spent(work, '300')]);
    expect(lines(f.from)).toEqual(['income Оренда 900 100 %']);
    expect(lines(f.to)).toEqual(['returned Робота 300 33 %', 'difference difference 600 67 %']);
    expect(f.income).toBe('600');
  });

  it('adds nested folders up into the top one, for categories, assets and deposits', () => {
    const inner = folder('Ресторани', food, { kind: 'Expense' });
    const bar = account('Бар', 'Expense', { folder: inner.id });
    const f = flowFigures({
      categories: [spent(groceries, '100'), spent(bar, '50')],
      placements: [bought('bondA', '30'), deposited('20')],
      currency: uah,
      accounts: new Map([groceries, bar, savings].map((a) => [a.id, a])),
      trees: { Income: new FolderTree([]), Expense: new FolderTree([food, inner]) },
      assetNodes: [
        {
          id: 'papers',
          label: 'Папери',
          folder: true,
          children: [
            {
              id: 'bonds',
              label: 'Облігації',
              folder: true,
              children: [{ id: 'bondA', label: 'A' }],
            },
          ],
        },
      ],
      accountNodes: [
        {
          id: 'bank',
          label: 'Банк',
          folder: true,
          children: [{ id: savings.id, label: savings.name }],
        },
      ],
      assetName: (id) => id,
      groupBy: 'Folders',
      limit: 5,
      narrowed: false,
    });
    expect(lines(f.to)).toEqual([
      'expenses Їжа 150 75 %',
      'invested Папери 30 15 %',
      'deposits Банк 20 10 %',
    ]);
    expect(f.to[2]!.target).toEqual({ dimension: 'accounts', ids: [savings.id] });
  });
});
