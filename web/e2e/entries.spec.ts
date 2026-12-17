import { type Page, expect, test } from '@playwright/test';

import {
  type Books,
  choose,
  createIncome,
  createSpending,
  registerWithWallet,
  seedBooks,
} from './helpers';

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

/** The visible «Нова операція» of the layout: the top bar on wide screens, the floating button on phones. */
const newEntry = (page: Page) => page.locator('.new-entry, .fab').filter({ visible: true }).first();

const spendingDialog = async (page: Page) => {
  await newEntry(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Нова операція' })).toBeVisible();
  return dialog;
};

test('an empty wallet shows the empty state, which offers «Нова операція»', async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/entries');
  await expect(page.getByRole('heading', { name: 'Операцій ще немає' })).toBeVisible();
  await page.locator('.empty').getByRole('button', { name: 'Нова операція' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Нова операція' }),
  ).toBeVisible();
});

test('a spending recorded through «Нова операція» shows in «Операції» and on the account', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await page.goto('/entries');
  const dialog = await spendingDialog(page);
  await choose(dialog.getByLabel('З рахунку'), 'Mono Black');
  await choose(dialog.getByLabel('Категорія'), 'Продукти');
  await dialog.getByLabel('Сума', { exact: true }).fill('810,74');
  await dialog.getByLabel('Опис').fill('Сільпо');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Операцію записано')).toBeVisible();
  const row = page.locator('main .row').filter({ hasText: 'Сільпо' });
  await expect(row).toContainText(/Витрата · Mono Black → Продукти/);
  await expect(row).toContainText(/−810,74\s*₴/);

  await page.goto('/accounts');
  const account = page.locator('.tree-item').filter({ hasText: 'Mono Black' });
  await expect(account).toContainText(/−810,74\s*₴/);
  await account.getByRole('link', { name: 'Mono Black' }).click();
  await expect(page).toHaveURL(/\/accounts\/\d+$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mono Black');
  await expect(page.locator('.balance-item .amount')).toHaveText([/^−810,74\s*₴$/]);
  const posting = page.locator('main .card.list .row').filter({ hasText: 'Сільпо' });
  await expect(posting).toContainText(/−810,74\s*₴/);
  await expect(posting).toContainText(/залишок\s*−810,74\s*₴/);
});

test('an exchange with a fee previews its postings and shows both amounts', async ({ page }) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await page.goto('/entries');
  const dialog = await spendingDialog(page);
  await dialog.getByRole('tab', { name: 'Обмін' }).click();
  await choose(dialog.getByLabel('Рахунок').first(), 'Bank UAH');
  await dialog.getByLabel('Сума').first().fill('91 800,00');
  await choose(dialog.getByLabel('Рахунок').nth(1), 'Bank USD');
  await dialog.getByLabel('Сума').nth(1).fill('2000');
  await choose(dialog.getByLabel('Категорія комісії'), 'Комісії');
  await dialog.getByLabel('Сума комісії').fill('100');

  const preview = dialog.locator('.sum-grid');
  await expect(preview).toContainText(money('Bank UAH −91 900,00 ₴'));
  await expect(preview).toContainText(money('Конвертація +91 800,00 ₴'));
  await expect(preview).toContainText(money('Конвертація −2 000,00 $'));
  await expect(preview).toContainText(money('Bank USD +2 000,00 $'));
  await expect(preview).toContainText(money('Комісії +100,00 ₴'));

  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const row = page.locator('main .row').filter({ hasText: 'Bank UAH → Bank USD' });
  await expect(row).toContainText(money('−91 900,00 ₴'));
  await expect(row).toContainText(money('+2 000,00 $'));
});

