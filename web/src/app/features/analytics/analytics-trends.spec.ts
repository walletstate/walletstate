import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, vi } from 'vitest';

import type { IncomeExpensesSeries, NetWorthSeries } from '../../api/generated';
import { $, all, choose, entry, ledger, text } from '../../../testing/entries-fixture';
import { asset, walletAsset, walletAssets } from '../../../testing/fake-api';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const url = () => TestBed.inject(Router).url;
const clean = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();
const rows = (title: string) =>
  Array.from(
    all('.totals-card')
      .find((c) => c.querySelector('h2')?.textContent === title)
      ?.querySelectorAll('tbody tr') ?? [],
  ).map((tr) => ({
    name: clean(tr.querySelector('th')),
    cells: Array.from(tr.querySelectorAll('td')).map((td) => clean(td)),
    row: tr,
  }));

/** December 2026: salary and groceries in hryvnias, a commission in dollars. */
function books(rate: string | null = '40') {
  const f = ledger((f) => [
    entry(
      [
        [f.monoBlack, f.uah.id, '-1000'],
        [f.groceries, f.uah.id, '1000'],
      ],
      { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
    ),
    entry(
      [
        [f.salary, f.uah.id, '-40000'],
        [f.bankUah, f.uah.id, '40000'],
      ],
      { kind: 'Income', datetime: '2026-12-01T10:00:00Z' },
    ),
    entry(
      [
        [f.monoBlack, f.usd.id, '-50'],
        [f.commission, f.usd.id, '50'],
      ],
      { kind: 'Spending', datetime: '2026-12-02T10:00:00Z' },
    ),
  ]);
  f.state.rates = rate ? { [f.usd.id]: rate } : {};
  return f;
}

const flows = (asset: string): IncomeExpensesSeries => ({
  asset: asset as never,
  step: 'month',
  period: { from: '2026-12-01', to: '2026-12-13' },
  points: [
    {
      from: '2026-11-01',
      to: '2026-11-30',
      complete: true,
      income: '38000',
      expenses: '9000',
      unconverted: [],
    },
    {
      from: '2026-12-01',
      to: '2026-12-13',
      complete: false,
      income: '40000',
      expenses: '3000',
      unconverted: [],
    },
  ],
});

const worth = (asset: string): NetWorthSeries => ({
  asset: asset as never,
  step: 'month',
  period: { from: '2026-01-01', to: '2026-12-13' },
  opening: { total: '400000', unconverted: [], ownPriced: [] },
  points: [
    {
      from: '2026-01-01',
      to: '2026-01-31',
      complete: true,
      total: '410000',
      unconverted: [],
      ownPriced: [],
    },
    {
      from: '2026-12-01',
      to: '2026-12-13',
      complete: false,
      total: '500000',
      unconverted: [],
      ownPriced: [],
    },
  ],
});

describe('«Аналітика»: sums and charts in one currency', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    cleanUp();
  });

  it('Sums in the reporting currency: with a reporting currency the default converts and the chart is drawn', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { incomeExpenses: () => flows(f.uah.id) };
    await startApp(f.state, '/analytics');
    expect(f.state.analytics).toEqual([`period=this-month&compare=previous&in=${f.uah.id}`]);
    expect(f.state.seriesQueries).toEqual([`income-expenses?period=this-month&in=${f.uah.id}`]);
    expect($('.totals-dates').closest('div')?.textContent).toContain(
      'Суми перераховано за цінами кожного дня',
    );
    expect(all('ws-bar-chart .chart-plot')).toHaveLength(1);
    expect($('ws-bar-chart .chart-plot').getAttribute('aria-label')).toContain('по місяцях');
  });

  it('Currency in a link: a chosen currency goes into the address and back, and the default leaves it', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, `/analytics?in=${f.usd.id}&step=week`);
    expect(f.state.analytics?.[0]).toContain(`in=${f.usd.id}`);
    expect(f.state.seriesQueries?.[0]).toBe(
      `income-expenses?period=this-month&step=week&in=${f.usd.id}`,
    );
    const select = $<HTMLSelectElement>('.totals-compare ws-currency-select select');
    expect(select.value).toBe(f.usd.id);
    await choose(select, 'UAH');
    expect(url()).toBe('/analytics?step=week');
  });

  it('drops a currency the wallet does not have from the address', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, '/analytics?in=999999999');
    await settle();
    expect(url()).toBe('/analytics');
  });

  it('Two assets stay apart: «Кожна окремо» sends no currency, draws no chart and keeps a row per asset', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, '/analytics?in=own');
    expect(f.state.analytics).toEqual(['period=this-month&compare=previous']);
    expect(f.state.seriesQueries ?? []).toEqual([]);
    expect(all('ws-bar-chart')).toEqual([]);
    expect(clean($('.chart-message h3'))).toBe('Для графіка потрібна одна валюта');
    expect(rows('Підсумок').map((r) => r.name)).toEqual(['UAH', 'USD']);
  });

  it('Chart without a currency: a wallet with no reporting currency offers a choice, and a pick draws the chart', async () => {
    const f = books();
    f.state.series = { incomeExpenses: () => flows(f.uah.id) };
    await startApp(f.state, '/analytics');
    expect(f.state.seriesQueries ?? []).toEqual([]);
    expect(all('ws-bar-chart')).toEqual([]);
    const select = $<HTMLSelectElement>('.chart-message select');
    expect(select.value).toBe('');
    await choose(select, 'UAH');
    expect(url()).toBe(`/analytics?in=${f.uah.id}`);
    expect(all('ws-bar-chart .chart-plot')).toHaveLength(1);
  });

  it('Wallet without a reporting currency: the sums stay on their own until a currency is chosen', async () => {
    const f = books();
    await startApp(f.state, '/analytics');
    expect(f.state.analytics).toEqual(['period=this-month&compare=previous']);
    expect(rows('Підсумок').map((r) => r.name)).toEqual(['UAH', 'USD']);
    expect(all('.totals-unpriced')).toEqual([]);
  });

  it('Sum without a price: an asset without a rate stays a row of its own marked «не враховано»', async () => {
    const f = books(null);
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, '/analytics');
    const summary = rows('Підсумок');
    expect(summary.map((r) => r.name)).toEqual(['UAH']);
    const unpriced = all('.totals-card .totals-unpriced');
    expect(unpriced.length).toBeGreaterThan(0);
    expect(clean(unpriced[0])).toContain('не враховано');
  });

  it('Entries behind a converted sum: the link has no asset of the currency and keeps the assets of the filter', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, `/analytics?asset=${f.usd.id}&asset=${f.uah.id}`);
    const hrefs = all<HTMLAnchorElement>('.totals-card tbody a').map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      const query = new URLSearchParams(href?.split('?')[1]);
      expect(href?.startsWith('/entries?')).toBe(true);
      expect(query.getAll('asset').sort()).toEqual([f.uah.id, f.usd.id].sort());
    }
    expect(hrefs.some((h) => h?.includes(`category=${f.commission.id}`))).toBe(true);
    const plain = books();
    plain.state.displayAsset = plain.uah.id;
    cleanUp();
    TestBed.resetTestingModule();
    await startApp(plain.state, '/analytics');
    const open = all<HTMLAnchorElement>('.totals-card tbody a').map((a) => a.getAttribute('href'));
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((h) => !h?.includes('asset='))).toBe(true);
  });

  it('keeps the focus on the step select after a change, and the table a table', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { incomeExpenses: () => flows(f.uah.id) };
    await startApp(f.state, '/analytics');
    all<HTMLButtonElement>('ws-bar-chart .chart-head button')[0]?.click();
    await settle();
    expect(all('ws-bar-chart .chart-table')).toHaveLength(1);
    const select = $<HTMLSelectElement>('ws-bar-chart ws-step-select select');
    select.focus();
    await choose(select, 'Тижні');
    expect($<HTMLSelectElement>('ws-bar-chart ws-step-select select')).toBe(select);
    expect(document.activeElement).toBe(select);
    expect(all('ws-bar-chart .chart-table')).toHaveLength(1);
    expect(all('ws-bar-chart .chart-plot')).toEqual([]);
    await choose($<HTMLSelectElement>('.totals-compare ws-currency-select select'), 'USD');
    expect(all('ws-bar-chart .chart-table')).toHaveLength(1);
  });

  it('offers the reporting currency even when it is retired, and the active ones', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.walletAssets = f.state.walletAssets.map((w) =>
      w.asset.id === f.uah.id ? { ...w, asset: { ...w.asset, isActive: false } } : w,
    );
    await startApp(f.state, '/analytics');
    const select = $<HTMLSelectElement>('.totals-compare ws-currency-select select');
    const labels = Array.from(select.options).map((o) => o.textContent?.trim());
    expect(labels.some((l) => l?.startsWith('UAH'))).toBe(true);
    expect(labels.some((l) => l?.startsWith('USD'))).toBe(true);
    expect(select.value).toBe(f.uah.id);
  });

  it('adds no tab stop to a converted sum', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, '/analytics');
    expect(all('.totals-card ws-amount[tabindex]')).toEqual([]);
  });

  it('The chart fails: the message with a retry shows, the tables stay, and a retry loads again', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    let fails = true;
    f.state.series = {
      incomeExpenses: () => (fails ? { error: 'InternalError', details: {} } : flows(f.uah.id)),
    };
    await startApp(f.state, '/analytics');
    expect(clean($('.chart-message h3'))).toBe('Не вдалося завантажити графік');
    expect(rows('Витрати').length).toBeGreaterThan(0);
    fails = false;
    const retry = all<HTMLButtonElement>('.chart-message button').find(
      (b) => clean(b) === 'Спробувати ще раз',
    );
    retry?.click();
    await settle();
    expect(all('ws-bar-chart .chart-plot')).toHaveLength(1);
  });

  it('A year by months: the step is chosen from those that fit, and a long step is not offered', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = {
      incomeExpenses: () => ({
        ...flows(f.uah.id),
        period: { from: '2025-01-01', to: '2026-12-13' },
      }),
    };
    await startApp(f.state, '/analytics?from=2025-01-01&to=2026-12-13');
    const steps = Array.from($<HTMLSelectElement>('ws-step-select select').options).map((o) =>
      o.textContent?.trim(),
    );
    expect(steps).toEqual(['Автоматично', 'Тижні', 'Місяці', 'Квартали', 'Роки']);
    await choose($<HTMLSelectElement>('ws-step-select select'), 'Місяці');
    expect(url()).toContain('step=month');
    expect(f.state.seriesQueries?.at(-1)).toContain('step=month');
  });

  it('keeps the tabs on the same period and currency', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, `/analytics?period=last-month&in=${f.usd.id}`);
    const tab = $<HTMLAnchorElement>('ws-analytics-tabs a[href^="/analytics/net-worth"]');
    expect(tab.getAttribute('href')).toContain('period=last-month');
    expect(tab.getAttribute('href')).toContain(`in=${f.usd.id}`);
    expect(text(all('ws-analytics-tabs a'))).toEqual(['Доходи й витрати', 'Чиста вартість']);
  });
});

