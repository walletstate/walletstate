import { type APIRequestContext, type Locator, type Page, expect, test } from '@playwright/test';

import {
  choose,
  createAccount,
  createAsset,
  createIncome,
  createSpending,
  createSubject,
  enableAsset,
  registerWithWallet,
  seedBooks,
} from './helpers';

const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

async function dashboard(page: Page, cards: object[]): Promise<void> {
  const response = await page.request.post('/api/dashboards', { data: { name: 'Огляд', cards } });
  expect(response.ok()).toBe(true);
}

const entriesCard = (title: string, filter: object = {}, limit = 5) => ({
  title,
  width: 4,
  height: 5,
  content: {
    type: 'Entries',
    filter: {
      account: [],
      kind: [],
      category: [],
      asset: [],
      subject: [],
      folder: [],
      tag: [],
      ...filter,
    },
    limit,
  },
});

const iso = (daysAgo: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString();
};

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
});

test('an «Операції» card with a filter is saved and shown again after a reload', async ({
  page,
}) => {
  const books = await seedBooks(page, 2);
  await createSpending(page, {
    account: books.monoBlack,
    category: books.groceries,
    asset: books.uah,
    amount: '120',
    description: 'Сільпо',
  });
  await createSpending(page, {
    account: books.bankUah,
    category: books.groceries,
    asset: books.uah,
    amount: '75',
    description: 'Інший банк',
  });
  await dashboard(page, []);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor.locator('.dash-type', { hasText: 'Операції' }).click();
  await editor.locator('#card-title').fill('Останні');
  await editor.locator('.filter-section-head', { hasText: 'Рахунки' }).click();
  await editor.locator('.check-row', { hasText: 'Mono Black' }).click();
  await expect(editor.locator('.dash-preview')).toContainText('Сільпо');
  await expect(editor.locator('.dash-preview')).not.toContainText('Інший банк');
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const shown = card(page, 'Останні');
  await expect(shown).toContainText('Сільпо');
  await expect(shown).not.toContainText('Інший банк');
  await expect(shown).toContainText('Рахунок: Mono Black');
});

test('from the card to the entries of its filter, and opening an entry', async ({ page }) => {
  const books = await seedBooks(page, 2);
  const ids: string[] = [];
  for (let day = 5; day >= 1; day--)
    ids.push(
      await createSpending(page, {
        account: books.monoBlack,
        category: books.groceries,
        asset: books.uah,
        amount: `${day}0`,
        description: `Покупка ${day}`,
        datetime: iso(day),
      }),
    );
  await createSpending(page, {
    account: books.bankUah,
    category: books.groceries,
    asset: books.uah,
    amount: '5',
    description: 'Чужа',
  });
  await dashboard(page, [entriesCard('Mono', { account: [books.monoBlack] }, 3)]);
  await page.goto('/home');
  const shown = card(page, 'Mono');
  await expect(shown.locator('.dash-line')).toHaveCount(3);
  await expect(shown).not.toContainText('Чужа');
  await expect(shown).toContainText('Покупка 1');

  await shown.getByRole('link', { name: 'показати всі' }).click();
  await expect(page).toHaveURL(new RegExp(`/entries\\?.*account=${books.monoBlack}`));
  await expect(page.locator('main')).toContainText('Покупка 5');
  await expect(page.locator('main')).not.toContainText('Чужа');

  await page.goto('/home');
  await shown.getByRole('link', { name: 'Покупка 1', exact: false }).first().click();
  await expect(page).toHaveURL(new RegExp(`/entries/${ids[4]}$`));
});

test('a spending added with «Нова операція» appears on the card without a reload', async ({
  page,
}) => {
  await seedBooks(page);
  await dashboard(page, [entriesCard('Останні')]);
  await page.goto('/home');
  await expect(card(page, 'Останні')).toContainText('Операцій ще немає');
  await page.locator('.new-entry, .fab').filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog');
  await choose(dialog.getByLabel('З рахунку'), 'Mono Black');
  await choose(dialog.getByLabel('Категорія'), 'Продукти');
  await dialog.getByLabel('Сума', { exact: true }).fill('810,74');
  await dialog.getByLabel('Опис').fill('Сільпо');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, 'Останні')).toContainText('Сільпо');
});

const black = 'abc';

const statementItem = (id: string, amount: number, time: number) => ({
  type: 'StatementItem',
  data: {
    account: black,
    statementItem: {
      id,
      time,
      description: 'Невідомий платіж',
      mcc: 4829,
      amount,
      currencyCode: 980,
    },
  },
});

const field = (name: string, source: string, type: string, transform: object = {}) => ({
  name,
  source,
  type,
  transform: { decimalComma: false, scale: 0, negate: false, ...transform },
});

