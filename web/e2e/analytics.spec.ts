import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  type Books,
  choose,
  createAccount,
  createFolder,
  createIncome,
  createSpending,
  monthStarts,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
} from './helpers';

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Фільтри' });
const chips = (page: Page) => page.locator('main .active-filters .filter-chip');
const card = (page: Page, title: string) =>
  page.locator('main .totals-card').filter({ has: page.getByRole('heading', { name: title }) });
const compareSelect = (page: Page) =>
  page.locator('main .totals-compare label', { hasText: 'Порівняти з' }).locator('select');
const row = (page: Page, title: string, name: string) =>
  card(page, title).locator('tbody tr').filter({ hasText: name });

interface Ledger extends Books {
  readonly food: string;
  readonly cafe: string;
  readonly trips: string;
  /** The first day of the month before this one, `YYYY-MM-DD`. */
  readonly lastFrom: string;
}

/**
 * The books of a family: «Продукти» (moved) and «Кафе» in the folder «Їжа» of the expense tree, «Подорожі» outside it,
 * a salary, and spendings on the first day of this month and of the month before.
 */
async function seedLedger(page: Page): Promise<Ledger> {
  const b = await seedBooks(page);
  const food = await createFolder(page, 'Їжа', undefined, 'Expense');
  const moved = await page.request.post(`/api/accounts/${b.groceries}/move`, {
    data: { folder: food, index: 0 },
  });
  expect(moved.ok()).toBe(true);
  const cafe = await createAccount(page, { name: 'Кафе', type: 'Expense', folder: food });
  const trips = await createAccount(page, { name: 'Подорожі', type: 'Expense' });
  const { thisMonth, lastMonth, lastFrom } = await monthStarts(page);
  const spend = (
    account: string,
    category: string,
    asset: string,
    amount: string,
    datetime: string,
  ) => createSpending(page, { account, category, asset, amount, datetime });
  await spend(b.monoBlack, b.groceries, b.uah, '1000', thisMonth);
  await spend(b.bankUah, b.groceries, b.uah, '300', thisMonth);
  await spend(b.monoBlack, cafe, b.uah, '500', thisMonth);
  await spend(b.monoBlack, b.groceries, b.uah, '800', lastMonth);
  await spend(b.monoBlack, trips, b.uah, '3000', thisMonth);
  await spend(b.monoBlack, trips, b.usd, '120', thisMonth);
  await createIncome(page, {
    account: b.bankUah,
    category: b.salary,
    asset: b.uah,
    amount: '40000',
    datetime: thisMonth,
  });
  return { ...b, food, cafe, trips, lastFrom };
}

/** Opens a section of a filter panel when it is folded. */
async function openSection(scope: Locator, name: string): Promise<void> {
  const head = scope.locator('.filter-section-head').filter({ hasText: name });
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
}

test('the default period is this month, next to the same days of the last one, with both dates', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics');
  await expect(card(page, 'Витрати')).toBeVisible();
  await expect(page.locator('main .totals-dates')).toContainText('порівняно з');
  await expect(page).toHaveURL(/\/analytics$/);
  await expect(chips(page)).toHaveCount(0);
  await expect(page.locator('main .filters-badge')).toHaveCount(0);
  await expect(compareSelect(page)).toHaveValue('previous');

  await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: 'Цей місяць' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a month by category: folders, sums in the shown sign, the compared sums and the change', async ({
  page,
}, testInfo) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics');
  const phone = testInfo.project.name === 'phone';

  const expenses = card(page, 'Витрати');
  await expect(expenses).toBeVisible();
  const folder = row(page, 'Витрати', 'Їжа');
  const groceries = row(page, 'Витрати', 'Продукти');
  const cafe = row(page, 'Витрати', 'Кафе');
  await expect(folder.locator('td').first()).toContainText(money('1 800,00 ₴'));
  await expect(groceries.locator('td').first()).toContainText(money('1 300,00 ₴'));
  await expect(cafe.locator('td').first()).toContainText(money('500,00 ₴'));

  // Продукти: 1 300 against 800, +63 %; Кафе has no compared sum, so no percentage.
  if (phone) {
    await expect(groceries.locator('.totals-note').first()).toContainText(
      /було\s*800,00\s*₴\s*·\s*\+63\s*%/,
    );
    await expect(cafe.locator('.totals-note').first()).toContainText(/було\s*0,00\s*₴\s*·\s*—/);
    await expect(groceries.locator('.totals-before')).toBeHidden();
    await expect(groceries.locator('.totals-diff')).toBeHidden();
  } else {
    await expect(groceries.locator('.totals-before')).toContainText(money('800,00 ₴'));
    await expect(groceries.locator('.totals-diff')).toContainText(/\+63\s*%/);
    await expect(folder.locator('.totals-diff')).toContainText(/\+125\s*%/);
    await expect(cafe.locator('.totals-diff')).toHaveText('—');
    await expect(groceries.locator('.totals-note').first()).toBeHidden();
    await expect(
      card(page, 'Витрати').getByRole('columnheader', { name: 'Різниця' }),
    ).toBeVisible();
  }

  await expect(row(page, 'Доходи', 'Зарплата').locator('td').first()).toContainText(
    money('40 000,00 ₴'),
  );
  await expect(card(page, 'Підсумок')).toContainText(money('+35 200,00 ₴'));
});

