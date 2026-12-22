import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  choose,
  createIncome,
  createSubject,
  cutNames,
  fitsWindow,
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
async function openedDeposit(page: Page, amount = '12000') {
  const books = await seedBooks(page);
  await createIncome(page, {
    account: books.bankUah,
    category: books.salary,
    asset: books.uah,
    amount,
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

test('a due accrual on a phone keeps its sum clear of its dates, and the subject opens by its name', async ({
  page,
}) => {
  await registerWithWallet(page);
  const { subject } = await openedDeposit(page, '260000');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/subjects/instruments');
  const row = page
    .locator('section', { has: page.getByRole('heading', { name: 'До запису' }) })
    .locator('.row-line')
    .first();
  await expect(row).toContainText('депозит');
  // The drawn text, not its element: the text of a squeezed element runs out of its box.
  const drawn = (l: Locator) =>
    l.evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      const { x, y, width, height } = range.getBoundingClientRect();
      return { x, y, width, height };
    });
  const details = await drawn(row.locator('.row-sub'));
  const sum = await drawn(row.locator('ws-amount'));
  const apart =
    sum.x >= details.x + details.width ||
    sum.y >= details.y + details.height ||
    details.y >= sum.y + sum.height;
  expect(apart).toBe(true);
  await row.getByRole('link', { name: 'Депозит Mono' }).click();
  await expect(page).toHaveURL(new RegExp(`/subjects/${subject}$`));
});

test('a due accrual reads whole at every width', async ({
  page,
  browserName: _browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
  await registerWithWallet(page);
  await openedDeposit(page, '260000');
  for (const width of [1440, 1100, 900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/subjects/instruments');
    const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
    const name = due.getByRole('link', { name: 'Депозит Mono' }).first();
    await expect(name).toBeVisible();
    // measured until the page has settled at its new width
    await expect(async () => {
      expect(await cutNames(due.locator('.row-title, .pay-part-name')), `at ${width}`).toEqual([]);
      expect(await fitsWindow(page), `at ${width}`).toBe(true);
      // one line of the name; its details take a few lines, not one word each
      if (width > 390) {
        const cell = due.locator('.pay-row.pay .pay-part-name').first();
        expect((await cell.boundingBox())!.height, `at ${width}`).toBeLessThan(90);
      }
    }).toPass({ timeout: 5000 });
  }
});

test('the names in the tables of «Інструменти» have the colour of the design, not of the browser', async ({
  page,
}) => {
  await registerWithWallet(page);
  await openedDeposit(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/subjects/instruments');
  const name = page.locator('.report-table').getByRole('link', { name: 'Депозит Mono' });
  await expect(name).toBeVisible();
  const text = await page.locator('body').evaluate((e) => getComputedStyle(e).color);
  await expect(name).toHaveCSS('color', text);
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
