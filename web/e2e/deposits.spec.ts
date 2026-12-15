import { type Page, expect, test } from '@playwright/test';

import {
  choose,
  createIncome,
  createSubject,
  registerWithWallet,
  seedBooks,
  treeRow,
} from './helpers';

const iso = (daysAgo: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString();
};

/** The deposit account (Bank UAH, in UAH only) funded 70 days ago, a subject linked to it and terms opened that day. */
async function openedDeposit(page: Page) {
  const books = await seedBooks(page);
  await createIncome(page, {
    account: books.bankUah,
    category: books.salary,
    asset: books.uah,
    amount: '12000',
    datetime: iso(71),
  });
  const subject = await createSubject(page, {
    name: 'Депозит Mono',
    link: { type: 'Account', account: books.bankUah },
  });
  const response = await page.request.put(`/api/subjects/${subject}/deposit`, {
    data: {
      asset: books.uah,
      openedOn: iso(70).slice(0, 10),
      term: { count: 12, unit: 'Month' },
      autoRenew: true,
      rates: [{ from: iso(70).slice(0, 10), rate: '14' }],
      dayCount: 'Actual365',
      interestPeriod: 'Monthly',
      interestTo: 'Capitalize',
      payoutAccount: null,
      incomeAccount: books.salary,
      taxes: [{ name: 'ПДФО', rate: '18', account: books.fees }],
    },
  });
  expect(response.status()).toBe(200);
  return { books, subject };
}

test("member sets terms on a subject and sees the rate on «Об'єкти»", async ({ page }) => {
  await registerWithWallet(page);
  const books = await seedBooks(page);
  await createSubject(page, {
    name: 'Депозит Mono березень',
    link: { type: 'Account', account: books.bankUah },
  });
  await page.goto('/subjects');
  await treeRow(page, 'Депозит Mono березень').hover();
  await page.getByRole('button', { name: "Дії з об'єктом Депозит Mono березень" }).click();
  await page.getByRole('menuitem', { name: 'Умови депозиту…' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Умови депозиту' })).toBeVisible();
  await dialog.getByLabel('Ставка 1', { exact: true }).fill('14');
  await choose(dialog.getByLabel('Категорія доходу'), 'Зарплата');
  await dialog.getByRole('button', { name: 'Податок' }).click();
  await dialog.getByLabel('Податок 1: назва').fill('ПДФО');
  await dialog.getByLabel('Податок 1: ставка').fill('18');
  await choose(dialog.getByLabel('Податок 1: категорія'), 'Комісії');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();

  await expect(page.getByText('Умови депозиту збережено')).toBeVisible();
  const row = treeRow(page, 'Депозит Mono березень');
  await expect(row).toContainText('14 %');
  await expect(row).toContainText('до ');
  await page.reload();
  await expect(treeRow(page, 'Депозит Mono березень')).toContainText('14 %');
});

test('member records due accruals from the «Інструменти» tab and the balance grows', async ({
  page,
}) => {
  await registerWithWallet(page);
  await openedDeposit(page);
  await page.goto('/subjects');
  await page.getByRole('tab', { name: /Інструменти/ }).click();
  await expect(page).toHaveURL(/\/subjects\/instruments$/);
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('2');

  await expect(page.getByRole('heading', { name: 'До запису' })).toBeVisible();
  const all = page.locator('section', {
    has: page.getByRole('heading', { name: 'Депозити', exact: true }),
  });
  await expect(all).toContainText('12 000,00');

  await page.getByRole('button', { name: 'Записати' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Записати нарахування' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Записати' }).click();

  await expect(page.getByText('Нарахування записано')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('1');
  await expect(all).not.toContainText('12 000,00');
  await page.reload();
  await expect(page).toHaveURL(/\/subjects\/instruments$/);
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('1');
});

test('deleting the entry of a recorded accrual makes the accrual due again', async ({ page }) => {
  await registerWithWallet(page);
  const { subject } = await openedDeposit(page);
  await page.goto('/subjects/instruments');
  await page.getByRole('button', { name: 'Записати' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Записати' }).click();
  await expect(page.getByText('Нарахування записано')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('1');

  await page.goto(`/subjects/${subject}`);
  await expect(page.getByRole('heading', { name: 'Графік нарахувань' })).toBeVisible();
  await page
    .getByRole('link', { name: /записано/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/entries\/\d+$/);
  await page.getByRole('button', { name: 'Видалити' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click();
  await expect(page.getByText('Операцію видалено')).toBeVisible();

  await page.goto('/subjects/instruments');
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('2');
});
