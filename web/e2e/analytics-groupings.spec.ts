import { type Page, expect, test } from '@playwright/test';

import {
  type Books,
  createFolder,
  createSpending,
  createSubject,
  monthStarts,
  registerWithWallet,
  seedBooks,
} from './helpers';

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

const card = (page: Page, title: string) =>
  page.locator('main .totals-card').filter({ has: page.getByRole('heading', { name: title }) });
const row = (page: Page, title: string, name: string) =>
  card(page, title).locator('tbody tr').filter({ hasText: name });
const total = (page: Page, title: string) => card(page, title).locator('tfoot td').first();
const choice = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });

interface Ledger extends Books {
  readonly flat: string;
}

/**
 * This month: groceries paid 1 000 from Mono Black and 500 from Bank UAH, 300 paid from both of them, and 400 from
 * Mono Black on the subject «Квартира». The entries stand on the first day of the month, so the period is the same on
 * any day the test runs.
 */
async function seedLedger(page: Page): Promise<Ledger> {
  const b = await seedBooks(page);
  const { thisMonth } = await monthStarts(page);
  const flats = await createFolder(page, 'Нерухомість', undefined, 'Subjects');
  const flat = await createSubject(page, { name: 'Квартира', folder: flats });
  const spend = (account: string, amount: string, subject?: string) =>
    createSpending(page, {
      account,
      category: b.groceries,
      asset: b.uah,
      amount,
      datetime: thisMonth,
      ...(subject ? { subject } : {}),
    });
  await spend(b.monoBlack, '1000');
  await spend(b.bankUah, '500');
  await spend(b.monoBlack, '400', flat);
  const shared = await page.request.post('/api/entries', {
    data: {
      datetime: thisMonth,
      description: 'Спільна покупка',
      kind: null,
      tags: [],
      postings: [
        { account: b.monoBlack, asset: b.uah, amount: '-200', subject: null, tags: [] },
        { account: b.bankUah, asset: b.uah, amount: '-100', subject: null, tags: [] },
        { account: b.groceries, asset: b.uah, amount: '300', subject: null, tags: [] },
      ],
    },
  });
  expect(shared.status()).toBe(201);
  return { ...b, flat };
}

test('spending by account: the folder holds its accounts, the shared sum follows, and the total is the same as by category', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics?compare=none');
  await expect(card(page, 'Витрати')).toBeVisible();
  await expect(choice(page, 'Категорії')).toHaveAttribute('aria-checked', 'true');
  await expect(total(page, 'Витрати')).toContainText(money('2 200,00 ₴'));
  const summary = await page.locator('main .totals-summary').innerText();

  await choice(page, 'Рахунки').click();
  await expect(page).toHaveURL(/[?&]groupBy=accounts(&|$)/);
  await expect(page.locator('main .totals-group .form-note')).toHaveText(
    'Сума належить рахунку, з якого її сплачено або на який вона надійшла.',
  );
  await expect(card(page, 'Витрати').locator('thead th').first()).toHaveText('Рахунок');
  await expect(row(page, 'Витрати', 'Банки').locator('td').first()).toContainText(
    money('1 900,00 ₴'),
  );
  await expect(row(page, 'Витрати', 'Mono Black').locator('td').first()).toContainText(
    money('1 400,00 ₴'),
  );
  await expect(row(page, 'Витрати', 'Bank UAH').locator('td').first()).toContainText(
    money('500,00 ₴'),
  );
  const several = row(page, 'Витрати', 'Кілька рахунків');
  await expect(several.locator('td').first()).toContainText(money('300,00 ₴'));
  await expect(several.locator('a')).toHaveCount(0);
  await expect(row(page, 'Витрати', 'Без рахунку')).toHaveCount(0);
  await expect(total(page, 'Витрати')).toContainText(money('2 200,00 ₴'));
  expect(await page.locator('main .totals-summary').innerText()).toBe(summary);
});

test('a grouping is kept in the address across a reload, the other tab and the way back', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics?compare=none');
  await choice(page, "Об'єкти").click();
  await expect(page).toHaveURL(/[?&]groupBy=subjects(&|$)/);
  await expect(row(page, 'Витрати', 'Квартира').locator('td').first()).toContainText(
    money('400,00 ₴'),
  );
  await expect(row(page, 'Витрати', "Без об'єкта").locator('td').first()).toContainText(
    money('1 800,00 ₴'),
  );

  await page.reload();
  await expect(choice(page, "Об'єкти")).toHaveAttribute('aria-checked', 'true');
  await expect(row(page, 'Витрати', 'Квартира')).toBeVisible();

  await page.getByRole('link', { name: 'Чиста вартість' }).click();
  await expect(page).toHaveURL(/\/analytics\/net-worth\?.*groupBy=subjects/);
  await page.getByRole('link', { name: 'Доходи й витрати' }).click();
  await expect(page).toHaveURL(/\/analytics\?.*groupBy=subjects/);
  await expect(choice(page, "Об'єкти")).toHaveAttribute('aria-checked', 'true');
  await expect(row(page, 'Витрати', 'Квартира')).toBeVisible();

  await choice(page, 'Категорії').click();
  await expect(page).not.toHaveURL(/groupBy/);
});

test('a value of the grouping the page does not know is dropped from the address', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics?groupBy=assets&compare=none');
  await expect(card(page, 'Витрати')).toBeVisible();
  await expect(page).not.toHaveURL(/groupBy/);
  await expect(page).toHaveURL(/compare=none/);
  await expect(choice(page, 'Категорії')).toHaveAttribute('aria-checked', 'true');
});

test('only the folders: «Згорнути все» leaves the top-level folders and «Розгорнути все» opens them', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics?groupBy=accounts&compare=none');
  await expect(row(page, 'Витрати', 'Mono Black')).toBeVisible();
  await page.getByRole('button', { name: 'Згорнути все' }).click();
  await expect(row(page, 'Витрати', 'Банки')).toBeVisible();
  await expect(row(page, 'Витрати', 'Mono Black')).toHaveCount(0);
  await expect(row(page, 'Витрати', 'Кілька рахунків')).toBeVisible();
  await expect(page).not.toHaveURL(/collaps/i);
  await page.getByRole('button', { name: 'Розгорнути все' }).click();
  await expect(row(page, 'Витрати', 'Mono Black')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Згорнути все' })).toBeVisible();
});

test('entries of an account: the sum opens «Операції» with the account, and the filter’s category stays', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await page.goto(`/analytics?groupBy=accounts&category=${b.groceries}&compare=none`);
  const sum = row(page, 'Витрати', 'Mono Black').locator('a.totals-sum').first();
  await expect(sum).toBeVisible();
  await sum.click();
  await expect(page).toHaveURL(/\/entries\?/);
  await expect(page).toHaveURL(new RegExp(`account=${b.monoBlack}(&|$)`));
  await expect(page).toHaveURL(new RegExp(`category=${b.groceries}(&|$)`));
  await expect(page).not.toHaveURL(new RegExp(`account=${b.bankUah}`));
  const chips = page.locator('main .active-filters .filter-chip');
  await expect(chips.filter({ hasText: 'Mono Black' })).toHaveCount(1);
  await expect(chips.filter({ hasText: 'Продукти' })).toHaveCount(1);
});
