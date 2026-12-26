import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import type { Card, IncomeExpensesSeries, NetWorthSeries } from '../../api/generated';
import { account, accounts, asset, walletAsset, walletAssets } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import {
  $,
  all,
  books,
  cardOf,
  cleanUp,
  incomeExpenses,
  balances,
  netWorth,
  incomeExpensesTrend,
  netWorthTrend,
  openWith,
  savedFilter,
  settle,
  wordsOf,
} from '../../../testing/home-fixture';
import { EntriesStore } from '../../core/entries/entries-store';

type Books = ReturnType<typeof books>;

const words = (title: string) => wordsOf(title).replace(/\s+/g, ' ');

/** A year of net worth: 200 000 ₴ a year ago, 250 000 ₴ now. */
const year = (asset: string): NetWorthSeries => ({
  asset: asset as never,
  step: 'month',
  period: { from: '2026-01-01', to: '2026-12-13' },
  opening: { total: '200000', unconverted: [], ownPriced: [] },
  points: [
    {
      from: '2026-01-01',
      to: '2026-11-30',
      complete: true,
      total: '225000',
      unconverted: [],
      ownPriced: [],
    },
    {
      from: '2026-12-01',
      to: '2026-12-13',
      complete: false,
      total: '250000',
      unconverted: [],
      ownPriced: [],
    },
  ],
});

/** Coffee by months: 500, 700 and 300 ₴ of the unfinished December, no income. */
const coffee = (asset: string): IncomeExpensesSeries => ({
  asset: asset as never,
  step: 'month',
  period: { from: '2026-10-01', to: '2026-12-13' },
  points: [
    {
      from: '2026-10-01',
      to: '2026-10-31',
      complete: true,
      income: '0',
      expenses: '500',
      unconverted: [],
    },
    {
      from: '2026-11-01',
      to: '2026-11-30',
      complete: true,
      income: '0',
      expenses: '700',
      unconverted: [],
    },
    {
      from: '2026-12-01',
      to: '2026-12-13',
      complete: false,
      income: '0',
      expenses: '300',
      unconverted: [],
    },
  ],
});

const withCafe = (b: Books) => {
  const cafe = account('Кафе', 'Expense');
  b.state.accounts = [...b.state.accounts, ...accounts(cafe)];
  b.state.entries = [
    ...b.state.entries,
    entry(
      [
        [b.monoBlack, b.uah.id, '-300'],
        [cafe, b.uah.id, '300'],
      ],
      { kind: 'Spending', datetime: '2026-12-02T10:00:00Z' },
    ),
  ];
  return cafe;
};

