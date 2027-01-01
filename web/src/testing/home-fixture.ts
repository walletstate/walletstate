import type {
  AssetId,
  Card,
  CardContent,
  DashboardView,
  LedgerFilterQuery,
  Valuation,
} from '../app/api/generated';
import { $, all, entry, ledger, must, text } from './entries-fixture';
import { account } from './fake-api';
import { dashboard } from './fake-dashboards';
import { cleanUp, settle, startApp } from './test-app';

export { $, all, cleanUp, dashboard, must, settle, startApp, text };

/**
 * A wallet with the folder «Банки» (Mono Black 4 000 UAH, Bank UAH 1 000 UAH, Bank USD 100 USD), the account «Готівка»
 * (500 UAH) outside it and the valuations in UAH and USD (1 USD = 41,5 UAH).
 */
export function books() {
  const cash = account('Готівка', 'Asset');
  const l = ledger((f) => [
    entry([
      [f.monoBlack, f.uah.id, '4000'],
      [f.salary, f.uah.id, '-4000'],
    ]),
    entry([
      [f.bankUah, f.uah.id, '1000'],
      [f.salary, f.uah.id, '-1000'],
    ]),
    entry([
      [f.bankUsd, f.usd.id, '100'],
      [f.salary, f.usd.id, '-100'],
    ]),
    entry([
      [cash, f.uah.id, '500'],
      [f.salary, f.uah.id, '-500'],
    ]),
  ]);
  l.state.accounts = [...l.state.accounts, { ...cash, supportedAssets: [l.uah.id] }];
  l.state.displayAsset = l.uah.id;
  const inUah = (asset: AssetId = l.uah.id): Valuation => ({
    asset,
    at: '2026-11-27T10:00:00Z',
    total: '9650',
    unconverted: [],
    ownPriced: [],
    accounts: [
      { account: l.monoBlack.id, total: '4000', unconverted: [], ownPriced: [], assets: [] },
      { account: l.bankUah.id, total: '1000', unconverted: [], ownPriced: [], assets: [] },
      { account: l.bankUsd.id, total: '4150', unconverted: [], ownPriced: [], assets: [] },
      { account: cash.id, total: '500', unconverted: [], ownPriced: [], assets: [] },
    ],
  });
  l.state.valuation = inUah();
  l.state.valuations = {
    [l.uah.id]: inUah(),
    [l.usd.id]: {
      asset: l.usd.id,
      at: '2026-11-27T10:00:00Z',
      total: '232.53',
      unconverted: [],
      ownPriced: [],
      accounts: [
        { account: l.monoBlack.id, total: '96.39', unconverted: [], ownPriced: [], assets: [] },
        { account: l.bankUah.id, total: '24.1', unconverted: [], ownPriced: [], assets: [] },
        { account: l.bankUsd.id, total: '100', unconverted: [], ownPriced: [], assets: [] },
        { account: cash.id, total: '12.04', unconverted: [], ownPriced: [], assets: [] },
      ],
    },
  };
  return { ...l, cash };
}

export type Books = ReturnType<typeof books>;

export const netWorth = (
  more: Partial<Extract<CardContent, { type: 'NetWorth' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 4,
  height: 2,
  content: { type: 'NetWorth', accounts: [], folders: [], currencies: [], ...more },
  ...card,
});

export const balances = (
  more: Partial<Extract<CardContent, { type: 'Balances' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 4,
  height: 3,
  content: { type: 'Balances', accounts: [], folders: [], ...more },
  ...card,
});

/** The saved filter of a card: the lists are sent, empty unless given. */
export const savedFilter = (more: Partial<LedgerFilterQuery> = {}): LedgerFilterQuery => ({
  period: 'this-month',
  kind: [],
  account: [],
  category: [],
  asset: [],
  subject: [],
  folder: [],
  tag: [],
  ...more,
});

export const incomeExpenses = (
  more: Partial<Extract<CardContent, { type: 'IncomeExpenses' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 8,
  height: 3,
  content: { type: 'IncomeExpenses', filter: savedFilter(), compare: 'Previous', ...more },
  ...card,
});

export const topCategories = (
  more: Partial<Extract<CardContent, { type: 'TopCategories' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 4,
  height: 4,
  content: {
    type: 'TopCategories',
    filter: savedFilter(),
    side: 'Expenses',
    groupBy: 'Categories',
    limit: 5,
    ...more,
  },
  ...card,
});

export const netWorthTrend = (
  more: Partial<Extract<CardContent, { type: 'NetWorthTrend' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 6,
  height: 4,
  content: {
    type: 'NetWorthTrend',
    accounts: [],
    folders: [],
    period: 'last-12-months',
    ...more,
  },
  ...card,
});

