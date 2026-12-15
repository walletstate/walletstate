import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

import { registerWithWallet, seedBooks } from './helpers';

const card = 'abc';

/** What Monobank posts for one statement item. */
const statementItem = (id: string, account: string, description = 'Сільпо') => ({
  type: 'StatementItem',
  data: {
    account,
    statementItem: {
      id,
      time: Math.floor(Date.now() / 1000),
      description,
      mcc: 5411,
      amount: -81074,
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

interface Setup {
  readonly monoBlack: string;
  readonly cards: string;
  readonly mapper: string;
}

/** The lookups «Mono cards» and «MCC» and the Monobank mapper, created through the API. */
async function setUp(page: Page): Promise<Setup> {
  const books = await seedBooks(page);
  const cards = await page.request.post('/api/imports/lookups', {
    data: {
      name: 'Mono cards',
      target: 'Account',
      entries: [{ match: { kind: 'Exact', text: card }, target: books.monoBlack }],
      default: null,
    },
  });
  expect(cards.status()).toBe(201);
  const cardsId = ((await cards.json()) as { id: string }).id;
  const mcc = await page.request.post('/api/imports/lookups', {
    data: {
      name: 'MCC',
      target: 'Account',
      entries: [{ match: { kind: 'Range', from: '5411', to: '5411' }, target: books.groceries }],
      default: null,
    },
  });
  expect(mcc.status()).toBe(201);
  const mccId = ((await mcc.json()) as { id: string }).id;
  const mapper = await page.request.post('/api/imports/mappers', {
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
        account: { lookup: cardsId, field: 'card' },
        amount: 'amount',
        datetime: 'time',
        description: 'description',
        counterpart: { lookup: mccId, fields: ['mcc', 'description'] },
        fees: [],
        tags: [],
      },
    },
  });
  expect(mapper.status()).toBe(201);
  return {
    monoBlack: books.monoBlack,
    cards: cardsId,
    mapper: ((await mapper.json()) as { id: string }).id,
  };
}

async function post(request: APIRequestContext, hook: string, body: object): Promise<void> {
  const response = await request.post(hook, {
    data: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status()).toBe(200);
}

const pill = (page: Page, label: string | RegExp) =>
  page.locator('.pill-group').getByRole('button', { name: label });
const statuses = (page: Page) => page.locator('.it-table tbody .c-st');

test('a member receives bank data through a webhook source, reviews it, and re-maps what was skipped', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  const books = await setUp(page);

  await page.goto('/imports');
  await expect(page.getByRole('heading', { name: 'Джерел ще немає' })).toBeVisible();
  await page.locator('.empty').getByRole('link', { name: 'Нове джерело' }).click();
  await expect(page).toHaveURL(/\/imports\/sources\/new$/);
  await expect(page.getByText('Адреса вебхука з’явиться після збереження.')).toBeVisible();

  await page.getByLabel('Назва', { exact: true }).fill('Mono Black');
  await expect(page.getByLabel('Мапер', { exact: true })).toHaveValue(books.mapper);
  await page.getByRole('radio', { name: 'Поле', exact: true }).click();
  await page.getByLabel('Поле', { exact: true }).selectOption('id');
  await expect(page.getByRole('radio', { name: 'Перегляд' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByRole('button', { name: 'Створити' }).click();
  await expect(page).toHaveURL(/\/imports\/sources\/\d+$/);
  await expect(page.getByText('Джерело збережено')).toBeVisible();
  const sourceUrl = page.url();

  // On a phone the settings are a summary until «Змінити» opens them.
  await expect(page.getByRole('group', { name: 'Стан' })).toBeVisible();
  const change = page.getByRole('button', { name: 'Змінити', exact: true });
  if (await change.isVisible()) await change.click();
  const address = page.getByLabel('Адреса вебхука');
  const hook = await address.inputValue();
  expect(hook).toMatch(/\/api\/imports\/hooks\/[A-Za-z0-9_-]{43}$/);
  await page.getByRole('button', { name: 'Копіювати', exact: true }).click();
  await expect(page.getByText('Адресу скопійовано')).toBeVisible();

  // The bank posts one statement item: one item waits for review.
  await post(request, hook, statementItem('Zx1', card));
  await page.reload();
  await expect(pill(page, /^Очікують · 1$/)).toHaveAttribute('aria-pressed', 'true');
  const rows = page.locator('.it-table tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Сільпо');
  await expect(rows.first()).toContainText('Zx1');
  await expect(rows.first()).toContainText('Mono Black');
  await expect(rows.first()).toContainText(/−810,74\s*₴/);
  await expect(rows.first()).toContainText('Продукти');
  await expect(statuses(page)).toHaveText(['Очікує']);

  // Committing it writes the entry to the register of Mono Black.
  await rows.first().locator('.row-check').click();
  await expect(page.getByText('Вибрано 1')).toBeVisible();
  await page.getByRole('button', { name: 'Записати', exact: true }).click();
  await expect(page.getByText('Елементи записано')).toBeVisible();
  await pill(page, 'Усі').click();
  await expect(statuses(page)).toHaveText(['Записано']);
  await expect(page.getByRole('link', { name: /Відкрити операцію/ })).toBeVisible();

  await page.goto(`/accounts/${books.monoBlack}`);
  const posting = page.locator('main .card.list .row').filter({ hasText: 'Сільпо' });
  await expect(posting).toContainText(/−810,74\s*₴/);

  // The same delivery again is a duplicate.
  await post(request, hook, statementItem('Zx1', card));
  await page.goto(sourceUrl);
  await pill(page, 'Усі').click();
  await expect(statuses(page)).toHaveText(['Дублікат', 'Записано']);
  await expect(page.locator('.it-note', { hasText: 'Ключ Zx1 уже має елемент' })).toBeVisible();

  // An unknown card is skipped until it is added to the lookup and the source is re-mapped.
  await post(request, hook, statementItem('Zx2', 'zzz', 'Переказ'));
  await page.reload();
  await pill(page, 'Пропущено').click();
  await expect(page.locator('.it-note', { hasText: 'Рахунок не знайдено: zzz' })).toBeVisible();

  const lookup = await page.request.get(`/api/imports/lookups/${books.cards}`);
  const current = (await lookup.json()) as { name: string; entries: object[] };
  const updated = await page.request.put(`/api/imports/lookups/${books.cards}`, {
    data: {
      name: current.name,
      entries: [
        ...current.entries,
        { match: { kind: 'Exact', text: 'zzz' }, target: books.monoBlack },
      ],
      default: null,
    },
  });
  expect(updated.status()).toBe(200);

  await page.getByRole('button', { name: 'Перемапити', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Перемапити', exact: true }).click();
  await expect(page.getByText('Перемаплено')).toBeVisible();
  await expect(pill(page, /^Очікують · 1$/)).toBeVisible();
  await pill(page, /^Очікують/).click();
  await expect(statuses(page)).toHaveText(['Очікує']);
  await expect(page.locator('.it-table tbody tr')).toContainText('Переказ');

  // The deliveries are listed and their payloads open as received.
  const deliveries = page.locator('.dl-row');
  if (await page.getByRole('tab', { name: 'Доставки' }).isVisible())
    await page.getByRole('tab', { name: 'Доставки' }).click();
  await expect(deliveries).toHaveCount(3);
  await deliveries.first().click();
  await expect(page.getByRole('dialog').locator('pre')).toContainText('"id": "Zx2"');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Закрити', exact: true })
    .last()
    .click();

  // The mapper cannot be deleted while the source uses it.
  await page.goto(`/imports/mappers/${books.mapper}`);
  await page.getByRole('button', { name: 'Видалити мапер' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити', exact: true }).click();
  await expect(page.getByText('Мапер використовують джерела «Mono Black».')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/imports/mappers/${books.mapper}$`));
});

test('the hook answers 200 for an unknown secret and stores nothing', async ({ page, request }) => {
  await registerWithWallet(page);
  await setUp(page);
  const response = await request.post(`/api/imports/hooks/${'A'.repeat(43)}`, {
    data: JSON.stringify(statementItem('Zx9', card)),
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status()).toBe(200);
  const sources = await page.request.get('/api/imports/sources');
  expect(await sources.json()).toEqual([]);
});