describe('chart cards of a dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  describe('Net worth over time', () => {
    it('A year of net worth: the last value, the change and the dates of the period', async () => {
      const b = books();
      b.state.series = { netWorth: () => year(b.uah.id) };
      await openWith(b, [netWorthTrend({}, { title: 'Рік' })]);
      await settle();
      const text = words('Рік');
      expect(text).toContain('250 000');
      expect(text).toContain('+25');
      expect(text).toContain('з 31.12.2025');
      expect($('.dash-period b')?.textContent).toBe('12 місяців');
      expect(all('ws-dash-card ws-line-chart .chart-plot')).toHaveLength(1);
      expect(b.state.seriesQueries).toEqual(['net-worth?period=last-12-months']);
    });

    it('The same as the figure beside it: the last point is the figure of «Чиста вартість»', async () => {
      const b = books();
      b.state.rates = { [b.usd.id]: '41.5' };
      await openWith(b, [
        netWorthTrend({ currency: b.uah.id }, { title: 'Графік' }),
        {
          width: 4,
          height: 2,
          content: { type: 'NetWorth', accounts: [], folders: [], currencies: [b.uah.id] },
          title: 'Фігура',
        },
      ]);
      await settle();
      const figure = cardOf('Фігура').querySelector('.amount')?.textContent;
      expect(cardOf('Графік').querySelector('.dash-chart-value .amount')?.textContent).toBe(figure);
    });

    const bondOf = (b: Books) => {
      const bond = asset('OVDP2027', 'ОВДП 2027', 'Bond');
      b.state.assets = [...b.state.assets, bond];
      b.state.walletAssets = [...b.state.walletAssets, ...walletAssets(walletAsset(bond))];
      return bond;
    };

    /** A year by market prices: the bond has own prices in November and now, and November lacks a flat. */
    const marketYear = (into: string, bond: string, flat: string): NetWorthSeries => {
      const [november, now] = year(into).points;
      return {
        ...year(into),
        points: [
          {
            ...november!,
            ownPriced: [bond as never],
            unconverted: [{ asset: flat as never, amount: '1' }],
          },
          { ...now!, total: '240000', ownPriced: [bond as never] },
        ],
      };
    };

    it('Line by market prices: the head, the own prices and the link carry the setting', async () => {
      const b = books();
      const bond = bondOf(b);
      b.state.series = { netWorth: () => marketYear(b.uah.id, bond.id, b.usd.id) };
      await openWith(b, [netWorthTrend({ prices: 'Market' }, { title: 'Ринок' })]);
      await settle();
      expect(b.state.seriesQueries).toEqual(['net-worth?period=last-12-months&prices=market']);
      const card = cardOf('Ринок');
      expect(card.querySelector('.dash-period')?.textContent?.replace(/\s+/g, ' ').trim()).toMatch(
        /^12 місяців · .+ · за ринковими цінами$/,
      );
      expect(card.querySelector('.dash-chart-value .amount')?.textContent).toContain('240');
      expect(card.querySelector('.chart-plot')?.getAttribute('aria-label')).toContain(
        'за ринковими цінами',
      );
      expect(card.querySelector('ws-own-priced p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'За власними цінами на 13.12.2026: ОВДП 2027',
      );
      expect(card.querySelector('ws-own-priced a')?.getAttribute('href')).toBe(
        `/assets/${bond.id}`,
      );
      const link = card.querySelector<HTMLAnchorElement>('.dash-links a')!;
      const href = new URL(link.getAttribute('href')!, 'http://x');
      expect(href.searchParams.get('prices')).toBe('market');
      link.click();
      await settle();
      expect($<HTMLSelectElement>('ws-prices-select select').value).toBe('market');
      expect(b.state.seriesQueries?.at(-1)).toContain('prices=market');
    });

    it('A marked point with own prices and a lack says both', async () => {
      const b = books();
      const bond = bondOf(b);
      b.state.series = { netWorth: () => marketYear(b.uah.id, bond.id, b.usd.id) };
      await openWith(b, [netWorthTrend({ prices: 'Market' }, { title: 'Позначки' })]);
      await settle();
      const plot = cardOf('Позначки').querySelector<HTMLElement>('.chart-plot')!;
      plot.dispatchEvent(new Event('focus'));
      plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
      await settle();
      const marks = Array.from(cardOf('Позначки').querySelectorAll('.chart-readout .pill')).map(
        (p) => p.textContent?.trim(),
      );
      expect(marks).toEqual(['є власні ціни', 'не все враховано']);
    });

    it('The same as the figure beside it, by market prices: each setting has a valuation of its own', async () => {
      const b = books();
      const bond = bondOf(b);
      const [all_] = [b.state.valuations![b.uah.id]!];
      b.state.valuationsMarket = {
        [b.uah.id]: { ...all_, total: '9000', ownPriced: [bond.id] },
      };
      b.state.series = {
        netWorth: (query) => ({
          ...year(b.uah.id),
          points: [
            {
              from: '2026-12-01',
              to: '2026-12-13',
              complete: false,
              total: query.get('prices') === 'market' ? '9000' : '9650',
              unconverted: [],
              ownPriced: [],
            },
          ],
        }),
      };
      const figure = (prices: 'All' | 'Market', title: string): Card => ({
        width: 4,
        height: 2,
        title,
        content: {
          type: 'NetWorth',
          accounts: [],
          folders: [],
          currencies: [b.uah.id],
          prices,
        },
      });
      await openWith(b, [
        figure('Market', 'Ринкова фігура'),
        figure('All', 'Уся фігура'),
        netWorthTrend({ currency: b.uah.id, prices: 'Market' }, { title: 'Ринковий графік' }),
      ]);
      await settle();
      const shown = (title: string) => cardOf(title).querySelector('.amount')?.textContent;
      expect(shown('Ринкова фігура')).toContain('9\u00a0000');
      expect(shown('Уся фігура')).toContain('9\u00a0650');
      expect(
        cardOf('Ринковий графік').querySelector('.dash-chart-value .amount')?.textContent,
      ).toBe(shown('Ринкова фігура'));
      expect([...b.state.valuationQueries!].sort()).toEqual([
        `in=${b.uah.id}`,
        `in=${b.uah.id}&prices=market`,
      ]);
    });

    it('Own prices of a figure: said in the head, the assets of the card named once, above what is not counted', async () => {
      const b = books();
      const bond = bondOf(b);
      const other = asset('OVDP2028', 'ОВДП 2028', 'Bond');
      b.state.assets = [...b.state.assets, other];
      b.state.walletAssets = [...b.state.walletAssets, ...walletAssets(walletAsset(other))];
      const own = (currency: string) => {
        const v = b.state.valuations![currency]!;
        return {
          ...v,
          ownPriced: [bond.id, other.id],
          accounts: v.accounts.map((a) =>
            a.account === b.monoBlack.id
              ? { ...a, ownPriced: [bond.id], unconverted: [{ asset: other.id, amount: '1' }] }
              : a.account === b.cash.id
                ? { ...a, ownPriced: [other.id] }
                : a,
          ),
        };
      };
      b.state.valuationsMarket = { [b.uah.id]: own(b.uah.id), [b.usd.id]: own(b.usd.id) };
      await openWith(b, [
        {
          width: 4,
          height: 2,
          title: 'Банк',
          content: {
            type: 'NetWorth',
            accounts: [b.monoBlack.id],
            folders: [],
            currencies: [b.uah.id, b.usd.id],
            prices: 'Market',
          },
        },
      ]);
      await settle();
      const card = cardOf('Банк');
      expect(card.querySelector('.dash-period')?.textContent?.trim()).toBe('За ринковими цінами');
      const notes = Array.from(card.querySelectorAll('.dash-note')).map((n) =>
        n.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(notes[0]).toBe('За власними цінами: ОВДП 2027');
      expect(notes[1]).toContain('Не враховано:');
    });

    it('Net worth cards stored without a price source: they show the same as before', async () => {
      const b = books();
      b.state.series = { netWorth: () => year(b.uah.id) };
      await openWith(b, [
        netWorth({}, { title: 'Фігура' }),
        netWorthTrend({}, { title: 'Графік' }),
      ]);
      await settle();
      expect(b.state.seriesQueries).toEqual(['net-worth?period=last-12-months']);
      expect(b.state.valuationQueries).toEqual(['']);
      expect(words('Фігура') + words('Графік')).not.toContain('ринковими');
      expect(all('ws-own-priced p')).toEqual([]);
    });

    it('Chosen folder of a chart was deleted: the card says so and does not widen to the whole wallet', async () => {
      const b = books();
      b.state.series = { netWorth: () => year(b.uah.id) };
      await openWith(b, [netWorthTrend({ folders: ['99999' as never] }, { title: 'Рахунки' })]);
      await settle();
      expect(words('Рахунки')).toContain('Вибраних рахунків і папок більше немає.');
      expect(b.state.seriesQueries).toEqual(['net-worth?period=last-12-months&folder=99999']);
    });

    it('From a chart to the analytics: the link carries the period, the folder, the currency and the step, and there is no link to the entries', async () => {
      const b = books();
      b.state.series = { netWorth: () => year(b.uah.id) };
      await openWith(b, [
        netWorthTrend(
          { folders: [b.banks.id], currency: b.uah.id, step: 'month' },
          { title: 'Банки' },
        ),
      ]);
      await settle();
      const links = Array.from(
        cardOf('Банки').querySelectorAll<HTMLAnchorElement>('.dash-links a'),
      );
      expect(links.map((l) => l.textContent?.trim())).toEqual(['Аналітика']);
      const href = new URL(links[0]!.getAttribute('href')!, 'http://x');
      expect(href.pathname).toBe('/analytics/net-worth');
      expect(href.searchParams.get('period')).toBe('last-12-months');
      expect(href.searchParams.get('folder')).toBe(b.banks.id);
      expect(href.searchParams.get('in')).toBe(b.uah.id);
      expect(href.searchParams.get('step')).toBe('month');
    });

    it('Nothing yet: no entries say that the chart appears after the first one', async () => {
      const b = books();
      b.state.entries = [];
      await openWith(b, [netWorthTrend({}, { title: 'Порожньо' })]);
      await settle();
      expect(words('Порожньо')).toContain('Ще нічого показати.');
    });

    it('A period that has not started: says so', async () => {
      const b = books();
      await openWith(b, [
        netWorthTrend(
          { period: null, from: '2027-02-01', to: '2027-02-28' },
          { title: 'Майбутнє' },
        ),
      ]);
      await settle();
      expect(words('Майбутнє')).toContain('Період ще не почався.');
    });

    it('Not counted: the last point names what has no price, with the date and the link to add one', async () => {
      const b = books();
      b.state.series = {
        netWorth: () => ({
          ...year(b.uah.id),
          points: [
            {
              from: '2026-12-01',
              to: '2026-12-13',
              complete: false,
              total: '250000',
              unconverted: [{ asset: b.usd.id, amount: '100' }],
              ownPriced: [],
            },
          ],
        }),
      };
      await openWith(b, [netWorthTrend({}, { title: 'Ціни' })]);
      await settle();
      expect(words('Ціни')).toContain('Не враховано на 13.12.2026');
      expect($('ws-dash-card .dash-note a')?.textContent).toContain('вказати ціну');
    });

    it('A currency of the chart that is gone from the wallet: the card says so', async () => {
      const b = books();
      b.state.series = { netWorth: () => ({ error: 'AssetNotFound', details: {} }) };
      await openWith(b, [netWorthTrend({ currency: '99999' as never }, { title: 'Валюта' })]);
      await settle();
      expect(words('Валюта')).toContain('Валюти цієї картки більше немає в гаманці.');
    });

    it('No currency to draw in: the card asks for one and a way to set it', async () => {
      const b = books();
      b.state.displayAsset = null as never;
      await openWith(b, [netWorthTrend({}, { title: 'Без валюти' })]);
      await settle();
      expect(words('Без валюти')).toContain('Графіку потрібна одна валюта.');
      expect(all('ws-dash-card .dash-message a[href="/settings"]')).toHaveLength(1);
    });

    it('The table and the marked point stay local to the card: the table shows the points and is not saved', async () => {
      const b = books();
      b.state.series = { netWorth: () => year(b.uah.id) };
      await openWith(b, [netWorthTrend({}, { title: 'Таблиця' })]);
      await settle();
      cardOf('Таблиця').querySelector<HTMLButtonElement>('.dash-chart-bar .icon-btn')!.click();
      await settle();
      expect(cardOf('Таблиця').querySelectorAll('table.chart-table tbody tr')).toHaveLength(2);
      expect(cardOf('Таблиця').querySelector('.chart-plot')).toBeNull();
    });
  });

  describe('Income and expenses over time', () => {
    it('Expenses of a category by months: bars of the three months, December unfinished, no income', async () => {
      const b = books();
      const cafe = withCafe(b);
      b.state.series = { incomeExpenses: () => coffee(b.uah.id) };
      await openWith(b, [
        incomeExpensesTrend(
          {
            filter: savedFilter({ period: 'last-12-months', category: [cafe.id] }),
            show: 'Expenses',
          },
          { title: 'Кафе' },
        ),
      ]);
      await settle();
      const card = cardOf('Кафе');
      expect(card.querySelectorAll('ws-bar-chart .chart-plot').length).toBe(1);
      expect(card.querySelector('.chart-readout')?.textContent).toContain('Витрати');
      expect(card.querySelector('.chart-readout')?.textContent).not.toContain('Доходи');
      expect(card.querySelector('.chart-readout')?.textContent).toContain('Неповний період');
      card.querySelector<HTMLButtonElement>('.dash-chart-bar .icon-btn')!.click();
      await settle();
      const rows = Array.from(card.querySelectorAll('table.chart-table tbody tr')).map((tr) =>
        tr.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(rows).toHaveLength(3);
      expect(rows.join('|')).toContain('500');
      expect(rows.join('|')).toContain('700');
      expect(rows.join('|')).toContain('300');
      expect(card.querySelector('table.chart-table')?.textContent).not.toContain('Доходи');
    });

    /** A series of whole months from October on: the income and the expenses of each. */
    const months = (
      asset: string,
      ...sums: readonly (readonly [string, string])[]
    ): IncomeExpensesSeries => ({
      ...coffee(asset),
      points: sums.map(([income, expenses], i) => ({
        ...coffee(asset).points[i]!,
        income,
        expenses,
      })),
    });
    const resultCard = async (
      series: (b: Books) => IncomeExpensesSeries,
      filter: Parameters<typeof savedFilter>[0] = {},
    ) => {
      const b = books();
      b.state.series = { incomeExpenses: () => series(b) };
      await openWith(b, [
        incomeExpensesTrend(
          { filter: savedFilter({ period: 'last-12-months', ...filter }), show: 'Result' },
          { title: 'Результат оренди' },
        ),
      ]);
      await settle();
      return { b, card: cardOf('Результат оренди') };
    };
    const mark = async (card: HTMLElement, key: string) => {
      card
        .querySelector('.chart-plot')!
        .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await settle();
      return card.querySelector('.chart-readout')?.textContent?.replace(/\s+/g, ' ') ?? '';
    };
    const table = async (card: HTMLElement) => {
      card.querySelector<HTMLButtonElement>('.dash-chart-bar .icon-btn')!.click();
      await settle();
      return card.querySelector('table.chart-table')!;
    };

    it('Net income of a subject: a bar per month, and the table has income, expenses and the result with totals', async () => {
      const { b, card } = await resultCard((x) =>
        months(x.uah.id, ['1000', '180'], ['1200', '216']),
      );
      expect(b.state.seriesQueries).toEqual(['income-expenses?period=last-12-months']);
      expect(card.querySelectorAll('.chart-bar.is-result')).toHaveLength(2);
      expect(await mark(card, 'Home')).toContain('+820,00');
      const shown = await table(card);
      expect(shown.querySelector('thead')?.textContent).toMatch(/Доходи.*Витрати.*Результат/s);
      expect(shown.querySelectorAll('tbody tr')[1]?.textContent).toContain('+984,00');
      expect(shown.querySelector('tfoot')?.textContent?.replace(/\s/g, ' ')).toContain('+1 804,00');
    });

    it('Month below zero: the readout says it with a minus and not in green', async () => {
      const { card } = await resultCard((x) => months(x.uah.id, ['0', '0'], ['15000', '22000']));
      await mark(card, 'Home');
      expect(await mark(card, 'ArrowRight')).toContain('−7 000,00');
      expect(card.querySelector('.chart-readout .amt-pos')).toBeNull();
    });

    it('Income and expenses that cancel out: the chart is drawn, and the month reads zero', async () => {
      const { card } = await resultCard((x) => months(x.uah.id, ['0', '0'], ['500', '500']));
      expect(card.querySelector('.chart-plot')).not.toBeNull();
      await mark(card, 'Home');
      const text = await mark(card, 'ArrowRight');
      expect(text).toContain('0,00');
      expect(text).not.toMatch(/[+−]/);
    });

    it('A result of nothing: the card says there is neither income nor expenses', async () => {
      const { card } = await resultCard((x) => months(x.uah.id, ['0', '0']));
      expect(card.querySelector('.chart-plot')).toBeNull();
      expect(card.textContent).toMatch(/немає (доходів|витрат)/);
    });

    it('A result without a price of a side: both sides are listed, and the month says it is not whole', async () => {
      const { card } = await resultCard((x) => {
        const series = months(x.uah.id, ['1000', '180'], ['1200', '216']);
        const [first, second] = series.points;
        return {
          ...series,
          points: [
            first!,
            { ...second!, unconverted: [{ asset: x.usd.id, income: '5', expenses: '20' }] },
          ],
        };
      });
      expect(card.querySelector('.dash-note')?.textContent).toMatch(/доходи.*витрати/s);
      expect(await mark(card, 'Home')).not.toContain('не все враховано');
      expect(await mark(card, 'End')).toContain('не все враховано');
      const rows = (await table(card)).querySelectorAll('tbody tr');
      expect(rows[0]?.textContent).not.toContain('не все враховано');
      expect(rows[1]?.textContent).toContain('не все враховано');
    });

    it('Equal to the sums beside it: the series is asked for the filter of the card, converted when it has a currency', async () => {
      const b = books();
      b.state.series = { incomeExpenses: () => coffee(b.uah.id) };
      await openWith(b, [
        incomeExpensesTrend({ currency: b.uah.id, step: 'month' }, { title: 'Графік' }),
      ]);
      await settle();
      expect(b.state.seriesQueries).toEqual([
        `income-expenses?period=last-12-months&step=month&in=${b.uah.id}`,
      ]);
    });

    it('Show decides the sides but not the question: switching it asks nothing again', async () => {
      const b = books();
      b.state.series = { incomeExpenses: () => coffee(b.uah.id) };
      await openWith(b, [incomeExpensesTrend({ show: 'Income' }, { title: 'Дохід' })]);
      await settle();
      expect(b.state.seriesQueries).toEqual(['income-expenses?period=last-12-months']);
      expect(words('Дохід')).toContain('За цей період немає доходів.');
    });

    it('Step too small for the period: the card says the step is too small', async () => {
      const b = books();
      b.state.series = { incomeExpenses: () => ({ error: 'SeriesTooLong', details: {} }) };
      await openWith(b, [incomeExpensesTrend({ step: 'day' }, { title: 'Дні' })]);
      await settle();
      expect(words('Дні')).toContain('Крок «Дні» задрібний для цього періоду');
    });

    it('A filter whose accounts are gone: the card says so and never widens', async () => {
      const b = books();
      await openWith(b, [
        incomeExpensesTrend(
          { filter: savedFilter({ period: 'last-12-months', account: ['99999'] }) },
          { title: 'Втрачено' },
        ),
      ]);
      await settle();
      expect(words('Втрачено')).toContain('більше немає');
      expect(b.state.seriesQueries).toEqual([
        'income-expenses?period=last-12-months&account=99999',
      ]);
    });

    it('Not counted: what has no price is named under the bars', async () => {
      const b = books();
      b.state.series = {
        incomeExpenses: () => ({
          ...coffee(b.uah.id),
          points: [
            {
              from: '2026-12-01',
              to: '2026-12-13',
              complete: false,
              income: '0',
              expenses: '300',
              unconverted: [{ asset: b.usd.id, income: '0', expenses: '20' }],
            },
          ],
        }),
      };
      await openWith(b, [incomeExpensesTrend({}, { title: 'Без ціни' })]);
      await settle();
      expect(words('Без ціни')).toContain('Не враховано:');
    });

    it('Equal to the sums beside it: the last bar is the figure of a real sums card', async () => {
      const b = books();
      const cafe = withCafe(b);
      b.state.series = {
        incomeExpenses: () => ({
          ...coffee(b.uah.id),
          points: coffee(b.uah.id).points.slice(-1),
        }),
      };
      const filter = savedFilter({ category: [cafe.id] });
      await openWith(b, [
        incomeExpenses({ filter, currency: b.uah.id, compare: 'None' }, { title: 'Суми' }),
        incomeExpensesTrend(
          { filter: { ...filter, period: 'last-12-months' }, show: 'Expenses', currency: b.uah.id },
          { title: 'Графік' },
        ),
      ]);
      await settle();
      cardOf('Графік').querySelector<HTMLButtonElement>('.dash-chart-bar .icon-btn')!.click();
      await settle();
      const rows = cardOf('Графік').querySelectorAll('table.chart-table tbody tr');
      const last = rows[rows.length - 1]
        ?.querySelector('.amount')
        ?.textContent?.trim()
        .replace(/\s/g, ' ');
      expect(last).toBe('300,00 ₴');
      expect(words('Суми').replace(/\s/g, ' ')).toContain('Витрати ' + last);
    });

    it('Show decides the sides, not the question: two cards that differ only in it ask once', async () => {
      const b = books();
      b.state.series = { incomeExpenses: () => coffee(b.uah.id) };
      await openWith(b, [
        incomeExpensesTrend({ show: 'Both' }, { title: 'Д' }),
        incomeExpensesTrend({ show: 'Expenses' }, { title: 'В' }),
      ]);
      await settle();
      expect(b.state.seriesQueries).toHaveLength(1);
      expect(all('ws-bar-chart .chart-plot:not([aria-busy])')).toHaveLength(2);
    });

    it('Equal charts share one question, and a write asks again once and keeps the drawing meanwhile', async () => {
      const b = books();
      b.state.series = { netWorth: () => year(b.uah.id) };
      await openWith(b, [
        netWorthTrend({}, { title: 'Перша' }),
        netWorthTrend({}, { title: 'Друга' }),
      ]);
      await settle();
      expect(b.state.seriesQueries).toHaveLength(1);
      TestBed.inject(EntriesStore).written.update((n) => n + 1);
      expect(all('ws-line-chart .chart-plot:not([aria-busy])')).toHaveLength(2);
      await settle();
      expect(b.state.seriesQueries).toHaveLength(2);
      expect(all('ws-line-chart .chart-plot:not([aria-busy])')).toHaveLength(2);
    });

    it('The pill: a point that lacks a price says «не все враховано» in the table', async () => {
      const b = books();
      b.state.series = {
        netWorth: () => ({
          ...year(b.uah.id),
          points: [
            {
              from: '2026-12-01',
              to: '2026-12-13',
              complete: false,
              total: '250000',
              unconverted: [{ asset: b.usd.id, amount: '100' }],
              ownPriced: [],
            },
          ],
        }),
      };
      await openWith(b, [netWorthTrend({}, { title: 'Ціни' })]);
      await settle();
      cardOf('Ціни').querySelector<HTMLButtonElement>('.dash-chart-bar .icon-btn')!.click();
      await settle();
      expect(cardOf('Ціни').querySelector('table.chart-table tbody')?.textContent).toContain(
        'не все враховано',
      );
    });

    it('The links of the bars carry the step, no comparison and the currency; without a currency none', async () => {
      const b = books();
      await openWith(b, [
        incomeExpensesTrend({ step: 'month', currency: b.uah.id }, { title: 'З валютою' }),
        incomeExpensesTrend({}, { title: 'Без валюти' }),
        netWorthTrend({}, { title: 'Рух' }),
      ]);
      await settle();
      const href = (title: string) =>
        new URL(
          cardOf(title).querySelector<HTMLAnchorElement>('.dash-links a')!.getAttribute('href')!,
          'http://x',
        );
      expect(href('З валютою').searchParams.get('step')).toBe('month');
      expect(href('З валютою').searchParams.get('compare')).toBe('none');
      expect(href('З валютою').searchParams.get('in')).toBe(b.uah.id);
      expect(href('Без валюти').searchParams.has('in')).toBe(false);
      expect(href('Без валюти').searchParams.has('step')).toBe(false);
      expect(href('Рух').searchParams.has('in')).toBe(false);
    });

    it('What has no price on the side that is not shown is not named', async () => {
      const b = books();
      b.state.series = {
        incomeExpenses: () => ({
          ...coffee(b.uah.id),
          points: [
            {
              from: '2026-12-01',
              to: '2026-12-13',
              complete: false,
              income: '1000',
              expenses: '300',
              unconverted: [{ asset: b.usd.id, income: '0', expenses: '20' }],
            },
          ],
        }),
      };
      await openWith(b, [incomeExpensesTrend({ show: 'Income' }, { title: 'Доходи' })]);
      await settle();
      expect(words('Доходи')).not.toContain('Не враховано');
    });

    it('A currency gone from the wallet on the cards of net worth and balances: the card says so', async () => {
      const b = books();
      await openWith(b, [
        netWorth({ currencies: ['99999' as never] }, { title: 'Вартість' }),
        balances({ currency: '99999' as never }, { title: 'Баланси' }),
      ]);
      await settle();
      expect(words('Вартість')).toContain('Валюти цієї картки більше немає в гаманці.');
      expect(words('Баланси')).toContain('Валюти цієї картки більше немає в гаманці.');
    });
  });
});
