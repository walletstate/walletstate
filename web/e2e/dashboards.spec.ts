import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createAsset,
  createFolder,
  createIncome,
  createSpending,
  hasNewerCard,
  monthStarts,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
  storeNewerCard,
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

test('naming a dashboard from the keyboard', async ({ page }) => {
  await page.goto('/home');
  await page.getByRole('button', { name: 'Створити дашборд' }).click();
  await expect(page.getByLabel('Назва')).toBeFocused();
  await page.keyboard.type('Огляд');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/home\/\d+$/);
  await expect(page.locator('.dash-edit input')).toHaveValue('Огляд');
});

test('the accounts tree of the card editor follows its search field', async ({ page }) => {
  for (let i = 1; i <= 9; i++) await createAccount(page, { name: `Рахунок ${i}` });
  await dashboard(page, 'Огляд');
  await page.goto('/home');
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await expect(editor.locator('.check-tree')).toBeVisible();
  // Measured at one moment: the dialog scales while it opens.
  const { gap, narrower, iconOff } = await editor.evaluate((root) => {
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const [search, icon, tree] = [
      box('.search-box input'),
      box('.search-box svg'),
      box('.check-tree'),
    ];
    return {
      gap: tree.top - search.bottom,
      narrower: tree.width - search.width,
      iconOff: icon.top + icon.height / 2 - (search.top + search.height / 2),
    };
  });
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(24);
  expect(Math.abs(narrower)).toBeLessThan(1);
  expect(Math.abs(iconOff)).toBeLessThan(1);
});

