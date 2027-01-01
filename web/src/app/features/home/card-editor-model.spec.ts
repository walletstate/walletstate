import type { Card } from '../../api/generated';
import {
  cardOf,
  editorModel,
  newSize,
  switchType,
  withFilter,
  withView,
} from './card-editor-model';
import { newFilter, savedFilter } from './cards/filter';

const known = new Set(['1']);
const isAccountFolder = (id: string) => known.has(id) || id === 'gone';

describe('switchType', () => {
  const income = {
    ...editorModel(null, 'IncomeExpenses'),
    filter: { ...newFilter, accounts: ['7', '404'], folders: ['1', 'gone', '9'] },
  };

  it('keeps the accounts and the folders of accounts of a filter, those that no longer exist included', () => {
    const balances = switchType(income, 'Balances', isAccountFolder);
    expect(balances.accounts).toEqual(['7', '404']);
    expect(balances.folders).toEqual(['1', 'gone']);
  });

  it('brings them back into the filter and keeps its folders of other kinds', () => {
    const balances = switchType(income, 'Balances', isAccountFolder);
    const back = switchType(balances, 'TopCategories', isAccountFolder);
    expect(back.filter.accounts).toEqual(['7', '404']);
    expect(back.filter.folders).toEqual(['9', '1', 'gone']);
  });

  it('keeps the whole filter between two types with one', () => {
    expect(switchType(income, 'TopCategories', isAccountFolder).filter).toBe(income.filter);
  });
});

describe('the currency of sums through other types', () => {
  const stored = (more: object = {}): Card => ({
    width: 4,
    height: 4,
    content: {
      type: 'TopCategories',
      filter: {
        period: 'this-month',
        kind: [],
        account: [],
        category: [],
        asset: [],
        subject: [],
        folder: [],
        tag: [],
      },
      side: 'Expenses',
      groupBy: 'Categories',
      limit: 5,
      ...more,
    },
  });

  it.each(['Entries', 'NetWorthTrend', 'IncomeExpensesTrend', 'Unsorted', 'Balances'] as const)(
    '«Кожна окремо» of a stored card is still there after %s and back',
    (via) => {
      const own = editorModel(stored(), 'TopCategories', 'R');
      expect(own.own).toBe(true);
      const there = switchType(own, via, isAccountFolder, 'R');
      const back = switchType(there, 'TopCategories', isAccountFolder, 'R');
      expect(back.sumsCurrency).toBe('');
      expect(cardOf(back).content).not.toHaveProperty('currency');
    },
  );

  it('a currency never chosen becomes the reporting one, and a chosen one stays', () => {
    const fresh = editorModel(null, 'Entries', 'R');
    expect(switchType(fresh, 'TopCategories', isAccountFolder, 'R').sumsCurrency).toBe('R');
    const chosen = editorModel(stored({ currency: '5' }), 'TopCategories', 'R');
    expect(
      switchType(
        switchType(chosen, 'Entries', isAccountFolder, 'R'),
        'TopCategories',
        isAccountFolder,
        'R',
      ).sumsCurrency,
    ).toBe('5');
  });
});

describe('an unreadable saved filter', () => {
  const bad = {
    period: 'nonsense',
    kind: [],
    account: [],
    category: [],
    asset: [],
    subject: [],
    folder: [],
    tag: [],
  };

  it('becomes the default period of its type, counted as added', () => {
    const flows = editorModel(
      { width: 6, height: 4, content: { type: 'IncomeExpensesTrend', filter: bad, show: 'Both' } },
      'IncomeExpensesTrend',
    );
    expect(flows).toMatchObject({ unreadable: true, periodAdded: true });
    expect(flows.filter.period).toBe('last-12-months');
    const worth = editorModel(
      {
        width: 6,
        height: 4,
        content: { type: 'NetWorthTrend', accounts: [], folders: [], period: 'nonsense' },
      },
      'NetWorthTrend',
    );
    expect(worth).toMatchObject({ unreadable: true, periodAdded: true });
    expect(worth.filter.period).toBe('last-12-months');
    const sums = editorModel(
      {
        width: 4,
        height: 4,
        content: { type: 'IncomeExpenses', filter: bad, compare: 'Previous' },
      },
      'IncomeExpenses',
    );
    expect(sums).toMatchObject({ unreadable: true, periodAdded: true });
    expect(sums.filter.period).toBe('this-month');
  });
});

