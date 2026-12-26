import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  choose,
  createAccount,
  createFolder,
  createIncome,
  createSpending,
  createSubject,
  monthStarts,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
} from './helpers';

const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

async function dashboard(page: Page, cards: object[]): Promise<void> {
  const response = await page.request.post('/api/dashboards', { data: { name: 'Огляд', cards } });
  expect(response.ok()).toBe(true);
}

const emptyFilter = {
  account: [],
  kind: [],
  category: [],
  asset: [],
  subject: [],
  folder: [],
  tag: [],
};

const netWorthTrend = (title: string, more: object = {}, width = 6, height = 4) => ({
  title,
  width,
  height,
  content: {
    type: 'NetWorthTrend',
    accounts: [],
    folders: [],
    period: 'last-12-months',
    ...more,
  },
});

const flowsTrend = (title: string, filter: object = {}, more: object = {}, width = 6) => ({
  title,
  width,
  height: 4,
  content: {
    type: 'IncomeExpensesTrend',
    filter: { period: 'last-12-months', ...emptyFilter, ...filter },
    show: 'Both',
    ...more,
  },
});

/** Books with money on two accounts in UAH and the reporting currency UAH. */
async function moneyBooks(page: Page) {
  const books = await seedBooks(page, 2);
  await setReportingCurrency(page, books.uah);
  const { lastMonth, thisMonth } = await monthStarts(page);
  await createIncome(page, {
    account: books.monoBlack,
    category: books.salary,
    asset: books.uah,
    amount: '40000',
    datetime: lastMonth,
  });
  await createSpending(page, {
    account: books.monoBlack,
    category: books.groceries,
    asset: books.uah,
    amount: '1200',
    datetime: thisMonth,
  });
  return { ...books, lastMonth, thisMonth };
}

async function openEditor(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
}

async function save(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
});

test('adding a chart: it starts with 12 months, shows a preview, is saved and drawn again after a reload', async ({
  page,
}) => {
  await moneyBooks(page);
  await dashboard(page, []);
  await page.goto('/home');
  await openEditor(page);
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor.locator('.dash-type', { hasText: 'Витрати й доходи в часі' }).click();
  await expect(editor.locator('.period-opt[aria-pressed="true"]')).toHaveText('12 місяців');
  await editor.locator('#card-title').fill('Рух грошей');
  await expect(editor.locator('.dash-preview .chart-plot')).toBeVisible();
  await editor.getByRole('button', { name: 'Готово' }).click();
  await save(page);
  await page.reload();
  await expect(card(page, 'Рух грошей').locator('.chart-plot:not([aria-busy])')).toBeVisible();
  await expect(card(page, 'Рух грошей').locator('.dash-period b')).toHaveText('12 місяців');
});

test('adding a chart of net worth over time with the folder «Банки»: saved with it and drawn again after a reload', async ({
  page,
}) => {
  await moneyBooks(page);
  await dashboard(page, []);
  await page.goto('/home');
  await openEditor(page);
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor.locator('.dash-type', { hasText: 'Чиста вартість у часі' }).click();
  await expect(editor.locator('.period-opt[aria-pressed="true"]')).toHaveText('12 місяців');
  await editor.locator('.filter-section-head', { hasText: 'Рахунки' }).click();
  await editor.locator('.check-row', { hasText: 'Банки' }).click();
  await editor.locator('#card-title').fill('Банки в часі');
  await expect(editor.locator('.dash-preview .chart-plot:not([aria-busy])')).toBeVisible();
  await editor.getByRole('button', { name: 'Готово' }).click();
  await save(page);
  await page.reload();
  await expect(card(page, 'Банки в часі').locator('.chart-plot:not([aria-busy])')).toBeVisible();
  const saved = (await (await page.request.get('/api/dashboards')).json()) as {
    cards: { content: { type: string; folders: string[]; period: string } }[];
  }[];
  const content = saved[0]!.cards[0]!.content;
  expect(content.type).toBe('NetWorthTrend');
  expect(content.folders).toHaveLength(1);
  expect(content.period).toBe('last-12-months');
});

