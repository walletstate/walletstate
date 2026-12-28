import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createIncome,
  createSpending,
  monthStarts,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
} from './helpers';

const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

const periodOf = (page: Page, title: string): Locator =>
  card(page, title).locator('.dash-period b');

const trigger = (page: Page): Locator =>
  page.getByRole('button', { name: /^Період, крок і валюта:/ });

/** The window of the choice: a popover, on a phone a sheet. */
const choiceWindow = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'Період, крок і валюта' });

async function pick(page: Page, group: string, option: string): Promise<void> {
  await choiceWindow(page)
    .getByRole('group', { name: group })
    .getByRole('button', { name: option, exact: true })
    .click();
}

async function closeChoice(page: Page, phone: boolean): Promise<void> {
  if (phone) await choiceWindow(page).getByRole('button', { name: 'Готово' }).click();
  else await page.keyboard.press('Escape');
  await expect(choiceWindow(page)).toHaveCount(0);
}

const emptyFilter = {
  account: [],
  kind: [],
  category: [],
  asset: [],
  subject: [],
  folder: [],
  tag: [],
};

const flows = (title: string) => ({
  title,
  width: 8,
  height: 3,
  content: {
    type: 'IncomeExpenses',
    filter: { period: 'this-month', ...emptyFilter },
    compare: 'Previous',
  },
});

const netWorthTrend = (title: string, more: object = {}) => ({
  title,
  width: 6,
  height: 4,
  content: {
    type: 'NetWorthTrend',
    accounts: [],
    folders: [],
    period: 'last-12-months',
    ...more,
  },
});

const topOf = (title: string, account: string) => ({
  title,
  width: 4,
  height: 4,
  content: {
    type: 'TopCategories',
    filter: { period: 'this-month', ...emptyFilter, account: [account] },
    side: 'Expenses',
    groupBy: 'Categories',
    limit: 5,
  },
});

async function dashboard(page: Page, name: string, cards: object[]): Promise<string> {
  const response = await page.request.post('/api/dashboards', { data: { name, cards } });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { id: string }).id;
}

/** Money in UAH last month and this month, the reporting currency UAH. */
async function moneyBooks(page: Page) {
  const books = await seedBooks(page, 2);
  await setReportingCurrency(page, books.uah);
  const { lastMonth, thisMonth } = await monthStarts(page);
  const spend = (account: string, amount: string, datetime: string) =>
    createSpending(page, {
      account,
      category: books.groceries,
      asset: books.uah,
      amount,
      datetime,
    });
  await createIncome(page, {
    account: books.monoBlack,
    category: books.salary,
    asset: books.uah,
    amount: '40000',
    datetime: lastMonth,
  });
  await spend(books.monoBlack, '500', lastMonth);
  await spend(books.bankUah, '700', lastMonth);
  await spend(books.monoBlack, '300', thisMonth);
  return { ...books, lastMonth, thisMonth };
}

async function save(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
});

test('Last month on every card', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  const books = await moneyBooks(page);
  await dashboard(page, 'Огляд', [
    flows('Підсумок'),
    netWorthTrend('Графік'),
    topOf('Топ', books.monoBlack),
  ]);
  await page.goto('/home');
  await expect(periodOf(page, 'Підсумок')).toHaveText('Цей місяць');
  await expect(periodOf(page, 'Графік')).toHaveText('12 місяців');
  await expect(trigger(page)).toHaveAccessibleName('Період, крок і валюта: Як у картках');

  await trigger(page).click();
  await pick(page, 'Період', 'Минулий місяць');
  await closeChoice(page, phone);

  await expect(trigger(page)).toHaveAccessibleName('Період, крок і валюта: Минулий місяць');
  for (const title of ['Підсумок', 'Графік', 'Топ'])
    await expect(periodOf(page, title)).toHaveText('Минулий місяць');
  await expect(card(page, 'Підсумок')).toContainText(money('1 200,00'));
  await expect(card(page, 'Топ')).toContainText(money('500,00'));
  await expect(card(page, 'Топ')).not.toContainText(money('1 200,00'));
  await expect(card(page, 'Топ')).not.toContainText(money('300,00'));
});