describe('from sums to a chart', () => {
  it('keeps the category and starts the chart with 12 months, not this month', () => {
    const top = editorModel(null, 'TopCategories', 'R');
    const chosen = withFilter(top, { ...top.filter, categories: ['77'] });
    const chart = switchType(chosen, 'IncomeExpensesTrend', isAccountFolder, 'R');
    const saved = cardOf(chart).content;
    expect(saved).toMatchObject({
      type: 'IncomeExpensesTrend',
      filter: { period: 'last-12-months', category: ['77'] },
    });
  });
});

describe('the view of «Топ категорій»', () => {
  const stored = (more: object = {}): Card => ({
    width: 4,
    height: 4,
    content: {
      type: 'TopCategories',
      filter: editorTop.filter,
      side: 'Expenses',
      groupBy: 'Folders',
      limit: 10,
      ...more,
    },
  });
  const editorTop = cardOf(editorModel(null, 'TopCategories')).content as Extract<
    Card['content'],
    { type: 'TopCategories' }
  >;

  it('is a list for a new card and one stored without it, and a list saves none', () => {
    expect(editorTop).not.toHaveProperty('view');
    expect(editorModel(stored(), 'TopCategories').view).toBe('Bars');
    expect(cardOf(editorModel(stored(), 'TopCategories'), stored())).toEqual(stored());
  });

  it('From a list to a ring: takes 8 rows of 10 and keeps the rest; back, the number stays', () => {
    const ring = withView(editorModel(stored(), 'TopCategories'), 'Pie');
    expect(cardOf(ring, stored())).toEqual(stored({ view: 'Pie', limit: 8 }));
    const saved = stored({ view: 'Pie', limit: 8 });
    const list = withView(editorModel(saved, 'TopCategories'), 'Bars');
    expect(cardOf(list, saved)).toEqual(stored({ limit: 8 }));
  });

  it('makes a new ring wider, also after another type', () => {
    const ring = withView(editorModel(null, 'TopCategories'), 'Pie');
    expect(newSize(ring)).toEqual({ width: '6', height: '4' });
    const flows = switchType(ring, 'IncomeExpenses', isAccountFolder);
    expect(newSize(flows)).toEqual({ width: '4', height: '3' });
    expect(newSize(switchType(flows, 'TopCategories', isAccountFolder)).width).toBe('6');
  });
});

describe('the prices of the two cards of net worth', () => {
  const stored = (more: object = {}): Card => ({
    width: 4,
    height: 2,
    content: { type: 'NetWorth', accounts: [], folders: [], currencies: [], ...more },
  });

  it('a new card has all prices and saves no setting', () => {
    expect(editorModel(null, 'NetWorth').prices).toBe('All');
    expect(cardOf(editorModel(null, 'NetWorth')).content).not.toHaveProperty('prices');
  });

  it('a card stored without the setting, or with it null, has all prices', () => {
    expect(editorModel(stored(), 'NetWorth').prices).toBe('All');
    expect(editorModel(stored({ prices: null }), 'NetWorth').prices).toBe('All');
  });

  it('market prices are saved, and choosing all prices removes the setting of the original', () => {
    const card = stored({ prices: 'Market' });
    const model = editorModel(card, 'NetWorth');
    expect(cardOf(model, card).content).toMatchObject({ prices: 'Market' });
    expect(cardOf({ ...model, prices: 'All' }, card).content).not.toHaveProperty('prices');
  });
});