test('two assets stay apart: one line each in a row and a figure each in the summary', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics');
  const lines = row(page, 'Витрати', 'Подорожі')
    .locator('td')
    .first()
    .locator('.totals-lines > span:not(.totals-note)');
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toContainText(money('3 000,00 ₴'));
  await expect(lines.nth(1)).toContainText(money('120,00 $'));
  const summary = card(page, 'Підсумок');
  await expect(summary.locator('tbody tr')).toHaveCount(2);
  await expect(summary.locator('tbody tr').filter({ hasText: 'UAH' })).toContainText(
    money('4 800,00 ₴'),
  );
  await expect(summary.locator('tbody tr').filter({ hasText: 'USD' })).toContainText(
    money('120,00 $'),
  );
});

test('filtering by account changes the sums, and the link keeps it after a reload', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await page.goto('/analytics');
  await expect(row(page, 'Витрати', 'Продукти').locator('td').first()).toContainText(
    money('1 300,00 ₴'),
  );

  await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
  await openSection(sheet(page), 'Рахунки');
  await sheet(page)
    .locator('.check-row')
    .filter({ has: page.getByText('Mono Black', { exact: true }) })
    .click();
  await sheet(page).getByRole('button', { name: 'Готово' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(chips(page)).toHaveText([/Рахунок:\s*Mono Black/]);
  await expect(row(page, 'Витрати', 'Продукти').locator('td').first()).toContainText(
    money('1 000,00 ₴'),
  );
  await expect(page).toHaveURL(new RegExp(`account=${b.monoBlack}`));
  await expect(page).not.toHaveURL(/period=/);
});

test('a shared link with last month, an account and no comparison shows the same after a reload', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await page.goto('/analytics');
  await expect(card(page, 'Витрати')).toBeVisible();

  await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Минулий місяць' }).click();
  await openSection(sheet(page), 'Рахунки');
  await sheet(page)
    .locator('.check-row')
    .filter({ has: page.getByText('Mono Black', { exact: true }) })
    .click();
  await sheet(page).getByRole('button', { name: 'Готово' }).click();
  await compareSelect(page).selectOption('none');

  const check = async () => {
    await expect(page).toHaveURL(/period=last-month/);
    await expect(page).toHaveURL(/compare=none/);
    await expect(page).toHaveURL(new RegExp(`account=${b.monoBlack}`));
    await expect(compareSelect(page)).toHaveValue('none');
    await expect(chips(page)).toHaveText([/Період:\s*Минулий місяць/, /Рахунок:\s*Mono Black/]);
    await expect(row(page, 'Витрати', 'Продукти').locator('td').first()).toContainText(
      money('800,00 ₴'),
    );
    await expect(page.locator('main .totals-before, main .totals-note')).toHaveCount(0);
    await expect(page.locator('main .totals-dates')).not.toContainText('порівняно з');
  };
  await check();
  await page.reload();
  await check();
});

test('an invalid comparison in the address is dropped', async ({ page }) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics?compareFrom=2026-11-01');
  await expect(page).toHaveURL(/\/analytics$/);
  await expect(page.locator('main .totals-dates')).toContainText('порівняно з');
});

test('custom comparison dates are kept in the address', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await page.goto('/analytics');
  await expect(card(page, 'Витрати')).toBeVisible();
  await compareSelect(page).selectOption('dates');
  await expect(page).toHaveURL(/compareFrom=\d{4}-\d{2}-\d{2}&compareTo=\d{4}-\d{2}-\d{2}/);
  await page.getByLabel('Порівняти до дати').fill(b.lastFrom);
  await expect(page).toHaveURL(new RegExp(`compareTo=${b.lastFrom}`));
  await expect(page.locator('main .totals-dates')).toContainText('порівняно з');
});

