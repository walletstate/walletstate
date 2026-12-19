import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAsset,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
  type Books,
} from './helpers';

const tab = (page: Page, name: string): Locator => page.locator('.tabs .tab', { hasText: name });
const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const titles = (page: Page) => page.locator('ws-dash-card h3');

async function api(page: Page, method: 'post' | 'put', url: string, data: object) {
  const response = await page.request[method](url, { data });
  expect(response.ok(), `${method} ${url}`).toBe(true);
  return (await response.json()) as { id: string; version: number };
}

const netWorth = (more: object = {}, title: string | null = null, width = 4) => ({
  title,
  width,
  height: 2,
  content: { type: 'NetWorth', accounts: [], folders: [], currencies: [], ...more },
});

const balances = (more: object = {}, title: string | null = null, width = 4) => ({
  title,
  width,
  height: 3,
  content: { type: 'Balances', accounts: [], folders: [], ...more },
});

/** Saves the edited dashboard and waits until the edit mode closes. */
async function save(page: Page) {
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);
}

const dashboard = (page: Page, name: string, cards: object[] = []) =>
  api(page, 'post', '/api/dashboards', { name, cards });

/** Books with a price of USD (41,5) and EUR (45) in UAH, the reporting currency UAH and some money on the accounts. */
async function pricedBooks(page: Page): Promise<Books & { eur: string; banks: string }> {
  const books = await seedBooks(page, 2);
  const eur = await createAsset(page, {
    type: 'Fiat',
    ticker: 'EUR',
    name: 'Євро',
    symbol: '€',
    scale: 2,
  });
  for (const [base, value] of [
    [books.usd, '41.5'],
    [eur, '45'],
  ] as const) {
    const price = await page.request.post('/api/prices', {
      data: { at: new Date().toISOString(), base, quote: books.uah, value },
    });
    expect(price.status()).toBe(201);
  }
  await setReportingCurrency(page, books.uah);
  const folders = (await (await page.request.get('/api/folders?kind=Accounts')).json()) as {
    id: string;
    name: string;
  }[];
  const banks = folders.find((f) => f.name === 'Банки')!.id;
  for (const [account, asset, amount] of [
    [books.monoBlack, books.uah, '4000'],
    [books.bankUsd, books.usd, '100'],
  ] as const) {
    const income = await page.request.post('/api/entries/simple', {
      data: {
        datetime: new Date().toISOString(),
        description: null,
        tags: [],
        form: {
          kind: 'Income',
          account,
          category: books.salary,
          asset,
          amount,
          subject: null,
        },
      },
    });
    expect(income.status()).toBe(201);
  }
  return { ...books, eur, banks };
}

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
});

