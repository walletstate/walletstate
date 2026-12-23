import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createGlobalAsset,
  createIncome,
  enableAsset,
  makeAdmin,
  registerWithWallet,
  setReportingCurrency,
} from './helpers';

const unique = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp => new RegExp(text.replace(/ /g, '\\s*'));

/**
 * 100 dollars with a market price of 40 and a later own one of 50, and 10 euros with an own price of 45 only: 5 450 by
 * all prices, 4 450 by market ones.
 */
async function pricedBooks(page: Page) {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
  const u = unique();
  const fiat = async (ticker: string, name: string) => {
    const id = await createGlobalAsset(page, {
      type: 'Fiat',
      ticker: `${ticker}-${u}`,
      name: `${name} ${u}`,
    });
    await enableAsset(page, id);
    return id;
  };
  const uah = await fiat('UAH', 'Гривня');
  const usd = await fiat('USD', 'Долар');
  const eur = await fiat('EUR', 'Євро');
  await setReportingCurrency(page, uah);
  const account = await createAccount(page, { name: 'Скарбничка', supportedAssets: [usd, eur] });
  const salary = await createAccount(page, { name: 'Зарплата', type: 'Income' });
  await createIncome(page, { account, category: salary, asset: usd, amount: '100' });
  await createIncome(page, { account, category: salary, asset: eur, amount: '10' });
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const market = await page.request.post('/api/admin/prices', {
    data: { base: usd, quote: uah, at: yesterday, value: '40' },
  });
  expect(market.status()).toBe(201);
  for (const [base, value] of [
    [usd, '50'],
    [eur, '45'],
  ]) {
    const own = await page.request.post('/api/prices', {
      data: { base, quote: uah, at: new Date().toISOString(), value },
    });
    expect(own.status()).toBe(201);
  }
  return { uah, eurName: `Євро ${u}` };
}

test('market prices in a link: the choice survives a reload and the other tab, and names what has own prices', async ({
  page,
}) => {
  const { eurName } = await pricedBooks(page);
  await page.goto('/analytics/net-worth');
  const prices = page.locator('.totals-compare ws-prices-select select');
  const value = page.locator('main .chart-value .amount').first();
  await expect(value).toContainText(money('5 450,00'));
  await prices.selectOption('market');
  await expect(page).toHaveURL(/prices=market/);
  await expect(value).toContainText(money('4 450,00'));
  await page.reload();
  await expect(prices).toHaveValue('market');
  await page.getByRole('link', { name: 'Доходи й витрати' }).click();
  await expect(page).toHaveURL(/\/analytics\?.*prices=market/);
  await page.getByRole('link', { name: 'Чиста вартість' }).click();
  await expect(prices).toHaveValue('market');
  await expect(value).toContainText(money('4 450,00'));
  await expect(page.locator('ws-own-priced')).toContainText('За власними цінами на');
  await expect(page.locator('ws-own-priced a')).toHaveText(eurName);
});

test('both cards of net worth by market prices: added in the editor, saved, reloaded, with equal figures', async ({
  page,
}) => {
  const { eurName } = await pricedBooks(page);
  const created = await page.request.post('/api/dashboards', {
    data: { name: 'Огляд', cards: [] },
  });
  expect(created.ok()).toBe(true);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  for (const [type, title] of [
    ['Чиста вартість', 'Фігура'],
    ['Чиста вартість у часі', 'Графік'],
  ] as const) {
    await page.getByRole('button', { name: 'Додати картку' }).first().click();
    const editor = page.getByRole('dialog');
    await editor
      .locator('.dash-type')
      .filter({ has: page.getByText(type, { exact: true }) })
      .click();
    await editor.locator('#card-prices').selectOption('Market');
    await editor.locator('#card-title').fill(title);
    await expect(editor.locator('.dash-preview')).toContainText(money('4 450,00'));
    await editor.getByRole('button', { name: 'Готово' }).click();
  }
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);
  await page.reload();
  const figure = card(page, 'Фігура');
  const line = card(page, 'Графік');
  await expect(figure.locator('.dash-figure .amount')).toContainText(money('4 450,00'));
  await expect(line.locator('.dash-chart-value .dash-figure .amount')).toContainText(
    money('4 450,00'),
  );
  await expect(figure.locator('.dash-period')).toHaveText('За ринковими цінами');
  await expect(line.locator('.dash-period')).toContainText('за ринковими цінами');
  await expect(figure.locator('ws-own-priced a')).toHaveText(eurName);
  await expect(line.locator('ws-own-priced a')).toHaveText(eurName);
});

for (const width of [3, 4]) {
  test(`all marks of one point fit a narrow card and do not move the plot: width ${width}`, async ({
    page,
  }) => {
    const { uah } = await pricedBooks(page);
    const pln = await createGlobalAsset(page, {
      type: 'Fiat',
      ticker: `PLN-${unique()}`,
      name: 'Злотий',
    });
    await enableAsset(page, pln);
    const jar = await createAccount(page, { name: 'Банка', supportedAssets: [pln, uah] });
    const gift = await createAccount(page, { name: 'Подарунок', type: 'Income' });
    await createIncome(page, { account: jar, category: gift, asset: pln, amount: '5' });
    const content = {
      type: 'NetWorthTrend',
      accounts: [],
      folders: [],
      period: 'last-12-months',
      step: 'month',
      prices: 'Market',
    };
    const created = await page.request.post('/api/dashboards', {
      data: { name: 'Огляд', cards: [{ title: 'Графік', width, height: 5, content }] },
    });
    expect(created.ok()).toBe(true);
    await page.goto('/home');
    const chart = card(page, 'Графік');
    const plot = chart.locator('.chart-plot:not([aria-busy])');
    await expect(plot).toBeVisible();
    await expect.poll(async () => (await plot.boundingBox())?.height ?? 0).toBeGreaterThan(100);
    await page.evaluate(async () => void (await document.fonts.ready));
    const before = await plot.boundingBox();
    await plot.focus();
    const pills = chart.locator('.chart-readout .pill');
    await expect(pills.filter({ hasText: 'є власні ціни' })).toBeVisible();
    await expect(pills.filter({ hasText: 'не все враховано' })).toBeVisible();
    expect(await plot.boundingBox()).toEqual(before);
    const button = (await chart.locator('.dash-chart-bar button').boundingBox())!;
    for (const pill of await pills.all()) {
      const box = (await pill.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(button.x);
    }
    const sideways = await chart
      .locator('.dash-card-body')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(sideways).toBeLessThanOrEqual(0);
  });
}