test('a period with no end has no previous period, and says so', async ({ page }) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics?from=2020-01-01');
  await expect(card(page, 'Витрати')).toBeVisible();
  await expect(page.getByText('немає попереднього', { exact: false })).toBeVisible();
  await expect(page.locator('main .totals-before')).toHaveCount(0);
});

test('from a sum to its entries, and from the compared sum to the compared period', async ({
  page,
}, testInfo) => {
  const phone = testInfo.project.name === 'phone';
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await page.goto('/analytics');
  const groceries = row(page, 'Витрати', 'Продукти');
  const links = groceries.locator('a.totals-sum').filter({ visible: true });
  // On the phone the compared sum is plain text under the sum; on wide screens it is a link in its own column.
  await expect(links).toHaveCount(phone ? 1 : 2);
  if (phone) await expect(groceries.locator('.totals-note a')).toHaveCount(0);

  await links.first().click();
  await expect(page).toHaveURL(
    new RegExp(`/entries\\?period=this-month&category=${b.groceries}&asset=${b.uah}$`),
  );
  await expect(chips(page)).toHaveText([
    /Період:\s*Цей місяць/,
    /Категорія:\s*Продукти/,
    /Актив:\s*UAH/,
  ]);
  await expect(page.locator('main .row-title')).toHaveCount(2);

  if (phone) return;
  await page.goBack();
  const compared = row(page, 'Витрати', 'Продукти')
    .locator('a.totals-sum')
    .filter({ visible: true });
  await compared.last().click();
  await expect(page).toHaveURL(
    new RegExp(`/entries\\?from=${b.lastFrom}&to=\\d{4}-\\d{2}-\\d{2}&category=`),
  );
  await expect(page.locator('main .row-title')).toHaveCount(1);
});

test('the account filter of the screen stays in the link to the entries', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await page.goto(`/analytics?account=${b.monoBlack}`);
  await expect(card(page, 'Витрати')).toBeVisible();
  await row(page, 'Витрати', 'Продукти')
    .locator('a.totals-sum')
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`account=${b.monoBlack}`));
  await expect(page).toHaveURL(new RegExp(`category=${b.groceries}`));
  await expect(page.locator('main .row-title')).toHaveCount(1);
});

test('keyboard: a folder collapses and expands, a sum opens its entries, and names say what they are', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await page.goto('/analytics');
  const caret = card(page, 'Витрати').getByRole('button', { name: 'Згорнути Їжа' });
  await caret.focus();
  await expect(caret).toBeFocused();
  await page.keyboard.press('Enter');
  const expand = card(page, 'Витрати').getByRole('button', { name: 'Розгорнути Їжа' });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(row(page, 'Витрати', 'Кафе')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(card(page, 'Витрати').getByRole('button', { name: 'Згорнути Їжа' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(row(page, 'Витрати', 'Кафе')).toHaveCount(1);

  const link = card(page, 'Витрати').getByRole('link', { name: /Продукти.*1\s*300,00\s*₴/ });
  await expect(link.first()).toHaveAccessibleName(/Операції категорії Продукти: .*₴, .*\d{4}/);
  await link.first().focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`category=${b.groceries}`));
});

test('tables have real headers', async ({ page }) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics');
  await expect(card(page, 'Підсумок')).toBeVisible();
  for (const title of ['Підсумок', 'Витрати', 'Доходи']) {
    const table = card(page, title).getByRole('table');
    await expect(table).toBeVisible();
    await expect(table.getByRole('rowheader').first()).toBeVisible();
  }
  await expect(
    card(page, 'Витрати').getByRole('columnheader', { name: 'Категорія' }),
  ).toBeAttached();
});

