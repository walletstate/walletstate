import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createAsset,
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

const row = (of: Locator, name: string) => of.locator('.flow-row').filter({ hasText: name });

async function post(page: Page, url: string, data: object): Promise<void> {
  const response = await page.request.post(url, { data });
  expect(response.status(), url).toBe(201);
}

const entry = (
  page: Page,
  datetime: string,
  description: string,
  postings: readonly (readonly [string, string, string])[],
) =>
  post(page, '/api/entries', {
    datetime,
    description,
    kind: 'Transfer',
    tags: [],
    postings: postings.map(([account, asset, amount]) => ({
      account,
      asset,
      amount,
      subject: null,
      tags: [],
    })),
  });

/**
 * Income of 50 000, groceries of 12 000 and 500 in a cafe (the folder «Їжа»), a bond of the folder «Облігації» bought for
 * 6 000 and 4 000 moved to the deposit «Скарбничка», all at `datetime` in the reporting currency.
 */
async function month(page: Page, datetime: string, openedOn: string) {
  const books = await seedBooks(page, 2);
  await setReportingCurrency(page, books.uah);
  const food = await createFolder(page, 'Їжа', undefined, 'Expense');
  const groceries = await createAccount(page, {
    name: 'Супермаркет',
    type: 'Expense',
    folder: food,
  });
  const cafe = await createAccount(page, { name: 'Кафе', type: 'Expense', folder: food });
  const bonds = await createFolder(page, 'Облігації', undefined, 'Assets');
  const bond = await createAsset(page, { type: 'Bond', ticker: 'BNDA', name: 'Облігація А' });
  const moved = await page.request.put(`/api/wallet-assets/${bond}`, { data: { folder: bonds } });
  expect(moved.status()).toBe(200);
  const broker = await createAccount(page, { name: 'Брокер', supportedAssets: [bond] });
  const savings = await createAccount(page, { name: 'Скарбничка', supportedAssets: [books.uah] });
  const subject = await createSubject(page, {
    name: 'Депозит Скарбничка',
    link: { type: 'Account', account: savings },
  });
  const terms = await page.request.put(`/api/subjects/${subject}/deposit`, {
    data: {
      asset: books.uah,
      openedOn,
      term: { count: 12, unit: 'Month' },
      autoRenew: true,
      rates: [{ from: openedOn, rate: '14' }],
      dayCount: 'Actual365',
      interestPeriod: 'Monthly',
      interestTo: 'Capitalize',
      payoutAccount: null,
      incomeAccount: books.salary,
      taxes: [],
    },
  });
  expect(terms.status()).toBe(200);

  const money = { account: books.monoBlack, asset: books.uah, datetime };
  await createIncome(page, { ...money, category: books.salary, amount: '50000' });
  await createSpending(page, {
    ...money,
    category: groceries,
    amount: '12000',
    description: 'Кошик',
  });
  await createSpending(page, { ...money, category: cafe, amount: '500', description: 'Обід' });
  await post(page, '/api/entries/simple', {
    datetime,
    description: 'Купівля облігації',
    tags: [],
    form: {
      kind: 'Exchange',
      from: { account: books.monoBlack, asset: books.uah, amount: '6000' },
      to: { account: broker, asset: bond, amount: '6' },
      fee: null,
      subject: null,
    },
  });
  await entry(page, datetime, 'На депозит', [
    [books.monoBlack, books.uah, '-4000'],
    [savings, books.uah, '4000'],
  ]);
  return { ...books, groceries, cafe, bond, savings };
}

const flow = (title: string, more: object = {}) => ({
  title,
  width: 8,
  height: 6,
  content: {
    type: 'MoneyFlow',
    filter: {
      period: 'this-month',
      account: [],
      kind: [],
      category: [],
      asset: [],
      subject: [],
      folder: [],
      tag: [],
    },
    groupBy: 'Folders',
    limit: 5,
    ...more,
  },
});

const now = async (page: Page) => {
  const today = new Date().toISOString();
  return month(page, today, today.slice(0, 10));
};

const fits = async (of: Locator) => {
  const over = await of.evaluate((el) => {
    const body = el.querySelector('.dash-card-body') ?? el;
    const page = document.documentElement;
    return [body.scrollWidth - body.clientWidth, page.scrollWidth - page.clientWidth];
  });
  expect(Math.max(...over)).toBeLessThanOrEqual(0);
};

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
});