describe('the currency and prices shared with «Розподіл балансу»', () => {
  const worth = (currencies: readonly string[]) =>
    editorModel(
      {
        width: 4,
        height: 2,
        content: {
          type: 'NetWorth',
          accounts: [],
          folders: [],
          currencies: currencies as never,
          prices: 'Market',
        },
      },
      'NetWorth',
      'R',
    );
  const through = (m: ReturnType<typeof worth>, ...types: Parameters<typeof switchType>[1][]) =>
    types.reduce((at, type) => switchType(at, type, isAccountFolder, 'R'), m);

  it('From net worth to allocation: its first currency and its prices, and both currencies on return', () => {
    const split = through(worth(['5', '6']), 'Allocation');
    expect(cardOf(split).content).toMatchObject({ currency: '5', prices: 'Market' });
    expect(through(split, 'NetWorth').currencies).toEqual(['5', '6']);
  });

  it('keeps a currency chosen in the split as the first of net worth', () => {
    const split = through(worth(['5', '6']), 'Allocation');
    const other = { ...split, sumsCurrency: '7' };
    expect(through(other, 'NetWorth').currencies).toEqual(['7', '6']);
  });

  it('saves no currency when it is the reporting one', () => {
    expect(cardOf(through(worth(['R']), 'Allocation')).content).not.toHaveProperty('currency');
  });

  it('keeps the reporting currency chosen in the split through a type without a currency', () => {
    const split = { ...through(worth(['5', '6']), 'Allocation'), sumsCurrency: '' };
    const back = through(split, 'Unsorted', 'Allocation');
    expect(cardOf(back).content).not.toHaveProperty('currency');
    expect(through(split, 'Unsorted', 'NetWorth').currencies).toEqual(['R', '6']);
  });

  it('keeps a currency chosen in the split for net worth, whatever type is between', () => {
    const split = { ...through(worth(['5', '6']), 'Allocation'), sumsCurrency: '7' };
    for (const between of ['Unsorted', 'Balances', 'IncomeExpenses', 'NetWorthTrend'] as const)
      expect(through(split, between, 'NetWorth').currencies).toEqual(['7', '6']);
  });

  it('net worth left without currencies puts the split in the reporting one', () => {
    const shown = through(through(worth(['5']), 'Allocation'), 'NetWorth');
    const split = through({ ...shown, currencies: [] }, 'Allocation');
    expect(cardOf(split).content).not.toHaveProperty('currency');
    const chart = { ...through(worth([]), 'NetWorthTrend'), sumsCurrency: '7' };
    expect(through(chart, 'Allocation').sumsCurrency).toBe('7');
    expect(through(chart, 'NetWorth', 'Allocation').sumsCurrency).toBe('');
  });

  it('carries the first currency of net worth to the split through a type without a currency', () => {
    expect(through(worth(['5', '6']), 'Unsorted', 'Allocation').sumsCurrency).toBe('5');
  });
});

describe('a ratio with a saved filter that cannot be read', () => {
  const sum = (filter: object) => ({
    show: 'Expenses' as const,
    filter: { ...savedFilter(newFilter), period: undefined, ...filter },
  });
  const model = (part: object, whole: object) =>
    editorModel(
      {
        width: 4,
        height: 4,
        content: { type: 'Ratio', part: sum(part), whole: sum(whole), period: 'last-month' },
      },
      'Ratio',
    );
  const bad = { amountMin: 'x' };
  const good = { account: ['7'] };

  it('keeps the second sum when the first is unreadable, and the period of the card', () => {
    const m = model(bad, good);
    expect(m.wholeFilter.accounts).toEqual(['7']);
    expect(m.filter.accounts).toEqual([]);
    expect(m.filter.period).toBe('last-month');
    expect(m.unreadable).toBe(true);
  });

  it('keeps the first sum when the second is unreadable', () => {
    const m = model(good, bad);
    expect(m.filter.accounts).toEqual(['7']);
    expect(m.wholeFilter.accounts).toEqual([]);
    expect(m.unreadable).toBe(true);
  });
});