test('Reload and another tab', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  await moneyBooks(page);
  await dashboard(page, 'Огляд', [netWorthTrend('Графік')]);
  await dashboard(page, 'Інвестиції', [netWorthTrend('Папери')]);
  await page.goto('/home');
  await trigger(page).click();
  await pick(page, 'Період', 'Минулий місяць');
  await pick(page, 'Крок графіків', 'Тижні');
  await closeChoice(page, phone);
  await expect(periodOf(page, 'Графік')).toHaveText('Минулий місяць');

  await page.reload();
  await expect(periodOf(page, 'Графік')).toHaveText('Минулий місяць');
  await expect(trigger(page)).toHaveAccessibleName('Період, крок і валюта: Минулий місяць · Тижні');
  await expect(page).toHaveURL(/period=last-month/);
  await expect(page).toHaveURL(/step=week/);

  await page
    .getByRole('navigation', { name: 'Дашборди' })
    .getByRole('link', { name: 'Інвестиції' })
    .click();
  await expect(periodOf(page, 'Папери')).toHaveText('12 місяців');
  await expect(trigger(page)).toHaveAccessibleName('Період, крок і валюта: Як у картках');

  await page.goBack();
  await expect(periodOf(page, 'Графік')).toHaveText('Минулий місяць');
  await expect(trigger(page)).toHaveAccessibleName('Період, крок і валюта: Минулий місяць · Тижні');
});

test('Whole dashboard in dollars, reloaded', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  const books = await moneyBooks(page);
  const price = await page.request.post('/api/prices', {
    data: { at: books.lastMonth, base: books.usd, quote: books.uah, value: '40' },
  });
  expect(price.status()).toBe(201);
  await dashboard(page, 'Огляд', [
    {
      title: 'Фігура',
      width: 4,
      height: 2,
      content: { type: 'NetWorth', accounts: [], folders: [], currencies: [books.uah, books.usd] },
    },
    flows('Підсумок'),
    netWorthTrend('Графік', { currency: books.uah }),
  ]);
  await page.goto('/home');
  await expect(card(page, 'Фігура').locator('.amount')).toHaveCount(2);

  await trigger(page).click();
  await pick(page, 'Валюта', 'USD, $');
  await closeChoice(page, phone);
  const inDollars = async () => {
    await expect(card(page, 'Фігура').locator('.amount')).toHaveCount(1);
    // 40 000 − 1 500 UAH at 40 UAH for a dollar.
    await expect(card(page, 'Фігура').locator('.amount')).toContainText(money('962,50'));
    await expect(card(page, 'Фігура').locator('.amount')).toContainText('$');
    await expect(card(page, 'Підсумок').locator('.dash-flow')).not.toContainText('₴');
    await expect(
      card(page, 'Графік').locator('.dash-chart-value .dash-figure .amount'),
    ).toContainText(money('962,50'));
  };
  await inDollars();
  await page.reload();
  await inDollars();
  await expect(trigger(page)).toHaveAccessibleName('Період, крок і валюта: Валюта: USD');
});

test('Setting up a card to keep its period, the choice made by the keyboard', async ({ page }) => {
  await moneyBooks(page);
  await dashboard(page, 'Огляд', [netWorthTrend('Графік'), flows('Підсумок')]);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Дії з карткою «Графік»' }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  const editor = page.getByRole('dialog');
  await expect(editor).toContainText(
    'Картка показуватиме 12 місяців, навіть коли для дашборду вибрано інший період.',
  );
  const keep = editor.getByRole('checkbox', { name: 'Залишати власний період і крок' });
  await expect(keep).not.toBeChecked();
  await keep.focus();
  await page.keyboard.press('Space');
  await expect(keep).toBeChecked();
  await editor.getByRole('button', { name: 'Готово' }).click();
  await save(page);

  await trigger(page).focus();
  await page.keyboard.press('Enter');
  await expect(choiceWindow(page)).toBeVisible();
  const lastMonth = choiceWindow(page).getByRole('button', { name: 'Минулий місяць', exact: true });
  for (let i = 0; i < 8; i++) {
    if (await lastMonth.evaluate((e) => e === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(lastMonth).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(lastMonth).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(choiceWindow(page)).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();

  const check = async () => {
    await expect(periodOf(page, 'Графік')).toHaveText('12 місяців');
    await expect(card(page, 'Графік').locator('.dash-period')).toContainText('власний період');
    await expect(periodOf(page, 'Підсумок')).toHaveText('Минулий місяць');
  };
  await check();
  await page.reload();
  await check();
});