test('first visit: creates «Огляд», adds a card, saves, and shows it after a reload', async ({
  page,
}) => {
  const books = await pricedBooks(page);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Ще немає дашбордів' })).toBeVisible();
  await page.getByRole('button', { name: 'Створити дашборд' }).click();
  await page.getByLabel('Назва').fill('Огляд');
  await page.getByRole('dialog').getByRole('button', { name: 'Створити' }).click();
  await expect(page).toHaveURL(/\/home\/\d+$/);
  await expect(page.getByRole('button', { name: 'Зберегти' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Додати картку' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor.locator('.check-row', { hasText: 'Банки' }).click();
  await editor.locator('#card-title').fill('Банки в гривні');
  await editor.getByRole('button', { name: 'Додати валюту' }).click();
  await page.getByRole('menuitem', { name: /UAH/ }).click();
  await expect(editor.locator('.dash-preview')).toContainText(/8\s?150,00\s?₴/);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await expect(titles(page)).toHaveText(['Банки в гривні']);
  await save(page);

  await page.reload();
  await expect(titles(page)).toHaveText(['Банки в гривні']);
  await expect(card(page, 'Банки в гривні')).toContainText(/8\s?150,00\s?₴/);
  expect(books.banks).toBeTruthy();
});

test('switching tabs keeps the dashboard after a reload; a deleted dashboard falls back to the main one', async ({
  page,
}) => {
  await dashboard(page, 'Огляд', [netWorth({}, 'Перша')]);
  const second = await dashboard(page, 'Інвестиції', [netWorth({}, 'Друга')]);
  await page.goto('/home');
  await expect(tab(page, 'Огляд')).toHaveClass(/active/);
  await expect(titles(page)).toHaveText(['Перша']);
  await tab(page, 'Інвестиції').click();
  await expect(page).toHaveURL(new RegExp(`/home/${second.id}$`));
  await page.reload();
  await expect(tab(page, 'Інвестиції')).toHaveClass(/active/);
  await expect(titles(page)).toHaveText(['Друга']);

  const gone = await page.request.delete(`/api/dashboards/${second.id}`);
  expect(gone.ok()).toBe(true);
  await page.goto(`/home/${second.id}`);
  await expect(page).toHaveURL(/\/home$/);
  await expect(titles(page)).toHaveText(['Перша']);
});

test('rearranging by keyboard: «Баланси» moves before «Чиста вартість», also after a reload', async ({
  page,
}) => {
  await dashboard(page, 'Огляд', [netWorth({}, 'Чиста вартість'), balances({}, 'Баланси')]);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  const menu = page.getByRole('button', { name: 'Дії з карткою «Баланси»' });
  await menu.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Перемістити раніше' }).focus();
  await page.keyboard.press('Enter');
  await expect(titles(page)).toHaveText(['Баланси', 'Чиста вартість']);
  await save(page);
  await page.reload();
  await expect(titles(page)).toHaveText(['Баланси', 'Чиста вартість']);
});

test('rearranging by dragging the grip', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'no dragging on a phone');
  await dashboard(page, 'Огляд', [netWorth({}, 'Перша'), netWorth({}, 'Друга')]);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  const grip = card(page, 'Друга').locator('.dash-grip');
  await expect(grip).toBeVisible();
  const from = (await grip.boundingBox())!;
  const to = (await card(page, 'Перша').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 10, from.y + from.height / 2 + 4, { steps: 4 });
  await page.mouse.move(to.x + 40, to.y + 40, { steps: 15 });
  await page.mouse.up();
  await expect(titles(page)).toHaveText(['Друга', 'Перша']);
  await save(page);
  await page.reload();
  await expect(titles(page)).toHaveText(['Друга', 'Перша']);
});

test('leaving with unsaved changes asks first, and staying keeps them', async ({ page }) => {
  await dashboard(page, 'Огляд', [netWorth({}, 'Перша'), netWorth({}, 'Друга')]);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Дії з карткою «Друга»' }).click();
  await page.getByRole('menuitem', { name: 'Прибрати' }).click();
  await expect(titles(page)).toHaveText(['Перша']);

  // «Операції» is a link on every layout: the sidebar, the tablet rail and the phone's bottom bar.
  await page.locator('a.navlink[href="/entries"]').filter({ visible: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Вийти без збереження?');
  await page.getByRole('button', { name: 'Залишитись' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('button', { name: 'Зберегти' })).toBeVisible();
  await expect(titles(page)).toHaveText(['Перша']);
});

test('resizing a card by its corner is saved and shown after a reload', async ({ page }, info) => {
  test.skip(info.project.name !== 'wide', 'the corner is for the wide layout');
  await dashboard(page, 'Огляд', [netWorth({}, 'Перша', 4), netWorth({}, 'Друга', 4)]);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  const first = card(page, 'Перша');
  const before = (await first.boundingBox())!;
  const corner = (await first.locator('.dash-resize').boundingBox())!;
  const from = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + before.width / 2, from.y + 20, { steps: 8 });
  await page.mouse.move(from.x + before.width, from.y + 100, { steps: 8 });
  await page.mouse.up();
  const after = (await first.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width * 1.3);
  expect(after.height).toBeGreaterThan(before.height);
  await save(page);
  await page.reload();
  const reloaded = (await card(page, 'Перша').boundingBox())!;
  expect(Math.abs(reloaded.width - after.width)).toBeLessThan(2);
  const stored = (await (await page.request.get('/api/dashboards')).json()) as {
    cards: { width: number; height: number }[];
  }[];
  expect(stored[0]!.cards[0]!.width).toBeGreaterThan(4);
  expect(stored[0]!.cards[0]!.height).toBeGreaterThan(2);
});

test('net worth in three currencies shows the figures the valuation gives', async ({ page }) => {
  const books = await pricedBooks(page);
  await dashboard(page, 'Огляд', [
    netWorth({ currencies: [books.uah, books.usd, books.eur] }, 'Чиста вартість', 6),
  ]);
  const valuation = async (asset: string) =>
    ((await (await page.request.get(`/api/valuation?in=${asset}`)).json()) as { total: string })
      .total;
  const totals = [
    await valuation(books.uah),
    await valuation(books.usd),
    await valuation(books.eur),
  ];
  await page.goto('/home');
  const amounts = card(page, 'Чиста вартість').locator(
    '.dash-figure .amount, .dash-figures .amount',
  );
  await expect(amounts).toHaveCount(3);
  await expect(amounts.nth(0)).toContainText(/8\s?150,00\s?₴/);
  await expect(card(page, 'Чиста вартість').locator('.dash-note')).toContainText('(у сумі в €)');
  const digits = (text: string | null) => (text ?? '').replace(/[^\d,]/g, '').replace(',', '.');
  for (const [i, total] of totals.entries())
    expect(Number(digits(await amounts.nth(i).textContent()))).toBeCloseTo(Number(total), 1);
});

test('a balances card shows a folder and an account with the value of the folder', async ({
  page,
}) => {
  const books = await pricedBooks(page);
  const cash = await page.request.post('/api/accounts', {
    data: { name: 'Готівка', type: 'Asset', folder: null, supportedAssets: [books.uah], tags: [] },
  });
  const cashId = ((await cash.json()) as { id: string }).id;
  const income = await page.request.post('/api/entries/simple', {
    data: {
      datetime: new Date().toISOString(),
      description: null,
      tags: [],
      form: {
        kind: 'Income',
        account: cashId,
        category: books.salary,
        asset: books.uah,
        amount: '500',
        subject: null,
      },
    },
  });
  expect(income.status()).toBe(201);
  await dashboard(page, 'Огляд', [
    balances({ folders: [books.banks], accounts: [cashId], currency: books.uah }, 'Баланси', 8),
  ]);
  await page.goto('/home');
  const lines = card(page, 'Баланси').locator('.dash-line');
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toContainText('Банки');
  await expect(lines.nth(0)).toContainText(/4\s?000,00\s?₴/);
  await expect(lines.nth(0)).toContainText(/100,00\s?\$/);
  await expect(lines.nth(0)).toContainText(/≈\s?8\s?150,00\s?₴/);
  await expect(lines.nth(1)).toContainText('Готівка');
  await expect(lines.nth(1)).toContainText(/500,00\s?₴/);
  await expect(lines.nth(1).locator('.dash-line-value')).toHaveCount(0);
});

test('the same dashboard keeps its order on three widths', async ({ page }, info) => {
  await dashboard(page, 'Огляд', [
    netWorth({}, 'К1'),
    netWorth({}, 'К2'),
    netWorth({}, 'К3'),
    netWorth({}, 'К4', 12),
  ]);
  await page.goto('/home');
  await expect(titles(page)).toHaveText(['К1', 'К2', 'К3', 'К4']);
  const boxes = await Promise.all(
    ['К1', 'К2', 'К3', 'К4'].map(async (t) => (await card(page, t).boundingBox())!),
  );
  const rows = (b: typeof boxes) => new Set(b.map((x) => Math.round(x.y))).size;
  if (info.project.name === 'wide') {
    expect(Math.round(boxes[0]!.y)).toBe(Math.round(boxes[1]!.y));
    expect(Math.round(boxes[1]!.y)).toBe(Math.round(boxes[2]!.y));
    expect(boxes[3]!.y).toBeGreaterThan(boxes[0]!.y + 40);
    expect(rows(boxes)).toBe(2);
  } else if (info.project.name === 'tablet') {
    expect(Math.round(boxes[0]!.y)).toBe(Math.round(boxes[1]!.y));
    expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y + 40);
    expect(boxes[3]!.y).toBeGreaterThan(boxes[2]!.y + 40);
    expect(boxes[3]!.width).toBeGreaterThan(boxes[0]!.width * 1.5);
  } else {
    expect(rows(boxes)).toBe(4);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y).toBeGreaterThan(boxes[i - 1]!.y);
  }
});