test('from a chart to the analytics: the link keeps the period, the folder, the currency and the step, and the last value is the same', async ({
  page,
}) => {
  const books = await moneyBooks(page);
  const folders = (await (await page.request.get('/api/folders?kind=Accounts')).json()) as {
    id: string;
    name: string;
  }[];
  const banks = folders.find((f) => f.name === 'Банки')!.id;
  await dashboard(page, [
    netWorthTrend('Рахунки в часі', {
      folders: [banks],
      currency: books.uah,
      step: 'month',
    }),
  ]);
  await page.goto('/home');
  const last = await card(page, 'Рахунки в часі')
    .locator('.dash-chart-value .dash-figure .amount')
    .innerText();
  await card(page, 'Рахунки в часі').getByRole('link', { name: 'Аналітика' }).click();
  await expect(page).toHaveURL(/\/analytics\/net-worth\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('period')).toBe('last-12-months');
  expect(url.searchParams.get('folder')).toBe(banks);
  expect(url.searchParams.get('in')).toBe(books.uah);
  expect(url.searchParams.get('step')).toBe('month');
  await expect(page.locator('main .chart-value .amount').first()).toHaveText(last);
});

test('the same as the figure beside it: the last point of the chart equals «Чиста вартість»', async ({
  page,
}) => {
  const books = await moneyBooks(page);
  await dashboard(page, [
    {
      title: 'Фігура',
      width: 4,
      height: 2,
      content: { type: 'NetWorth', accounts: [], folders: [], currencies: [books.uah] },
    },
    netWorthTrend('Графік', { currency: books.uah }),
  ]);
  await page.goto('/home');
  const figure = card(page, 'Фігура').locator('.amount').first();
  await expect(figure).toContainText(money('38 800,00'));
  await expect(
    card(page, 'Графік').locator('.dash-chart-value .dash-figure .amount'),
  ).toContainText(money('38 800,00'));
});

test('expenses of a category by months: marked by the keyboard, and the same as a table', async ({
  page,
}) => {
  const books = await moneyBooks(page);
  await dashboard(page, [
    flowsTrend(
      'Продукти по місяцях',
      { category: [books.groceries] },
      { show: 'Expenses', step: 'month' },
    ),
  ]);
  await page.goto('/home');
  const chart = card(page, 'Продукти по місяцях');
  const plot = chart.locator('.chart-plot:not([aria-busy])');
  await expect(plot).toBeVisible();
  await plot.focus();
  await page.keyboard.press('End');
  const readout = chart.locator('.chart-readout');
  await expect(readout).toContainText('Витрати');
  await expect(readout).toContainText(money('1 200,00'));
  await expect(readout).not.toContainText('Доходи');
  await chart.getByRole('button', { name: 'Показати таблицею' }).click();
  await expect(chart.locator('table.chart-table')).toBeVisible();
  await expect(chart.locator('table.chart-table thead')).not.toContainText('Доходи');
  await expect(chart.locator('table.chart-table tbody tr').last()).toContainText(money('1 200,00'));
  await chart.getByRole('button', { name: 'Показати графіком' }).click();
  await expect(plot).toBeVisible();
});