export const incomeExpensesTrend = (
  more: Partial<Extract<CardContent, { type: 'IncomeExpensesTrend' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 6,
  height: 4,
  content: {
    type: 'IncomeExpensesTrend',
    filter: savedFilter({ period: 'last-12-months' }),
    show: 'Both',
    ...more,
  },
  ...card,
});

/** The saved filter of a card that has no period: the lists are sent, empty unless given. */
export const entriesFilter = (more: Partial<LedgerFilterQuery> = {}): LedgerFilterQuery => {
  const { period: _period, ...rest } = savedFilter();
  return { ...rest, ...more };
};

export const entriesCard = (
  more: Partial<Extract<CardContent, { type: 'Entries' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 4,
  height: 5,
  content: { type: 'Entries', filter: entriesFilter(), limit: 5, ...more },
  ...card,
});

export const unsortedCard = (card: Partial<Card> = {}): Card => ({
  width: 3,
  height: 2,
  content: { type: 'Unsorted' },
  ...card,
});

export const paymentsCard = (
  more: Partial<Extract<CardContent, { type: 'UpcomingPayments' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 4,
  height: 5,
  content: { type: 'UpcomingPayments', subjects: [], folders: [], days: 90, limit: 5, ...more },
  ...card,
});

/** Opens «Головна» of a wallet with one dashboard of these cards. */
export async function openWith(b: Books, cards: readonly Card[], url = '/home') {
  const d: DashboardView = dashboard('Огляд', cards);
  b.state.dashboards = [d];
  const harness = await startApp(b.state, url);
  return { harness, dashboard: d };
}

/** The placeholder the server sends for a stored card it cannot read. */
export const placeholder = (
  place: number,
  storedType: string | null,
  more: Partial<Card> = {},
): Card => ({ width: 6, height: 2, content: { type: 'Unsupported', place, storedType }, ...more });

export const cardOf = (title: string): HTMLElement =>
  must(
    all<HTMLElement>('ws-dash-card').find(
      (c) => c.querySelector('h3')?.textContent?.trim() === title,
    ),
    `card ${title}`,
  );

/** The amounts a card shows, in the order of the screen. */
export const amountsOf = (title: string): (string | undefined)[] =>
  text(Array.from(cardOf(title).querySelectorAll<HTMLElement>('.amount')));

/** The text of an element, its pieces apart by a space. */
export function wordsIn(root: Node): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const words: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent?.replace(/\s+/g, ' ').trim();
    if (t) words.push(t);
  }
  return words.join(' ');
}

/** The text of a card's body, its pieces apart by a space. */
export const wordsOf = (title: string): string =>
  wordsIn(must(cardOf(title).querySelector('.dash-card-body'), `body of ${title}`));

export const allocation = (
  more: Partial<Extract<CardContent, { type: 'Allocation' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 6,
  height: 5,
  content: { type: 'Allocation', accounts: [], folders: [], groupBy: 'Types', ...more },
  ...card,
});

/** Lists the balances of `books()` under the accounts of its valuation in UAH. */
export function valueAssets(b: Books): void {
  const held: Record<string, readonly (readonly [AssetId, string, string])[]> = {
    [b.monoBlack.id]: [[b.uah.id, '4000', '4000']],
    [b.bankUah.id]: [[b.uah.id, '1000', '1000']],
    [b.bankUsd.id]: [[b.usd.id, '100', '4150']],
    [b.cash.id]: [[b.uah.id, '500', '500']],
  };
  const valued = (v: Valuation): Valuation => ({
    ...v,
    accounts: v.accounts.map((a) => ({
      ...a,
      assets: (held[a.account] ?? []).map(([asset, amount, value]) => ({ asset, amount, value })),
    })),
  });
  b.state.valuation = valued(must(b.state.valuation));
  b.state.valuations = { ...b.state.valuations, [b.uah.id]: b.state.valuation };
}

export const moneyFlow = (
  more: Partial<Extract<CardContent, { type: 'MoneyFlow' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 8,
  height: 6,
  content: { type: 'MoneyFlow', filter: savedFilter(), groupBy: 'Folders', limit: 5, ...more },
  ...card,
});

/** Expenses of income over the last 12 months; `part` and `whole` replace their side whole. */
export const ratio = (
  more: Partial<Extract<CardContent, { type: 'Ratio' }>> = {},
  card: Partial<Card> = {},
): Card => ({
  width: 4,
  height: 4,
  content: {
    type: 'Ratio',
    part: { show: 'Expenses', filter: entriesFilter() },
    whole: { show: 'Income', filter: entriesFilter() },
    period: 'last-12-months',
    ...more,
  },
  ...card,
});