async function created(response: Awaited<ReturnType<Page['request']['post']>>): Promise<string> {
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** A webhook source whose every item lands on `Unsorted`; returns the hook path. */
async function unsortedHook(page: Page, account: string): Promise<string> {
  const cards = await created(
    await page.request.post('/api/imports/lookups', {
      data: {
        name: 'Mono cards',
        target: 'Account',
        entries: [{ match: { kind: 'Exact', text: black }, target: account }],
        default: null,
      },
    }),
  );
  const mapper = await created(
    await page.request.post('/api/imports/mappers', {
      data: {
        name: 'Monobank — вебхук',
        format: 'Json',
        extract: {
          itemsPath: 'data.statementItem',
          fields: [
            field('card', '$.data.account', 'Text'),
            field('id', 'id', 'Text'),
            field('time', 'time', 'DateTime', { format: 'EpochSeconds' }),
            field('amount', 'amount', 'Number', { scale: 2 }),
            field('mcc', 'mcc', 'Text'),
            field('description', 'description', 'Text'),
          ],
        },
        bindings: {
          account: { lookup: cards, field: 'card' },
          amount: 'amount',
          datetime: 'time',
          description: 'description',
          counterpart: null,
          fees: [],
          tags: [],
        },
      },
    }),
  );
  const response = await page.request.post('/api/imports/sources', {
    data: {
      kind: 'Webhook',
      name: 'Mono',
      mapper,
      dedup: { kind: 'Field', field: 'id' },
      commitMode: 'Auto',
      isActive: true,
    },
  });
  expect(response.status()).toBe(201);
  const source = (await response.json()) as { webhook: { secret: string } };
  return `/api/imports/hooks/${source.webhook.secret}`;
}

async function post(request: APIRequestContext, hook: string, body: object): Promise<void> {
  const response = await request.post(hook, {
    data: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status()).toBe(200);
}

test('the «Нерозібране» card leads to the queue and its number falls after an entry is completed', async ({
  page,
  request,
}) => {
  const books = await seedBooks(page);
  const hook = await unsortedHook(page, books.monoBlack);
  const t = Math.floor(Date.now() / 1000);
  await post(request, hook, statementItem('Dn1', -64000, t));
  await post(request, hook, statementItem('Dn2', -12000, t + 1));
  await dashboard(page, [{ title: 'Черга', width: 3, height: 2, content: { type: 'Unsorted' } }]);
  await page.goto('/home');
  const shown = card(page, 'Черга');
  await expect(shown).toContainText('2 операції');
  await shown.getByRole('link', { name: 'Розібрати' }).click();
  await expect(page).toHaveURL(/\/entries\/unsorted$/);
  await page.locator('.un-day .un-row').first().getByRole('button', { name: 'Завершити' }).click();
  const dialog = page.getByRole('dialog');
  const category = dialog.getByLabel('Категорія');
  const option = category.locator('option', { hasText: 'Продукти' }).first();
  await category.selectOption((await option.getAttribute('value'))!);
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto('/home');
  await expect(card(page, 'Черга')).toContainText('1 операція');
});

const date = (daysAgo: number): string => iso(daysAgo).slice(0, 10);

test('a recorded payment leaves «До запису» of the «Найближчі виплати» card', async ({ page }) => {
  const uah = await (async () => {
    const response = await page.request.get('/api/assets?q=UAH&type=Fiat');
    const items = (
      (await response.json()) as { items: { id: string; ticker: string; scope: string }[] }
    ).items;
    return items.find((a) => a.ticker === 'UAH' && a.scope === 'Global')!.id;
  })();
  await enableAsset(page, uah);
  const code = `UA${Date.now().toString(36)}`.toUpperCase();
  const name = `ОВДП ${code}`;
  const bond = await createAsset(page, { type: 'Bond', ticker: code, name });
  await enableAsset(page, bond);
  const savings = await createAccount(page, { name: 'Mono Savings', supportedAssets: [uah] });
  const income = await createAccount(page, { name: 'Купони', type: 'Income' });
  const terms = await page.request.put(`/api/assets/${bond}/bond`, {
    data: {
      faceValue: '1000',
      faceAsset: uah,
      issuedOn: date(400),
      maturesOn: date(-170),
      coupons: [
        { date: date(1), amount: '82.85' },
        { date: date(-170), amount: '82.85' },
      ],
    },
  });
  expect(terms.status()).toBe(200);
  const broker = await createAccount(page, { name: 'ICU Broker', supportedAssets: [bond] });
  await createIncome(page, {
    account: broker,
    category: income,
    asset: bond,
    amount: '30',
    datetime: iso(60),
  });
  const subject = await createSubject(page, { name, link: { type: 'Asset', asset: bond } });
  const settings = await page.request.put(`/api/subjects/${subject}/holding`, {
    data: {
      payouts: [{ account: broker, payoutAccount: savings }],
      incomeAccount: income,
      taxes: [],
    },
  });
  expect(settings.status()).toBe(200);
  await dashboard(page, [
    {
      title: 'Виплати',
      width: 4,
      height: 5,
      content: { type: 'UpcomingPayments', subjects: [], folders: [], days: 365, limit: 5 },
    },
  ]);

  await page.goto('/home');
  const shown = card(page, 'Виплати');
  await expect(shown).toContainText('До запису');
  await expect(shown).toContainText(name);
  await expect(shown).toContainText('2 485,50');

  await shown.getByRole('link', { name: 'Інструменти' }).click();
  await expect(page).toHaveURL(/\/subjects\/instruments$/);
  const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
  await due.getByRole('button', { name: 'Записати' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Записати' }).click();
  await expect(page.getByText('Купон записано')).toBeVisible();

  await page.goto('/home');
  await expect(card(page, 'Виплати')).toContainText('Попереду');
  await expect(card(page, 'Виплати')).not.toContainText('До запису');
});