test('the result of a folder of subjects: chosen in the editor, saved, below zero for a month and explained by the table', async ({
  page,
}) => {
  const books = await seedBooks(page, 2);
  await setReportingCurrency(page, books.uah);
  const { lastMonth, thisMonth } = await monthStarts(page);
  const rental = await createFolder(page, 'Оренда', undefined, 'Subjects');
  const flat = await createSubject(page, { name: 'Квартира', folder: rental });
  const garage = await createSubject(page, { name: 'Гараж', folder: rental });
  const mono = { account: books.monoBlack, asset: books.uah };
  const rent = { ...mono, category: books.salary };
  const repair = { ...mono, category: books.groceries };
  await createIncome(page, { ...rent, amount: '15000', subject: flat, datetime: lastMonth });
  await createSpending(page, { ...repair, amount: '22000', subject: flat, datetime: lastMonth });
  await createIncome(page, { ...rent, amount: '16000', subject: flat, datetime: thisMonth });
  await createSpending(page, { ...repair, amount: '1000', subject: garage, datetime: thisMonth });
  await createSpending(page, { ...repair, amount: '700', datetime: thisMonth });
  await dashboard(page, [flowsTrend('Оренда по місяцях', {}, { show: 'Income', step: 'month' })]);

  await page.goto('/home');
  await openEditor(page);
  await page.getByRole('button', { name: 'Дії з карткою «Оренда по місяцях»' }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  const editor = page.getByRole('dialog');
  const show = editor.getByRole('radio', { name: 'Результат', exact: true });
  await show.click();
  await expect(show).toBeChecked();
  expect(await editor.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);

  await editor.locator('.filter-section-head', { hasText: 'Категорії' }).click();
  const category = editor.locator('.check-row', { hasText: 'Зарплата' });
  await category.click();
  const hint = editor.getByText('У фільтрі лише категорії доходів, тому витрати не враховано.');
  await expect(hint).toBeVisible();
  await category.click();
  await expect(hint).toHaveCount(0);

  await editor.locator('.filter-section-head', { hasText: "Об'єкти" }).click();
  await editor.locator('.check-row', { hasText: 'Оренда' }).click();
  await editor.getByRole('button', { name: 'Готово' }).click();
  await save(page);
  await page.reload();

  const chart = card(page, 'Оренда по місяцях');
  const plot = chart.locator('.chart-plot:not([aria-busy])');
  await expect(plot).toBeVisible();
  await expect(plot.locator('.chart-bar.is-result')).toHaveCount(2);
  await noScroll(chart);
  const readout = chart.locator('.chart-readout');
  await plot.focus();
  await page.keyboard.press('End');
  await expect(readout).toContainText(money('+15 000,00'));
  await page.keyboard.press('ArrowLeft');
  await expect(readout).toContainText(money('−7 000,00'));
  await expect(readout.locator('.amt-pos')).toHaveCount(0);

  await chart.getByRole('button', { name: 'Показати таблицею' }).click();
  await expect(chart.locator('table.chart-table thead th')).toHaveText([
    'Місяць',
    'Доходи',
    'Витрати',
    'Результат',
  ]);
  const total = chart.locator('table.chart-table tfoot td');
  await expect(total.nth(0)).toContainText(money('31 000,00'));
  await expect(total.nth(1)).toContainText(money('23 000,00'));
  await expect(total.nth(2)).toContainText(money('+8 000,00'));
});

test('one ranking in one currency: changing the currency of a card from «Кожна окремо» in the editor', async ({
  page,
}) => {
  const books = await seedBooks(page, 2);
  const price = await page.request.post('/api/prices', {
    data: { at: new Date().toISOString(), base: books.usd, quote: books.uah, value: '40' },
  });
  expect(price.status()).toBe(201);
  await setReportingCurrency(page, books.uah);
  const trips = await createAccount(page, { name: 'Подорожі', type: 'Expense' });
  await createSpending(page, {
    account: books.monoBlack,
    category: trips,
    asset: books.uah,
    amount: '5000',
  });
  await createSpending(page, {
    account: books.bankUsd,
    category: trips,
    asset: books.usd,
    amount: '100',
  });
  await createSpending(page, {
    account: books.monoBlack,
    category: books.groceries,
    asset: books.uah,
    amount: '3000',
  });
  await dashboard(page, [
    {
      title: 'Топ',
      width: 4,
      height: 4,
      content: {
        type: 'TopCategories',
        filter: { period: 'this-month', ...emptyFilter },
        side: 'Expenses',
        groupBy: 'Categories',
        limit: 5,
      },
    },
  ]);
  await page.goto('/home');
  await expect(card(page, 'Топ').locator('.dash-asset')).toHaveCount(2);
  await openEditor(page);
  await page.getByRole('button', { name: 'Дії з карткою «Топ»' }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  const editor = page.getByRole('dialog');
  await choose(editor.locator('#card-currency'), 'UAH');
  await editor.getByRole('button', { name: 'Готово' }).click();
  await save(page);
  await expect(card(page, 'Топ').locator('.dash-asset')).toHaveCount(1);
  await expect(card(page, 'Топ').locator('.dash-asset')).toContainText(money('12 000,00'));
  await expect(card(page, 'Топ')).toContainText(/Подорожі\s*9\s?000,00\s?₴\s*75\s?%/);
  await expect(card(page, 'Топ')).toContainText(/Продукти\s*3\s?000,00\s?₴\s*25\s?%/);
});

const noScroll = async (chart: Locator) => {
  const sizes = await chart.evaluate((el) => {
    const body = el.querySelector('.dash-card-body') ?? el;
    return {
      x: body.scrollWidth - body.clientWidth,
      y: body.scrollHeight - body.clientHeight,
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(sizes.x).toBeLessThanOrEqual(0);
  expect(sizes.y).toBeLessThanOrEqual(0);
  expect(sizes.page).toBeLessThanOrEqual(0);
};

test('making a chart taller: the plot grows with the card, with no gap under it and no scrolling', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'phone', 'the size is set on a screen with a grid');
  await moneyBooks(page);
  await dashboard(page, [flowsTrend('Графік', {}, {}, 6)]);
  await page.goto('/home');
  const plot = card(page, 'Графік').locator('.chart-plot:not([aria-busy])');
  await expect(plot).toBeVisible();
  await expect.poll(async () => (await plot.boundingBox())?.height ?? 0).toBeGreaterThan(100);
  const before = (await plot.boundingBox())!.height;
  await openEditor(page);
  await page.getByRole('button', { name: 'Дії з карткою «Графік»' }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  const editor = page.getByRole('dialog');
  await choose(editor.locator('#card-height'), '6');
  await editor.getByRole('button', { name: 'Готово' }).click();
  await save(page);
  await expect
    .poll(
      async () =>
        (await card(page, 'Графік').locator('.chart-plot:not([aria-busy])').boundingBox())!.height,
    )
    .toBeGreaterThan(before + 40);
  const gap = await card(page, 'Графік').evaluate((el) => {
    const body = el.querySelector('.dash-card-body')!.getBoundingClientRect();
    const plotBox = el.querySelector('.chart-plot')!.getBoundingClientRect();
    const foot = el.querySelector('.dash-note, .chart-left');
    return foot ? 0 : body.bottom - plotBox.bottom;
  });
  expect(gap).toBeLessThanOrEqual(24);
  await noScroll(card(page, 'Графік'));
});

test('a narrow card: no sideways scrolling, some labels left out, every month can be marked, the readout drops the result', async ({
  page,
}) => {
  await moneyBooks(page);
  await dashboard(page, [flowsTrend('Вузька', {}, { step: 'month' }, 3)]);
  await page.goto('/home');
  const chart = card(page, 'Вузька');
  const plot = chart.locator('.chart-plot:not([aria-busy])');
  await expect(plot).toBeVisible();
  expect((await plot.boundingBox())!.height).toBeGreaterThanOrEqual(139);
  await noScroll(chart);
  const labels = await plot.locator('text.chart-tick[text-anchor="middle"]').allTextContents();
  const shown = labels.filter((t) => t.trim() !== '');
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.length).toBeLessThan(12);
  await plot.focus();
  const when = chart.locator('.chart-readout .chart-when');
  await expect(when).toBeVisible();
  const last = (await when.innerText()).trim();
  await page.keyboard.press('Home');
  await expect(when).not.toHaveText(last);
  const months = new Set<string>();
  for (let i = 0; i < 12; i++) {
    const now = (await when.innerText()).trim();
    months.add(now);
    await page.keyboard.press('ArrowRight');
    if (i < 11) await expect(when).not.toHaveText(now);
  }
  expect(months.size).toBe(12);
  await expect(chart.locator('.chart-readout .chart-result')).toBeHidden();
  await noScroll(chart);
});

for (const width of [3, 4, 6]) {
  for (const kind of ['bars', 'line'] as const) {
    test(`marking the last, unfinished point does not move the plot: ${kind} at width ${width}`, async ({
      page,
    }) => {
      await moneyBooks(page);
      await dashboard(page, [
        kind === 'bars'
          ? flowsTrend('Графік', {}, { step: 'month' }, width)
          : netWorthTrend('Графік', { step: 'month' }, width),
      ]);
      await page.goto('/home');
      const chart = card(page, 'Графік');
      const plot = chart.locator('.chart-plot:not([aria-busy])');
      await expect(plot).toBeVisible();
      await expect.poll(async () => (await plot.boundingBox())?.height ?? 0).toBeGreaterThan(100);
      // The amounts' font changes the height of the rows above the plot once it is loaded.
      await page.evaluate(async () => void (await document.fonts.ready));
      const before = await plot.boundingBox();
      await plot.focus();
      await expect(chart.locator('.chart-readout .chart-when')).toBeVisible();
      await expect(chart.locator('.chart-readout .pill').first()).toBeVisible();
      expect(await plot.boundingBox()).toEqual(before);
    });
  }
}