describe('«Чиста вартість»', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    cleanUp();
  });

  it('Change over the year: the last value, the change as an amount and in whole percent', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => worth(f.uah.id) };
    await startApp(f.state, '/analytics/net-worth');
    expect(f.state.seriesQueries).toEqual([`net-worth?period=this-year&in=${f.uah.id}`]);
    const value = clean($('.chart-value'));
    expect(value).toContain('500 000,00 ₴');
    expect(value).toContain('+100 000,00 ₴');
    expect(value).toContain('+25 %');
    expect(value).toContain('31.12.2025');
  });

  it('shows «—» for the change when the opening value is not positive', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = {
      netWorth: () => ({
        ...worth(f.uah.id),
        opening: { total: '0', unconverted: [], ownPriced: [] },
      }),
    };
    await startApp(f.state, '/analytics/net-worth');
    expect(clean($('.chart-value'))).toContain('—');
    expect(clean($('.chart-value'))).not.toContain('%');
  });

  it('offers a currency choice without one, and says there is nothing to show without points', async () => {
    const f = books();
    f.state.entries = [];
    await startApp(f.state, '/analytics/net-worth');
    expect(clean($('.chart-message h3'))).toBe('Для графіка потрібна одна валюта');
    expect(f.state.seriesQueries ?? []).toEqual([]);
    await choose($<HTMLSelectElement>('.chart-message select'), 'UAH');
    expect(clean($('.chart-message h3'))).toBe('Тут ще нема що показати');
  });

  it('reads «Кожна окремо» as the reporting currency', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => worth(f.uah.id) };
    await startApp(f.state, '/analytics/net-worth?in=own');
    expect(f.state.seriesQueries).toEqual([`net-worth?period=this-year&in=${f.uah.id}`]);
    const options = Array.from(
      $<HTMLSelectElement>('.totals-compare ws-currency-select select').options,
    ).map((o) => o.textContent?.trim());
    expect(options).not.toContain('Кожна окремо');
  });

  it('Only some accounts: the chosen accounts go to the server, and chosen ones that are gone are said so', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => worth(f.uah.id) };
    await startApp(f.state, `/analytics/net-worth?account=${f.bankUah.id}`);
    expect(f.state.seriesQueries?.[0]).toContain(`account=${f.bankUah.id}`);
    cleanUp();
    TestBed.resetTestingModule();
    const g = books();
    g.state.displayAsset = g.uah.id;
    await startApp(g.state, '/analytics/net-worth?account=999999999');
    expect(clean($('.chart-message h3'))).toBe('Вибраних рахунків більше немає');
    expect(g.state.seriesQueries ?? []).toEqual([]);
    $<HTMLButtonElement>('.chart-message button').click();
    await settle();
    expect(url()).not.toContain('account=');
  });

  it('Filter kept between the tabs: a category chosen on the first tab is kept in the address, not applied here', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => worth(f.uah.id) };
    await startApp(
      f.state,
      `/analytics/net-worth?category=${f.groceries.id}&account=${f.bankUah.id}&period=this-year`,
    );
    const query = f.state.seriesQueries?.[0] ?? '';
    expect(query).toContain(`account=${f.bankUah.id}`);
    expect(query).not.toContain('category=');
    const back = $<HTMLAnchorElement>(
      'ws-analytics-tabs a[href^="/analytics"]:not([href*="net-worth"])',
    );
    expect(back.getAttribute('href')).toContain(`category=${f.groceries.id}`);
  });

  it('says there is nothing to show yet when the accounts have no entry, also for this year', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.entries = [];
    await startApp(f.state, '/analytics/net-worth');
    expect(f.state.seriesQueries).toEqual([`net-worth?period=this-year&in=${f.uah.id}`]);
    expect(clean($('.chart-message h3'))).toBe('Тут ще нема що показати');
    expect(all('ws-line-chart .chart-plot')).toEqual([]);
  });

  it('says the period has not started when it begins after today', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, '/analytics/net-worth?from=2027-02-01&to=2027-03-01');
    expect(clean($('.chart-message h3'))).toBe('Цей період ще не почався');
  });

  it('keeps the focus on the step select and the table when the step changes', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    await startApp(f.state, '/analytics/net-worth');
    all<HTMLButtonElement>('ws-line-chart .chart-head button')[0]?.click();
    await settle();
    expect(all('ws-line-chart .chart-table')).toHaveLength(1);
    const select = $<HTMLSelectElement>('ws-line-chart ws-step-select select');
    select.focus();
    await choose(select, 'Тижні');
    expect(document.activeElement).toBe($('ws-line-chart ws-step-select select'));
    expect(all('ws-line-chart .chart-table')).toHaveLength(1);
  });

  it('shows the change in the colour of the text, with the sign alone to tell it', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => worth(f.uah.id) };
    await startApp(f.state, '/analytics/net-worth');
    expect(all('.chart-value .amt-pos')).toEqual([]);
  });

  it('The chart fails: the message with a retry shows', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => ({ error: 'InternalError', details: {} }) };
    await startApp(f.state, '/analytics/net-worth');
    expect(clean($('.chart-message h3'))).toBe('Не вдалося завантажити графік');
    expect(all('.chart-message button').map(clean)).toContain('Спробувати ще раз');
  });

  /** A year of net worth by market prices; a bond has own prices only in October. */
  const marketYear = (into: string, bond: string): NetWorthSeries => ({
    ...worth(into),
    points: [
      {
        from: '2026-10-01',
        to: '2026-10-31',
        complete: true,
        total: '410000',
        unconverted: [],
        ownPriced: [bond as never],
      },
      {
        from: '2026-12-01',
        to: '2026-12-13',
        complete: false,
        total: '500000',
        unconverted: [],
        ownPriced: [],
      },
    ],
  });

  const tab = (name: string) =>
    all<HTMLAnchorElement>('ws-analytics-tabs a').find((a) => clean(a) === name)!;
  const prices = () => $<HTMLSelectElement>('.totals-compare ws-prices-select select');

  it('Market prices in a link: the choice is in the address and stays through a reload and the other tab', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => worth(f.uah.id) };
    await startApp(f.state, '/analytics/net-worth');
    expect(prices().value).toBe('all');
    expect(Array.from(prices().options).map(clean)).toEqual(['Усі ціни', 'Ринкові ціни']);
    expect(clean($('.totals-bar .form-note'))).toBe('Кожну точку перераховано за цінами того дня');
    await choose(prices(), 'Ринкові ціни');
    expect(url()).toBe('/analytics/net-worth?prices=market');
    expect(f.state.seriesQueries?.at(-1)).toBe(
      `net-worth?period=this-year&in=${f.uah.id}&prices=market`,
    );
    expect(clean($('.totals-bar .form-note'))).toBe(
      'Кожну точку перераховано за ринковими цінами того дня',
    );
    expect($('ws-line-chart .chart-plot').getAttribute('aria-label')).toContain(
      'по місяцях за ринковими цінами',
    );
    // A reload opens the address anew.
    cleanUp();
    TestBed.resetTestingModule();
    await startApp(f.state, '/analytics/net-worth?prices=market');
    expect(prices().value).toBe('market');
    tab('Доходи й витрати').click();
    await settle();
    expect(url()).toBe('/analytics?prices=market');
    tab('Чиста вартість').click();
    await settle();
    expect(url()).toBe('/analytics/net-worth?prices=market');
    expect(f.state.seriesQueries?.at(-1)).toContain('prices=market');
    await choose(prices(), 'Усі ціни');
    expect(url()).toBe('/analytics/net-worth');
    expect(f.state.seriesQueries?.at(-1)).not.toContain('prices');
  });

  it('drops another value of `prices` from the address and shows all prices', async () => {
    const f = books();
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => worth(f.uah.id) };
    await startApp(f.state, '/analytics/net-worth?prices=manual');
    await settle();
    expect(url()).toBe('/analytics/net-worth');
    expect(f.state.seriesQueries).toEqual([`net-worth?period=this-year&in=${f.uah.id}`]);
    expect(all('ws-own-priced p')).toEqual([]);
  });

  it('Own prices of the marked point: none is named at first, the bond for October, above what is not counted', async () => {
    const f = books();
    const bond = asset('OVDP2027', 'ОВДП 2027', 'Bond');
    f.state.assets = [...f.state.assets, bond];
    f.state.walletAssets = [...f.state.walletAssets, ...walletAssets(walletAsset(bond))];
    f.state.displayAsset = f.uah.id;
    f.state.series = { netWorth: () => marketYear(f.uah.id, bond.id) };
    await startApp(f.state, '/analytics/net-worth?prices=market');
    expect(all('ws-own-priced p')).toEqual([]);
    const plot = $<HTMLElement>('ws-line-chart .chart-plot');
    plot.dispatchEvent(new Event('focus'));
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    await settle();
    expect(clean($('ws-own-priced p'))).toBe('За власними цінами на 31.10.2026: ОВДП 2027');
    expect($('ws-own-priced a').getAttribute('href')).toBe(`/assets/${bond.id}`);
  });
});