test('the advanced form shows the sum per asset and saves only when it is balanced', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await page.goto('/entries');
  const dialog = await spendingDialog(page);
  await dialog.getByRole('tab', { name: 'Розширена' }).click();
  await choose(dialog.getByLabel('Рахунок, рух 1'), 'Bank UAH');
  await dialog.getByLabel('Сума, рух 1').fill('−100,00');
  await choose(dialog.getByLabel('Рахунок, рух 2'), 'Продукти');
  await dialog.getByLabel('Сума, рух 2').fill('90');

  const status = dialog.getByRole('status');
  await expect(status).toContainText(/UAH −10,00 — не збалансовано/);
  await expect(dialog.getByRole('button', { name: 'Зберегти' })).toBeDisabled();

  await dialog.getByLabel('Сума, рух 2').fill('100');
  await expect(status).toContainText('UAH 0');
  await expect(dialog.getByRole('button', { name: 'Зберегти' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('main .row').first()).toContainText('Операція');
});

test('an edit writes a new version, and the history shows the old one', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const id = await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '810.74',
    description: 'Сільпо',
  });
  await page.goto(`/entries/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Сільпо');
  await page.getByRole('button', { name: 'Редагувати' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('tab', { selected: true })).toHaveText('Витрата');
  await dialog.getByLabel('Сума', { exact: true }).fill('900');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect(page.locator('main')).toContainText('версія 2');
  const history = page.locator('.card').filter({ hasText: 'Історія змін' });
  await expect(history.locator('.pill')).toHaveText(['Версія 2', 'Версія 1']);
  await history.getByRole('button', { name: /Версія 1/ }).click();
  await expect(history.locator('.sum-grid')).toContainText(/−810,74\s*₴/);
  await expect(page.locator('.card').filter({ hasText: 'Рухи' }).first()).toContainText(
    /−900,00\s*₴/,
  );
});

test('an edit of a changed entry shows the conflict and the current values', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const id = await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '100',
    description: 'Перша',
  });
  await page.goto(`/entries/${id}`);
  await page.getByRole('button', { name: 'Редагувати' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Сума', { exact: true }).fill('150');

  const changed = await page.request.put(`/api/entries/${id}/simple`, {
    data: {
      version: 1,
      datetime: new Date().toISOString(),
      description: 'Чужа правка',
      tags: [],
      form: {
        kind: 'Spending',
        account: b.monoBlack,
        category: b.groceries,
        asset: b.uah,
        amount: '120',
      },
    },
  });
  expect(changed.status()).toBe(200);

  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(dialog.getByRole('alert').first()).toContainText(
    'Поки ви редагували, операцію змінили (тепер версія 2)',
  );
  await expect(dialog.getByLabel('Опис')).toHaveValue('Чужа правка');
  await expect(dialog.getByLabel('Сума', { exact: true })).toHaveValue('120');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('main')).toContainText('версія 3');
});

test('a delete is confirmed once, names the consequence and returns to «Операції»', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const id = await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '810.74',
    description: 'Сільпо',
  });
  await page.goto(`/entries/${id}`);
  await page.getByRole('button', { name: 'Видалити' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Видалити операцію?' })).toBeVisible();
  await expect(dialog).toContainText(/«Сільпо», −810,74\s*₴, зникне з балансів і реєстрів\./);
  await expect(dialog).toContainText('Відновити її не можна; історія версій залишиться.');
  await dialog.getByRole('button', { name: 'Видалити' }).click();

  await expect(page).toHaveURL(/\/entries$/);
  await expect(page.getByText('Операцію видалено')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Операцій ще немає' })).toBeVisible();
});

test('the account page shows the balance at the end of an earlier day', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createIncome(page, {
    account: b.monoBlack,
    category: b.salary,
    asset: b.uah,
    amount: '5000',
    description: 'Зарплата',
    datetime: '2024-03-01T10:00:00Z',
  });
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '810.74',
    description: 'Сільпо',
    datetime: '2024-03-10T12:32:00Z',
  });
  await page.goto(`/accounts/${b.monoBlack}`);
  const figures = page.locator('.balance-item .amount');
  await expect(figures).toHaveText([money('4 189,26 ₴')]);
  await page.getByLabel('На дату').fill('2024-03-05');
  await expect(figures).toHaveText([money('5 000,00 ₴')]);
  await expect(page.locator('main .card.list .row')).toHaveCount(2);
});

test('«Рахунки» shows the balances next to the accounts and links to their pages', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createIncome(page, {
    account: b.monoBlack,
    category: b.salary,
    asset: b.uah,
    amount: '5000',
    datetime: '2024-03-01T10:00:00Z',
  });
  await createIncome(page, {
    account: b.monoBlack,
    category: b.salary,
    asset: b.usd,
    amount: '120',
    datetime: '2024-03-02T10:00:00Z',
  });
  await page.goto('/accounts');
  const mono = page.locator('.tree-item').filter({ hasText: 'Mono Black' });
  await expect(mono).toContainText(money('5 000,00 ₴120,00 $'));
  await expect(page.locator('.tree-item').filter({ hasText: 'Bank UAH' })).toContainText('UAH');
  await mono.getByRole('link', { name: 'Mono Black' }).click();
  await expect(page).toHaveURL(new RegExp(`/accounts/${b.monoBlack}$`));
});

/** An exchange written through the API with its postings in an order the «Обмін» form never writes. */
async function createReorderedExchange(page: Page, b: Books): Promise<string> {
  const accounts = (await (await page.request.get('/api/accounts')).json()) as {
    id: string;
    role?: string | null;
  }[];
  const conversion = accounts.find((a) => a.role === 'Conversion')!.id;
  const posting = (account: string, asset: string, amount: string) => ({
    account,
    asset,
    amount,
    subject: null,
    tags: [],
  });
  const response = await page.request.post('/api/entries', {
    data: {
      datetime: new Date().toISOString(),
      description: 'Купівля доларів',
      kind: 'Exchange',
      tags: [],
      postings: [
        posting(b.bankUsd, b.usd, '100'),
        posting(conversion, b.usd, '-100'),
        posting(b.bankUah, b.uah, '-4100'),
        posting(conversion, b.uah, '4100'),
      ],
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test('a reordered exchange reads as an exchange', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createReorderedExchange(page, b);
  await page.goto('/entries');
  const row = page.locator('main .row').filter({ hasText: 'Купівля доларів' });
  await expect(row).toContainText('Bank UAH → Bank USD');
  await expect(row).toContainText(money('−4 100,00 ₴ +100,00 $'));
  await expect(row).not.toContainText('Рухів');
});

test('a reordered exchange opens on «Обмін»', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const id = await createReorderedExchange(page, b);
  await page.goto(`/entries/${id}`);
  await page.getByRole('button', { name: 'Редагувати' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('tab', { selected: true })).toHaveText('Обмін');
  await expect(dialog.locator('#entry-from-account')).toHaveValue(b.bankUah);
  await expect(dialog.locator('#entry-to-account')).toHaveValue(b.bankUsd);
  await expect(dialog.getByLabel('Сума').first()).toHaveValue('4100');
  await expect(dialog.getByLabel('Сума').nth(1)).toHaveValue('100');
});

test('an amount finer than the asset is refused and nothing is saved', async ({ page }) => {
  await registerWithWallet(page);
  await seedBooks(page, 2);
  await page.goto('/entries');
  const dialog = await spendingDialog(page);
  await choose(dialog.getByLabel('З рахунку'), 'Bank UAH');
  await choose(dialog.getByLabel('Категорія'), 'Продукти');
  const amount = dialog.getByLabel('Сума', { exact: true });
  await amount.fill('12,345');
  await amount.blur();
  await expect(dialog.getByText('Не більше 2 знаків після коми.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(dialog).toBeVisible();
  const saved = (await (await page.request.get('/api/entries')).json()) as { items: unknown[] };
  expect(saved.items).toEqual([]);
});
