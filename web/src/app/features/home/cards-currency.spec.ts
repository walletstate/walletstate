import { afterEach, beforeEach, vi } from 'vitest';

import type { AccountView, AssetId, EntryView } from '../../api/generated';
import { account, accounts } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import {
  $,
  all,
  amountsOf,
  books,
  cardOf,
  cleanUp,
  incomeExpenses,
  openWith,
  savedFilter,
  topCategories,
  wordsOf,
} from '../../../testing/home-fixture';

type Books = ReturnType<typeof books>;

const spend = (
  b: Books,
  category: AccountView,
  amount: string,
  asset: AssetId = b.uah.id,
  day = '2026-12-05',
): EntryView =>
  entry(
    [
      [asset === b.uah.id ? b.monoBlack : b.bankUsd, asset, `-${amount}`],
      [category, asset, amount],
    ],
    { kind: 'Spending', datetime: `${day}T10:00:00Z` },
  );

const words = (title: string) => wordsOf(title).replace(/\s+/g, ' ');

describe('cards of sums in one currency', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('In one currency: the sum of the currency counts, what has no price is named beside it', async () => {
    const b = books();
    b.state.entries.push(spend(b, b.groceries, '9000'), spend(b, b.groceries, '2', b.usd.id));
    await openWith(b, [incomeExpenses({ currency: b.uah.id }, { title: 'В гривні' })]);
    expect(b.state.analytics).toEqual([expect.stringContaining(`in=${b.uah.id}`)]);
    expect(amountsOf('В гривні')).toContain('9 000,00 ₴');
    expect(words('В гривні')).toContain('Не враховано');
    expect(words('В гривні')).toContain('2,00 $');
    expect(all('.dash-asset')).toHaveLength(0);
  });

  it('One ranking in one currency: categories of two currencies are one list with shares of the total', async () => {
    const b = books();
    const trips = account('Подорожі', 'Expense');
    b.state.accounts = [...b.state.accounts, ...accounts(trips)];
    b.state.rates = { [b.usd.id]: '40' };
    b.state.entries.push(
      spend(b, trips, '5000'),
      spend(b, trips, '100', b.usd.id),
      spend(b, b.groceries, '3000'),
    );
    await openWith(b, [topCategories({ currency: b.uah.id }, { title: 'Топ' })]);
    const text = words('Топ');
    expect(text).toContain('Подорожі 9 000,00 ₴ 75 %');
    expect(text).toContain('Продукти 3 000,00 ₴ 25 %');
    expect(text.indexOf('Подорожі')).toBeLessThan(text.indexOf('Продукти'));
  });

  it('A row without a price does not enter the shares: it is named under the list', async () => {
    const b = books();
    b.state.entries.push(spend(b, b.groceries, '3000'), spend(b, b.groceries, '50', b.usd.id));
    await openWith(b, [topCategories({ currency: b.uah.id }, { title: 'Топ' })]);
    const text = words('Топ');
    expect(text).toContain('Продукти 3 000,00 ₴ 100 %');
    expect(text).toContain('Не враховано');
  });

  it.each(['Bars', 'Pie'] as const)(
    'Nothing has a price (%s): what is not counted is still named',
    async (view) => {
      const b = books();
      b.state.entries.push(spend(b, b.groceries, '50', b.usd.id));
      await openWith(b, [topCategories({ currency: b.uah.id, view, limit: 5 }, { title: 'Топ' })]);
      expect(words('Топ')).toContain('Не враховано: 50,00 $');
      expect(all('.dash-note')).toHaveLength(1);
    },
  );

  it('Without a currency: each asset on its own, as before, and the question carries no currency', async () => {
    const b = books();
    b.state.entries.push(spend(b, b.groceries, '3000'), spend(b, b.groceries, '120', b.usd.id));
    await openWith(b, [incomeExpenses({}, { title: 'Дві' })]);
    expect(all('.dash-asset').map((e) => e.textContent?.trim())).toEqual(['UAH', 'USD']);
    expect(b.state.analytics).toEqual([expect.not.stringContaining('in=')]);
  });

  it('From a chart to the analytics: the links carry the currency, and without one the own currency of each row', async () => {
    const b = books();
    b.state.entries.push(spend(b, b.groceries, '3000'));
    await openWith(b, [
      incomeExpenses({ currency: b.uah.id }, { title: 'З валютою' }),
      incomeExpenses({}, { title: 'Без валюти' }),
    ]);
    const link = (title: string) =>
      cardOf(title).querySelector<HTMLAnchorElement>('.dash-links a')?.getAttribute('href');
    expect(link('З валютою')).toContain(`in=${b.uah.id}`);
    expect(link('Без валюти')).toContain('in=own');
    expect($('ws-dash-card')).toBeTruthy();
  });

  it('A converted row of «Топ категорій»: the link keeps the assets of the filter and the currency', async () => {
    const b = books();
    b.state.entries.push(spend(b, b.groceries, '3000'));
    await openWith(b, [
      topCategories(
        { currency: b.uah.id, filter: savedFilter({ asset: [b.uah.id, b.usd.id] }) },
        { title: 'Топ' },
      ),
    ]);
    const href = cardOf('Топ')
      .querySelector<HTMLAnchorElement>('a.dash-top-name')!
      .getAttribute('href')!;
    const params = new URL(href, 'http://x').searchParams;
    expect(params.getAll('asset').sort()).toEqual([b.uah.id, b.usd.id].sort());
    expect(params.get('category')).toBe(b.groceries.id);
    expect(params.get('period')).toBe('this-month');
  });

  it('A currency gone from the wallet: both cards of sums say so', async () => {
    const b = books();
    await openWith(b, [
      incomeExpenses({ currency: '99999' as never }, { title: 'Один' }),
      topCategories({ currency: '99999' as never }, { title: 'Два' }),
    ]);
    expect(words('Один')).toContain('Валюти цієї картки більше немає в гаманці.');
    expect(words('Два')).toContain('Валюти цієї картки більше немає в гаманці.');
  });

  it('Nothing in the period but a comparison row without a price: no sums, not a card of zeros', async () => {
    const b = books();
    b.state.entries.push(spend(b, b.groceries, '20', b.usd.id, '2026-11-05'));
    await openWith(b, [incomeExpenses({ currency: b.uah.id }, { title: 'Порожньо' })]);
    expect(words('Порожньо')).toContain('За цей період немає доходів і витрат.');
    expect(all('.dash-flow')).toHaveLength(0);
  });
});