test('«Баланси» names folders of the same name by their paths', async ({ page }) => {
  const cards: string[] = [];
  for (const bank of ['Monobank', 'Приват'])
    cards.push(await createFolder(page, 'Картки', await createFolder(page, bank)));
  await dashboard(page, 'Огляд', [balances({ folders: cards }, 'Баланси')]);
  await page.goto('/home');
  await expect(page.locator('.dash-line-name')).toHaveText([
    'Monobank › Картки',
    'Приват › Картки',
  ]);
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

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

const savedFilter = (more: object = {}) => ({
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

/**
 * Spendings on «Продукти» (this month 1 000 and 300, last month 800) and on «Кафе» (500, in the folder «Їжа»), and a
 * salary of 40 000 in both months, all on the first day of the month.
 */
async function spendingBooks(page: Page) {
  const books = await seedBooks(page);
  const food = await createFolder(page, 'Їжа', undefined, 'Expense');
  const cafe = await createAccount(page, { name: 'Кафе', type: 'Expense', folder: food });
  const { thisMonth, lastMonth } = await monthStarts(page);
  const spend = (
    account: string,
    category: string,
    amount: string,
    description: string,
    at: string,
  ) =>
    createSpending(page, {
      account,
      category,
      asset: books.uah,
      amount,
      description,
      datetime: at,
    });
  await spend(books.monoBlack, books.groceries, '1000', 'Сільпо', thisMonth);
  await spend(books.bankUah, books.groceries, '300', 'Ринок', thisMonth);
  await spend(books.monoBlack, cafe, '500', 'Кава', thisMonth);
  await spend(books.monoBlack, books.groceries, '800', 'Минулого місяця', lastMonth);
  for (const at of [thisMonth, lastMonth])
    await createIncome(page, {
      account: books.bankUah,
      category: books.salary,
      asset: books.uah,
      amount: '40000',
      datetime: at,
    });
  return { ...books, food, cafe };
}

test('Adding a card with a filter: «Топ категорій» of last month from one account, saved and shown after a reload', async ({
  page,
}) => {
  await spendingBooks(page);
  await dashboard(page, 'Огляд');
  await page.goto('/home');
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('radio', { name: /Топ категорій/ }).click();
  await editor.getByRole('button', { name: 'Минулий місяць', exact: true }).click();
  const accounts = editor.locator('.filter-section-head').filter({ hasText: 'Рахунки' });
  await accounts.click();
  await editor.locator('.check-row', { hasText: 'Mono Black' }).click();
  const preview = editor.locator('.dash-preview');
  await expect(preview.locator('.dash-filter')).toContainText('Рахунок: Mono Black');
  await expect(preview.locator('.dash-top')).toContainText('Продукти');
  await expect(preview.locator('.dash-top')).toContainText(money('800,00 ₴'));
  await expect(preview.locator('.dash-top')).not.toContainText('Кафе');
  await expect(preview.locator('.dash-links')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await save(page);

  await page.reload();
  const added = page.locator('ws-dash-card').first();
  await expect(added.locator('.dash-period b')).toHaveText('Минулий місяць');
  await expect(added.locator('.dash-filter')).toContainText('Рахунок: Mono Black');
  await expect(added.locator('.dash-top')).toContainText(money('800,00 ₴'));
  await expect(added.locator('.dash-top')).not.toContainText('Кафе');
});

test('From the card to the analytics: the same sums, and a category row leads to its entries', async ({
  page,
}) => {
  await spendingBooks(page);
  await dashboard(page, 'Огляд', [
    {
      title: 'Топ місяця',
      width: 6,
      height: 4,
      content: {
        type: 'TopCategories',
        filter: savedFilter(),
        side: 'Expenses',
        groupBy: 'Categories',
        limit: 5,
      },
    },
  ]);
  await page.goto('/home');
  const top = card(page, 'Топ місяця');
  await expect(top.locator('.dash-top li').first()).toContainText(money('1 300,00 ₴'));
  await expect(top.locator('.dash-top li').nth(1)).toContainText('Кафе');

  await top.getByRole('link', { name: 'Аналітика' }).click();
  await expect(page).toHaveURL(/\/analytics\?.*period=this-month.*compare=none.*in=own/);
  const analytics = page
    .locator('main .totals-card')
    .filter({ has: page.getByRole('heading', { name: 'Витрати' }) });
  await expect(
    analytics.locator('tbody tr', { hasText: 'Продукти' }).locator('td').first(),
  ).toContainText(money('1 300,00 ₴'));
  await expect(
    analytics.locator('tbody tr', { hasText: 'Кафе' }).locator('td').first(),
  ).toContainText(money('500,00 ₴'));

  await page.goto('/home');
  await card(page, 'Топ місяця').locator('a.dash-top-name', { hasText: 'Продукти' }).click();
  await expect(page).toHaveURL(/\/entries\?/);
  await expect(page.locator('main .row-title').filter({ hasText: 'Сільпо' })).toHaveCount(1);
  await expect(page.locator('main .row-title').filter({ hasText: 'Ринок' })).toHaveCount(1);
  await expect(page.locator('main .row-title')).toHaveCount(2);
});

test('Month against the previous one: three columns on a wide card, three rows on a narrow one', async ({
  page,
}, info) => {
  await spendingBooks(page);
  await dashboard(page, 'Огляд', [
    {
      title: 'Місяць',
      width: 12,
      height: 3,
      content: { type: 'IncomeExpenses', filter: savedFilter(), compare: 'Previous' },
    },
  ]);
  await page.goto('/home');
  const flow = card(page, 'Місяць');
  const income = flow.locator('.dash-flow > div').nth(0);
  const expenses = flow.locator('.dash-flow > div').nth(1);
  const result = flow.locator('.dash-flow > div').nth(2);
  await expect(income).toContainText(money('40 000,00 ₴'));
  await expect(income).toContainText('· 0 %');
  await expect(expenses).toContainText(money('1 800,00 ₴'));
  await expect(expenses).toContainText(money('800,00 ₴'));
  await expect(expenses).toContainText('+125 %');
  await expect(result).toContainText(money('+38 200,00 ₴'));
  await expect(result).toContainText(money('+39 200,00 ₴'));

  const [a, b, c] = await Promise.all([income, expenses, result].map((l) => l.boundingBox()));
  if (info.project.name === 'phone') {
    expect(b!.y).toBeGreaterThan(a!.y + 10);
    expect(c!.y).toBeGreaterThan(b!.y + 10);
  } else {
    expect(Math.round(a!.y)).toBe(Math.round(b!.y));
    expect(Math.round(b!.y)).toBe(Math.round(c!.y));
    expect(b!.x).toBeGreaterThan(a!.x + 50);
  }
});

test('Card of a newer version: the others work, and rearranging keeps it whole', async ({
  page,
}, info) => {
  const books = await pricedBooks(page);
  const { id } = await dashboard(page, 'Огляд', [
    netWorth({ currencies: [books.uah] }, 'Чиста вартість'),
    balances({}, null, 6),
  ]);
  storeNewerCard(id, 1);
  await page.goto('/home');
  await expect(card(page, 'Чиста вартість')).toContainText('₴');
  await expect(card(page, 'Картка нового типу')).toContainText(
    'Ця версія застосунку не може показати цю картку.',
  );

  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('textbox', { name: 'Назва дашборда' }).fill('Головний');
  await page.getByRole('button', { name: 'Дії з карткою «Картка нового типу»' }).click();
  await expect(page.getByRole('menuitem', { name: 'Налаштувати' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Перемістити раніше' }).click();
  await expect(titles(page)).toHaveText(['Картка нового типу', 'Чиста вартість']);
  const newer = card(page, 'Картка нового типу');
  await expect(newer).toHaveClass(/dash-w-6/);
  if (info.project.name === 'wide') {
    const corner = (await newer.locator('.dash-resize').boundingBox())!;
    const from = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 2000, from.y, { steps: 8 });
    await page.mouse.up();
    await expect(newer).toHaveClass(/dash-w-12/);
  }
  await save(page);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Головний' })).toBeVisible();
  await expect(titles(page)).toHaveText(['Картка нового типу', 'Чиста вартість']);
  if (info.project.name === 'wide')
    await expect(card(page, 'Картка нового типу')).toHaveClass(/dash-w-12/);
  expect(hasNewerCard(id, 0)).toBe(true);
});
