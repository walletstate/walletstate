import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createIncome,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
} from './helpers';

const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp => new RegExp(text.replace(/ /g, '\\s*'));

const fits = async (of: Locator) => {
  const over = await of.evaluate((el) => {
    const body = el.querySelector('.dash-card-body') ?? el;
    const page = document.documentElement;
    return [body.scrollWidth - body.clientWidth, page.scrollWidth - page.clientWidth];
  });
  expect(Math.max(...over)).toBeLessThanOrEqual(0);
};

/**
 * «Банки»: Mono Black with 30 000 UAH and 100 USD at 40, Bank UAH with 6 000 UAH; «Готівка» with 500 UAH outside it.
 * The folder is worth 40 000 UAH.
 */
async function allocationBooks(page: Page) {
  await registerWithWallet(page);
  const books = await seedBooks(page);
  await setReportingCurrency(page, books.uah);
  const cash = await createAccount(page, { name: 'Готівка', supportedAssets: [books.uah] });
  const income = (account: string, asset: string, amount: string) =>
    createIncome(page, { account, category: books.salary, asset, amount });
  await income(books.monoBlack, books.uah, '30000');
  await income(books.monoBlack, books.usd, '100');
  await income(books.bankUah, books.uah, '6000');
  await income(cash, books.uah, '500');
  const price = await page.request.post('/api/prices', {
    data: { base: books.usd, quote: books.uah, at: new Date().toISOString(), value: '40' },
  });
  expect(price.status()).toBe(201);
  return books;
}

test('Adding an allocation: by the accounts of a folder, saved and reloaded, with the total of the net worth', async ({
  page,
}) => {
  await allocationBooks(page);
  const folders = await (await page.request.get('/api/folders?kind=Accounts')).json();
  const banks = (folders as { id: string; name: string }[]).find((f) => f.name === 'Банки')!;
  const created = await page.request.post('/api/dashboards', {
    data: {
      name: 'Огляд',
      cards: [
        {
          title: 'Сума',
          width: 6,
          height: 2,
          content: { type: 'NetWorth', accounts: [], folders: [banks.id], currencies: [] },
        },
      ],
    },
  });
  expect(created.ok()).toBe(true);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor
    .locator('.dash-type')
    .filter({ has: page.getByText('Розподіл балансу', { exact: true }) })
    .click();
  await expect(editor.locator('#card-width')).toHaveValue('6');
  await expect(editor.locator('#card-height')).toHaveValue('5');
  await editor.locator('#card-group').selectOption('Accounts');
  await editor.locator('.check-row', { hasText: 'Банки' }).click();
  await editor.locator('#card-title').fill('Поділ');
  const preview = editor.locator('.dash-preview');
  await expect(preview.locator('.dash-total')).toContainText(money('40 000,00'));
  await expect(preview.locator('.dash-alloc')).toContainText('Mono Black');
  await expect(preview.locator('.dash-alloc')).toContainText('Bank UAH');
  await expect(preview.locator('.dash-alloc')).not.toContainText('Готівка');
  await expect(preview.locator('a')).toHaveCount(0);
  await fits(editor);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const split = card(page, 'Поділ');
  await expect(split.locator('.dash-period')).toHaveText('За рахунками');
  await expect(split.locator('.dash-total')).toContainText(money('40 000,00'));
  await expect(card(page, 'Сума').locator('.dash-figure .amount')).toContainText(
    money('40 000,00'),
  );
  await expect(split.locator('.ring-middle')).toHaveText(/40\s?тис\.\s?₴\s*Разом/);
  await expect(split.locator('.ring-slice')).toHaveCount(5);
  await expect(split.locator('.alloc-row').first()).toContainText(
    /Mono Black\s*34\s?000,00\s?₴\s*85\s?%/,
  );
  await fits(split);
});

test('Marking a group by the keyboard, and from the legend to the account and the asset', async ({
  page,
}) => {
  const books = await allocationBooks(page);
  const created = await page.request.post('/api/dashboards', {
    data: {
      name: 'Огляд',
      cards: [
        {
          title: 'Поділ',
          width: 6,
          height: 5,
          content: { type: 'Allocation', accounts: [], folders: [], groupBy: 'Accounts' },
        },
      ],
    },
  });
  expect(created.ok()).toBe(true);
  await page.goto('/home');
  const split = card(page, 'Поділ');
  const middle = split.locator('.ring-middle');
  await split.getByRole('link', { name: 'Mono Black' }).focus();
  await expect(middle).toHaveText(/84\s?%\s*Mono Black/);
  await expect(split.locator('.ring-slice.is-marked')).toHaveCount(3);
  await expect(split.locator('.alloc-row.is-marked')).toHaveCount(3);
  await page.keyboard.press('Tab');
  await expect(middle).toHaveText(/74\s?%\s*UAH/);
  await expect(split.locator('.ring-slice.is-marked')).toHaveCount(2);

  await split.getByRole('link', { name: 'Mono Black' }).click();
  await expect(page).toHaveURL(new RegExp(`/accounts/${books.monoBlack}$`));
  await page.goBack();
  await split.getByRole('link', { name: 'USD', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/assets/${books.usd}$`));
});

test('Long rows beside two rings: the head and the rings stay at the last row', async ({ page }, {
  project,
}) => {
  test.skip(project.name === 'phone', 'on a phone a card is as tall as its content');
  const books = await allocationBooks(page);
  for (let i = 1; i <= 4; i++) {
    const account = await createAccount(page, {
      name: `Рахунок ${i}`,
      supportedAssets: [books.uah, books.usd],
    });
    for (const asset of [books.uah, books.usd])
      await createIncome(page, { account, category: books.salary, asset, amount: `${900 - i}` });
  }
  const created = await page.request.post('/api/dashboards', {
    data: {
      name: 'Огляд',
      cards: [
        {
          title: 'Поділ',
          width: 6,
          height: 4,
          content: { type: 'Allocation', accounts: [], folders: [], groupBy: 'Accounts' },
        },
      ],
    },
  });
  expect(created.ok()).toBe(true);
  await page.goto('/home');
  const split = card(page, 'Поділ');
  const last = split.locator('.alloc-row').last();
  await expect(split.locator('.ring')).toBeVisible();
  await split.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(last).not.toBeInViewport();
  const places = () =>
    split.evaluate((el) =>
      ['.dash-period', '.dash-total', '.ring'].map((css) =>
        Math.round(el.querySelector(css)!.getBoundingClientRect().top),
      ),
    );
  const before = await places();
  await split.locator('.ring').hover();
  await page.mouse.wheel(0, 2000);
  await expect(last).toBeInViewport();
  expect(await places()).toEqual(before);
  await fits(split);
});