test('with no income or expenses for the filters the page offers to reset them', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLedger(page);
  await page.goto('/analytics?from=2020-01-01&to=2020-12-31');
  await expect(
    page.getByRole('heading', { name: 'За цими фільтрами немає доходів і витрат' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Скинути фільтри' }).click();
  await expect(page).toHaveURL(/\/analytics$/);
  await expect(card(page, 'Витрати')).toBeVisible();
});

/** The wallet's prices: a dollar is worth 40 hryvnias since last year, so every day of the period has a price. */
async function priceDollar(page: Page, books: Books): Promise<void> {
  const price = await page.request.post('/api/prices', {
    data: { at: '2025-01-01T00:00:00Z', base: books.usd, quote: books.uah, value: '40' },
  });
  expect(price.status()).toBe(201);
}

test('Sums in the reporting currency: the default adds the assets together, and «Кожна окремо» keeps them apart', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await priceDollar(page, b);
  await setReportingCurrency(page, b.uah);
  await page.goto('/analytics');
  await expect(page.locator('main .totals-bar')).toContainText('Суми перераховано');
  const trips = row(page, 'Витрати', 'Подорожі').locator('td').first();
  await expect(trips).toContainText(money('7 800,00 ₴'));
  await expect(row(page, 'Підсумок', 'USD')).toHaveCount(0);

  await choose(
    page.locator('main .totals-compare label', { hasText: 'Валюта' }).locator('select'),
    'Кожна окремо',
  );
  await expect(page).toHaveURL(/in=own/);
  await expect(row(page, 'Витрати', 'Подорожі').locator('td').first()).toContainText(
    money('3 000,00 ₴'),
  );
  await expect(row(page, 'Підсумок', 'USD')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Для графіка потрібна одна валюта' }),
  ).toBeVisible();
});

test('A year by months: the chart reads by keyboard and the same figures are a table, on a wide screen and a phone', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await priceDollar(page, b);
  await setReportingCurrency(page, b.uah);
  for (const size of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await page.goto('/analytics?period=this-year&step=month');
    const plot = page.locator('ws-bar-chart .chart-plot');
    await expect(plot).toBeVisible();
    await expect(plot).toHaveAttribute('aria-label', /по місяцях/);
    await plot.focus();
    await page.keyboard.press('End');
    await expect(page.locator('ws-bar-chart .chart-readout')).toContainText('Доходи');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('ws-bar-chart .chart-readout')).toContainText('Результат');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.getByRole('button', { name: 'Показати таблицею' }).click();
    await expect(page.locator('ws-bar-chart .chart-table tbody tr').first()).toBeVisible();
    const whole = page.locator('ws-bar-chart .chart-table tfoot');
    const summary = row(page, 'Підсумок', 'UAH');
    await expect(summary.locator('.totals-figure > .amount').first()).toHaveText(
      money('40 000,00 ₴'),
    );
    const figures = await summary.locator('.totals-figure > .amount').allInnerTexts();
    expect(figures).toHaveLength(3);
    for (const figure of figures) await expect(whole).toContainText(money(figure.trim()));
    await page.getByRole('button', { name: 'Показати графіком' }).click();
  }
});

test('Net worth: the change over the year, only some accounts, and the filter kept between the tabs', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await setReportingCurrency(page, b.uah);
  await page.goto(`/analytics?period=this-year&account=${b.bankUah}&category=${b.groceries}`);
  await page.getByRole('link', { name: 'Чиста вартість' }).click();
  await expect(page).toHaveURL(/\/analytics\/net-worth\?/);
  await expect(page).toHaveURL(new RegExp(`account=${b.bankUah}`));
  await expect(page).toHaveURL(new RegExp(`category=${b.groceries}`));
  await expect(page.locator('ws-line-chart .chart-plot')).toBeVisible();
  await expect(page.locator('ws-line-chart .chart-value')).toContainText(money('39 700,00 ₴'));
  await expect(page.locator('ws-line-chart .chart-value')).toContainText('з ');
  await page.getByRole('link', { name: 'Доходи й витрати' }).click();
  await expect(page).toHaveURL(new RegExp(`category=${b.groceries}`));
  await expect(page).toHaveURL(new RegExp(`account=${b.bankUah}`));
});

test('Only some accounts: a folder chosen on the net worth stays in the address and the chip after a reload', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedLedger(page);
  await setReportingCurrency(page, b.uah);
  const listed = await page.request.get('/api/folders?kind=Accounts');
  expect(listed.ok()).toBe(true);
  const banks = ((await listed.json()) as { id: string; name: string }[]).find(
    (f) => f.name === 'Банки',
  );
  expect(banks).toBeDefined();
  await page.goto(`/analytics/net-worth?period=this-year&folder=${banks?.id}`);
  await expect(page.locator('ws-line-chart .chart-plot')).toBeVisible();
  await expect(chips(page).filter({ hasText: 'Банки' })).toHaveCount(1);
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`folder=${banks?.id}`));
  await expect(page.locator('ws-line-chart .chart-plot')).toBeVisible();
  await expect(chips(page).filter({ hasText: 'Банки' })).toHaveCount(1);
});
