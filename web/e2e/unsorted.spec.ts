import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

import { choose, registerWithWallet, seedBooks } from './helpers';

const black = 'abc';
const white = 'def';

/** What Monobank posts for one statement item; `amount` is in kopiykas, `time` in seconds. */
const statementItem = (
  id: string,
  card: string,
  amount: number,
  time: number,
  description = amount < 0 ? 'На білу картку' : 'З чорної картки',
) => ({
  type: 'StatementItem',
  data: {
    account: card,
    statementItem: {
      id,
      time,
      description,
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

interface Setup {
  readonly books: Awaited<ReturnType<typeof seedBooks>>;
  readonly hook: string;
  readonly source: string;
}

async function created(response: Awaited<ReturnType<Page['request']['post']>>): Promise<string> {
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/**
 * An `Auto` webhook source on a Monobank mapper for two cards: «abc» is Mono Black, «def» Bank UAH, and only the
 * groceries' code 5411 has a category, so every other item lands on `Unsorted`.
 */
async function setUp(page: Page): Promise<Setup> {
  const books = await seedBooks(page);
  const cards = await created(
    await page.request.post('/api/imports/lookups', {
      data: {
        name: 'Mono cards',
        target: 'Account',
        entries: [
          { match: { kind: 'Exact', text: black }, target: books.monoBlack },
          { match: { kind: 'Exact', text: white }, target: books.bankUah },
        ],
        default: null,
      },
    }),
  );
  const mcc = await created(
    await page.request.post('/api/imports/lookups', {
      data: {
        name: 'MCC',
        target: 'Account',
        entries: [{ match: { kind: 'Range', from: '5411', to: '5411' }, target: books.groceries }],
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
          counterpart: { lookup: mcc, fields: ['mcc', 'description'] },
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
  const source = (await response.json()) as { id: string; webhook: { secret: string } };
  return { books, hook: `/api/imports/hooks/${source.webhook.secret}`, source: source.id };
}

async function post(request: APIRequestContext, hook: string, body: object): Promise<void> {
  const response = await request.post(hook, {
    data: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status()).toBe(200);
}

const now = () => Math.floor(Date.now() / 1000);
const queueRows = (page: Page) => page.locator('.un-day .un-row');

test('two webhook deliveries become one transfer, its item link opens it, undo returns both, a redelivery adds nothing', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  const { hook, source } = await setUp(page);
  const t = now();
  await post(request, hook, statementItem('Zx1', black, -50000, t));
  await post(request, hook, statementItem('Zx2', white, 50000, t + 1));

  await page.goto('/entries/unsorted');
  await expect(page.getByRole('heading', { name: 'Усе розібрано' })).toBeVisible();
  await page.getByRole('tab', { name: "Об'єднані" }).click();
  await expect(page.locator('.un-row')).toHaveCount(1);
  await expect(page.locator('.un-row .pill', { hasText: 'автоматично' })).toBeVisible();
  await expect(page.locator('.un-row')).toContainText('Mono Black → Bank UAH');

  await page.goto(`/imports/sources/${source}`);
  await page.locator('.pill-group').getByRole('button', { name: /^Усі/ }).click();
  await page
    .getByRole('link', { name: /Відкрити операцію/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/entries\/\d+$/);
  const card = page.locator('.un-merge');
  await expect(card).toContainText("Об'єднано з двох операцій");
  await expect(card).toContainText('автоматично');

  await card.getByRole('button', { name: "Роз'єднати" }).click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await expect(dialog.getByRole('heading', { name: "Роз'єднати переказ?" })).toBeVisible();
  await dialog.getByRole('button', { name: "Роз'єднати" }).click();
  await expect(page.getByText('Обидві операції знову в черзі')).toBeVisible();
  await expect(page.locator('.un-merge')).toHaveCount(0);

  await page.goto('/entries/unsorted');
  await expect(queueRows(page)).toHaveCount(2);
  await expect(page.locator('.un-pair')).toHaveCount(0);

  await post(request, hook, statementItem('Zx2', white, 50000, t + 1));
  await page.reload();
  await expect(queueRows(page)).toHaveCount(2);
  await page.goto(`/imports/sources/${source}`);
  await page.locator('.pill-group').getByRole('button', { name: /^Усі/ }).click();
  await expect(page.locator('.it-table tbody .c-st').filter({ hasText: 'Дублікат' })).toHaveCount(
    1,
  );
});

test('a pair a day apart is merged from the page, the toast undoes it once, and the pair is not proposed again', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  const { hook } = await setUp(page);
  const t = now();
  await post(request, hook, statementItem('Ya1', black, -200000, t - 86400, 'Дальній переказ'));
  await post(request, hook, statementItem('Ya2', white, 200000, t - 60, 'Дальнє зарахування'));
  await post(request, hook, statementItem('Yb1', black, -70000, t - 3600, 'Ближній переказ'));
  await post(request, hook, statementItem('Yb2', white, 70000, t - 240, 'Ближнє зарахування'));

  await page.goto('/entries/unsorted');
  await expect(page.locator('.un-pair')).toHaveCount(2);
  const far = page.locator('.un-pair').filter({ hasText: 'Дальній переказ' });
  await expect(far).toContainText('Mono Black');
  await expect(far).toContainText('Bank UAH');
  await far.getByRole('button', { name: "Об'єднати" }).click();
  await expect(page.getByText("Об'єднано в переказ")).toBeVisible();
  await expect(queueRows(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Скасувати', exact: true }).click();
  await expect(page.getByText("Об'єднано в переказ")).toHaveCount(0);
  await expect(queueRows(page)).toHaveCount(4);
  await expect(page.locator('.un-pair')).toHaveCount(1);
  await expect(page.locator('.un-pair')).toContainText('Ближній переказ');

  await page.locator('.un-pair').getByRole('button', { name: "Об'єднати" }).click();
  await expect(page.getByText("Об'єднано в переказ")).toBeVisible();
  await expect(queueRows(page)).toHaveCount(2);
  await page.getByRole('tab', { name: "Об'єднані" }).click();
  await expect(page.locator('.un-row')).toHaveCount(1);
  await expect(page.locator('.un-row .pill', { hasText: 'автоматично' })).toHaveCount(0);

  await page.goto('/entries');
  await expect(page.getByRole('link', { name: /^Нерозібране/ })).toContainText('2');
});

test('a pair is dismissed and stays away, and two entries chosen by hand are merged', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  const { hook } = await setUp(page);
  const t = now();
  await post(request, hook, statementItem('Wb1', black, -300000, t - 5 * 86400, 'Видача готівки'));
  await post(request, hook, statementItem('Wb2', white, 300000, t - 60, 'Готівка з банкомата'));
  await post(request, hook, statementItem('Wb3', black, -100000, t - 3600, 'Тестовий переказ'));
  await post(request, hook, statementItem('Wb4', white, 100000, t - 90, 'Тестове зарахування'));

  await page.goto('/entries/unsorted');
  await expect(page.locator('.un-pair')).toHaveCount(1);
  await expect(page.locator('.un-pair')).toContainText('Тестовий переказ');
  await page.locator('.un-pair').getByRole('button', { name: 'Не пара' }).click();
  await expect(page.locator('.un-pair')).toHaveCount(0);
  await expect(queueRows(page)).toHaveCount(4);
  await page.reload();
  await expect(queueRows(page)).toHaveCount(4);
  await expect(page.locator('.un-pair')).toHaveCount(0);

  await queueRows(page).filter({ hasText: 'Видача готівки' }).locator('.row-check').click();
  await queueRows(page).filter({ hasText: 'Готівка з банкомата' }).locator('.row-check').click();
  await expect(page.locator('.un-sel')).toContainText('Вибрано 2');
  await expect(page.locator('.un-sel .un-why')).toContainText('Переказ Mono Black → Bank UAH');
  await page.locator('.un-sel').getByRole('button', { name: "Об'єднати" }).click();
  await expect(queueRows(page)).toHaveCount(2);
  await expect(page.locator('.un-sel')).toHaveCount(0);
});

test('an unsorted spending is completed in the entry dialog and leaves the queue', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  const { hook } = await setUp(page);
  await post(request, hook, statementItem('Sp1', black, -64000, now()));

  await page.goto('/entries');
  await page.getByRole('link', { name: /^Нерозібране/ }).click();
  await expect(page).toHaveURL(/\/entries\/unsorted$/);
  await expect(queueRows(page)).toHaveCount(1);
  await queueRows(page).getByRole('button', { name: 'Завершити' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Завершити операцію' })).toBeVisible();
  await expect(dialog.getByLabel('Сума', { exact: true })).toHaveValue('640');
  await expect(dialog.getByLabel('Категорія')).toBeFocused();
  await choose(dialog.getByLabel('Категорія'), 'Продукти');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Усе розібрано' })).toBeVisible();

  await page.goto('/entries');
  await expect(page.locator('main .row').first()).toContainText('Витрата · Mono Black → Продукти');
});