test('Adding a flow: added without folders, saved and shown again after a reload', async ({
  page,
}) => {
  await now(page);
  await post(page, '/api/dashboards', { name: 'Огляд', cards: [] });
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('radio', { name: /^Рух коштів/ }).click();
  await editor.getByLabel('Групувати', { exact: true }).selectOption({ label: 'Без папок' });
  await expect(editor.locator('.dash-preview .flow-row')).not.toHaveCount(0);
  await expect(editor.locator('.dash-preview a')).toHaveCount(0);
  await fits(editor);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const shown = card(page, 'Рух коштів');
  await expect(row(shown, 'Супермаркет')).toContainText(/12\s?000,00\s?₴\s*24\s?%/);
  await expect(row(shown, 'Кафе')).toContainText(/500,00\s?₴/);
  await expect(row(shown, 'Облігація А')).toContainText(/6\s?000,00\s?₴\s*12\s?%/);
  await expect(row(shown, 'Скарбничка')).toContainText(/4\s?000,00\s?₴\s*8\s?%/);
  await expect(row(shown, 'Залишилось')).toContainText(/27\s?500,00\s?₴\s*55\s?%/);
  await fits(shown);
});

test('Flow on a phone: the drawing takes the width, the lists stand under it, nothing scrolls sideways', async ({
  page,
}, { project }) => {
  test.skip(project.name !== 'phone', 'the wide layout has the rows beside the drawing');
  await now(page);
  await post(page, '/api/dashboards', { name: 'Огляд', cards: [flow('Рух')] });
  await page.goto('/home');
  const shown = card(page, 'Рух');
  const drawing = shown.locator('.flow-drawing.is-above');
  await expect(drawing).toBeVisible();
  await expect(shown.locator('.flow-drawing.is-beside')).toBeHidden();
  const drawn = (await drawing.boundingBox())!;
  const body = (await shown.locator('.flow').boundingBox())!;
  expect(Math.abs(drawn.width - body.width)).toBeLessThanOrEqual(1);
  for (const side of ['is-in', 'is-out']) {
    const list = shown.locator(`.flow-side.${side}`);
    await expect(list).toBeVisible();
    expect((await list.boundingBox())!.y).toBeGreaterThanOrEqual(drawn.y + drawn.height);
    await expect(list.locator('.amount').first()).toBeVisible();
    await expect(list.locator('.dash-share').first()).toBeVisible();
  }
  await fits(shown);
});

test('Marking a row: the keyboard focus marks its node, band and row and no row of «Звідки»', async ({
  page,
}) => {
  await now(page);
  await post(page, '/api/dashboards', { name: 'Огляд', cards: [flow('Рух')] });
  await page.goto('/home');
  const shown = card(page, 'Рух');
  await shown.getByRole('link', { name: 'Їжа' }).focus();
  await expect(shown.locator('.flow-row.is-marked')).toHaveCount(1);
  await expect(shown.locator('.flow-row.is-marked')).toContainText('Їжа');
  await expect(shown.locator('.flow-side.is-in .flow-row.is-marked')).toHaveCount(0);
  await expect(shown.locator('.flow-node.is-out.is-marked:visible')).toHaveCount(1);
  await expect(shown.locator('.flow-node.is-in.is-marked')).toHaveCount(0);
  await expect(shown.locator('.flow-band.is-marked:visible')).toHaveCount(1);
});

test('From a row to the entries: a folder, a folder of assets and a deposit of last month', async ({
  page,
}) => {
  const { lastMonth, lastFrom } = await monthStarts(page);
  const books = await month(page, lastMonth, lastFrom);
  await post(page, '/api/dashboards', {
    name: 'Огляд',
    cards: [
      flow('Рух', {
        filter: { ...flow('').content.filter, period: 'last-month', account: [books.monoBlack] },
      }),
    ],
  });
  await page.goto('/home');
  const shown = card(page, 'Рух');
  const titles = page.locator('main .row-title');

  await shown.getByRole('link', { name: 'Їжа' }).click();
  await expect(titles).toHaveCount(2);
  await expect(titles.filter({ hasText: 'Кошик' })).toHaveCount(1);
  await expect(titles.filter({ hasText: 'Обід' })).toHaveCount(1);
  await page.goBack();
  await shown.getByRole('link', { name: 'Облігації' }).click();
  await expect(titles).toHaveCount(1);
  await expect(titles).toContainText('Купівля облігації');
  await page.goBack();
  await shown.getByRole('link', { name: 'Скарбничка' }).click();
  await expect(titles).toHaveCount(1);
  await expect(titles).toContainText('На депозит');
});
