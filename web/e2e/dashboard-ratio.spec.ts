import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createFolder,
  createIncome,
  createSpending,
  createSubject,
  fitsWindow,
  monthStarts,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
} from './helpers';

const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/**
 * At `datetime`: 6 000 of dividends and 1 000 of tax on a fund of the folder of subjects «Інвестиції», and 20 000 of
 * utilities of the folder of categories «Обов’язкові».
 */
async function seed(page: Page, datetime: string) {
  const books = await seedBooks(page, 2);
  await setReportingCurrency(page, books.uah);
  const must = await createFolder(page, 'Обов’язкові', undefined, 'Expense');
  const bills = await createAccount(page, { name: 'Комунальні', type: 'Expense', folder: must });
  const dividends = await createAccount(page, { name: 'Дивіденди', type: 'Income' });
  const invest = await createFolder(page, 'Інвестиції', undefined, 'Subjects');
  const fund = await createSubject(page, { name: 'Фонд «Обрій»', folder: invest });
  const money = { account: books.monoBlack, asset: books.uah, datetime };
  await createIncome(page, { ...money, category: dividends, amount: '6000', subject: fund });
  await createSpending(page, { ...money, category: books.fees, amount: '1000', subject: fund });
  await createSpending(page, { ...money, category: bills, amount: '20000' });
  return { ...books, must, invest };
}

async function dashboard(page: Page, cards: readonly object[]): Promise<void> {
  const response = await page.request.post('/api/dashboards', { data: { name: 'Огляд', cards } });
  expect(response.status()).toBe(201);
}

const noFilter = {
  kind: [],
  account: [],
  category: [],
  asset: [],
  subject: [],
  folder: [],
  tag: [],
};

const section = (editor: Locator, name: string) =>
  editor.getByRole('region', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
});

test('Coverage from the ready set: both sums chosen, saved and shown again after a reload', async ({
  page,
}) => {
  await seed(page, new Date().toISOString());
  await dashboard(page, []);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Додати картку' }).first().click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('radio', { name: /^Співвідношення/ }).click();
  await editor.getByRole('button', { name: /^Покриття витрат доходом/ }).click();

  await editor.getByRole('button', { name: "Вибрати об'єкти доходу" }).click();
  const first = section(editor, 'Перша сума');
  await first.locator('.check-row', { hasText: 'Інвестиції' }).click();
  const second = section(editor, 'Друга сума, від якої відсоток');
  await second.getByRole('button', { name: /^Друга сума/ }).click();
  await second.getByRole('button', { name: /^Категорії/ }).click();
  await second.locator('.check-row', { hasText: 'Обов’язкові' }).click();
  await editor.getByLabel('Ціль', { exact: true }).selectOption({ label: 'Не менше' });
  await editor.getByLabel('Відсоток цілі').fill('50');
  await expect(editor.locator('.dash-preview .meter-percent')).toHaveText('25 %');
  await expect(editor.locator('.dash-preview a')).toHaveCount(0);
  expect(await fitsWindow(page)).toBe(true);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const shown = card(page, 'Покриття витрат доходом');
  await expect(shown.locator('.meter-percent')).toHaveText('25 %');
  await expect(shown.locator('.meter-sums')).toContainText(/Чистий дохід.*5\s?000,00\s?₴/s);
  await expect(shown.locator('.meter-sums')).toContainText(/20\s?000,00\s?₴/);
  await expect(shown.locator('.meter-target')).toContainText('ще не досягнуто');
});

test('Ratio on a phone: the meter and both sums fit the card', async ({ page }, { project }) => {
  test.skip(project.name !== 'phone', 'the card of a phone is the narrow one');
  const books = await seed(page, new Date().toISOString());
  await dashboard(page, [
    {
      title: 'Покриття',
      width: 4,
      height: 4,
      content: {
        type: 'Ratio',
        part: {
          show: 'Result',
          filter: { ...noFilter, folder: [books.invest] },
          name: 'Чистий пасивний дохід',
        },
        whole: {
          show: 'Expenses',
          filter: { ...noFilter, folder: [books.must] },
          name: 'Обов’язкові витрати',
        },
        goal: { kind: 'AtLeast', percent: 50 },
        period: 'last-12-months',
      },
    },
  ]);
  await page.goto('/home');
  const shown = card(page, 'Покриття');
  await expect(shown.locator('.meter-percent')).toHaveText('25 %');
  const body = (await shown.locator('.dash-card-body').boundingBox())!;
  for (const part of ['.meter', '.meter-sums > div >> nth=0', '.meter-sums > div >> nth=1']) {
    const box = (await shown.locator(part).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(body.x);
    expect(box.x + box.width).toBeLessThanOrEqual(body.x + body.width + 1);
  }
  await expect(shown.getByRole('link', { name: 'Обов’язкові витрати' })).toBeVisible();
  const over = await shown
    .locator('.dash-card-body')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
  expect(await fitsWindow(page)).toBe(true);
});

test('From a sum to the analytics: the same figure on both screens', async ({ page }) => {
  const { lastMonth } = await monthStarts(page);
  const books = await seed(page, lastMonth);
  await dashboard(page, [
    {
      title: 'Покриття',
      width: 4,
      height: 4,
      content: {
        type: 'Ratio',
        part: { show: 'Income', filter: noFilter },
        whole: { show: 'Expenses', filter: { ...noFilter, folder: [books.must] } },
        period: 'last-month',
      },
    },
  ]);
  await page.goto('/home');
  const shown = card(page, 'Покриття');
  await expect(shown.locator('.meter-sums > div').nth(1)).toContainText(/20\s?000,00\s?₴/);
  await shown.getByRole('link', { name: 'Витрати', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/analytics\\?.*folder=${books.must}`));
  await expect(page).toHaveURL(/period=last-month/);
  await expect(page).toHaveURL(new RegExp(`in=${books.uah}`));
  await expect(page.locator('main')).toContainText(/20\s?000,00\s?₴/);
  await expect(page.locator('main')).not.toContainText(/21\s?000,00/);
});
