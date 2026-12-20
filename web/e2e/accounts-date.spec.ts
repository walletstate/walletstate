import { type Page, expect, test } from '@playwright/test';

import {
  type Books,
  createIncome,
  createSpending,
  monthStarts,
  registerWithWallet,
  seedBooks,
  treeRow,
} from './helpers';

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

const balance = (page: Page, name: string) => treeRow(page, name).locator('.tree-balance');
const dateField = (page: Page) => page.getByLabel('Станом на');
const strip = (page: Page) => page.locator('main .past-date');

interface Past {
  readonly books: Books;
  /** The first day of the month before this one: always before today, whichever day the test runs. */
  readonly day: string;
  /** The same day as the page writes it. */
  readonly shown: string;
}

/** Mono Black got 5 000 on the first day of the last month and spent 800 just now: 5 000 then, 4 200 now. */
async function seedPast(page: Page): Promise<Past> {
  const books = await seedBooks(page);
  const { lastMonth, lastFrom } = await monthStarts(page);
  await createIncome(page, {
    account: books.monoBlack,
    category: books.salary,
    asset: books.uah,
    amount: '5000',
    datetime: lastMonth,
  });
  await createSpending(page, {
    account: books.monoBlack,
    category: books.groceries,
    asset: books.uah,
    amount: '800',
  });
  const [y, m, d] = lastFrom.split('-');
  return { books, day: lastFrom, shown: `${d}.${m}.${y}` };
}

test('balances of a past date: the date, the strip and the way back to today', async ({ page }) => {
  await registerWithWallet(page);
  const past = await seedPast(page);
  await page.goto('/accounts');
  await expect(balance(page, 'Mono Black')).toContainText(money('4 200,00 ₴'));
  await expect(strip(page)).toHaveCount(0);

  await dateField(page).fill(past.day);
  await expect(page).toHaveURL(new RegExp(`/accounts\\?.*date=${past.day}`));
  await expect(balance(page, 'Mono Black')).toContainText(money('5 000,00 ₴'));
  await expect(strip(page)).toContainText(`Станом на ${past.shown}`);

  await strip(page).getByRole('button', { name: 'Повернутися до сьогодні' }).click();
  await expect(strip(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/date=/);
  await expect(balance(page, 'Mono Black')).toContainText(money('4 200,00 ₴'));
});

test('a date in a link survives a reload', async ({ page }) => {
  await registerWithWallet(page);
  const past = await seedPast(page);
  await page.goto(`/accounts?date=${past.day}`);
  await expect(balance(page, 'Mono Black')).toContainText(money('5 000,00 ₴'));
  await expect(dateField(page)).toHaveValue(past.day);

  await page.reload();
  await expect(dateField(page)).toHaveValue(past.day);
  await expect(strip(page)).toContainText(`Станом на ${past.shown}`);
  await expect(balance(page, 'Mono Black')).toContainText(money('5 000,00 ₴'));
});

test('to the account and back: the account page shows the balance of the date and «Рахунки» stays on it', async ({
  page,
}) => {
  await registerWithWallet(page);
  const past = await seedPast(page);
  await page.goto(`/accounts?date=${past.day}`);
  await expect(balance(page, 'Mono Black')).toContainText(money('5 000,00 ₴'));

  await treeRow(page, 'Mono Black').locator('a.tree-label').click();
  await expect(page).toHaveURL(
    new RegExp(`/accounts/${past.books.monoBlack}\\?.*date=${past.day}`),
  );
  await expect(page.locator('#account-date')).toHaveValue(past.day);
  await expect(page.locator('.balance-item').first()).toContainText(money('5 000,00 ₴'));

  await page.locator('.topbar a.icon-btn, .topbar a.topbar-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/accounts\\?.*date=${past.day}`));
  await expect(strip(page)).toContainText(`Станом на ${past.shown}`);
  await expect(balance(page, 'Mono Black')).toContainText(money('5 000,00 ₴'));
});
