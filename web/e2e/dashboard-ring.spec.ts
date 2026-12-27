import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createFolder,
  createSpending,
  registerWithWallet,
  seedBooks,
} from './helpers';

const card = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

const top = (title: string, more: object = {}, width = 6) => ({
  title,
  width,
  height: 4,
  content: {
    type: 'TopCategories',
    filter: {
      period: 'this-month',
      account: [],
      kind: [],
      category: [],
      asset: [],
      subject: [],
      folder: [],
      tag: [],
    },
    side: 'Expenses',
    groupBy: 'Folders',
    limit: 10,
    ...more,
  },
});

async function dashboard(page: Page, cards: object[]): Promise<void> {
  const response = await page.request.post('/api/dashboards', { data: { name: 'Огляд', cards } });
  expect(response.ok()).toBe(true);
}

/** Spending of this month: Їжа (Продукти 4 000 and Кафе 1 000) and ten categories outside folders, 1 000 to 100. */
async function spendings(page: Page): Promise<void> {
  const books = await seedBooks(page, 2);
  const food = await createFolder(page, 'Їжа', undefined, 'Expense');
  const groceries = await createAccount(page, {
    name: 'Супермаркет',
    type: 'Expense',
    folder: food,
  });
  const cafe = await createAccount(page, { name: 'Кафе', type: 'Expense', folder: food });
  const spend = (category: string, amount: string, description: string) =>
    createSpending(page, {
      account: books.monoBlack,
      category,
      asset: books.uah,
      amount,
      description,
    });
  await spend(groceries, '4000', 'Кошик');
  await spend(cafe, '1000', 'Обід');
  for (let i = 1; i <= 10; i++) {
    const other = await createAccount(page, { name: `Категорія ${i}`, type: 'Expense' });
    await spend(other, String(1100 - 100 * i), `Покупка ${i}`);
  }
}

const fits = async (of: Locator) => {
  const over = await of.evaluate((el) => {
    const body = el.querySelector('.dash-card-body') ?? el;
    const page = document.documentElement;
    return [body.scrollWidth - body.clientWidth, page.scrollWidth - page.clientWidth];
  });
  expect(Math.max(...over)).toBeLessThanOrEqual(0);
};

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
  await spendings(page);
});

test('From a list to a ring: 8 folders of 10 and «Решта», shown again after a reload', async ({
  page,
}) => {
  await dashboard(page, [top('Топ')]);
  await page.goto('/home');
  await expect(card(page, 'Топ').locator('.dash-top li')).toHaveCount(11);
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Дії з карткою «Топ»' }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('radio', { name: 'Кругова діаграма', exact: true }).click();
  await expect(editor.locator('#card-limit')).toHaveValue('8');
  await expect(editor.locator('#card-limit option')).toHaveCount(6);
  await expect(editor.locator('.dash-preview .ring-slice')).toHaveCount(9);
  await expect(editor.locator('.dash-preview a')).toHaveCount(0);
  await fits(editor);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const ring = card(page, 'Топ');
  await expect(ring.locator('.ring-slice')).toHaveCount(9);
  await expect(ring.locator('.ring-middle')).toHaveText(/10\s?500,00\s?₴\s*Витрати/);
  await expect(ring.locator('.dash-top li').first()).toContainText(/Їжа\s*5\s?000,00\s?₴\s*48\s?%/);
  await expect(ring.locator('.dash-top li').last()).toContainText('Решта: 3 позиції');
  await fits(ring);
});

test('From a slice to the entries: a row by the keyboard and its slice mark each other and open the same', async ({
  page,
}) => {
  await dashboard(page, [top('Кільце', { view: 'Pie', limit: 3 })]);
  await page.goto('/home');
  const ring = card(page, 'Кільце');
  const middle = ring.locator('.ring-middle');
  const food = ring.getByRole('link', { name: 'Їжа' });
  await food.focus();
  await expect(middle).toHaveText(/48\s?%\s*Їжа/);
  await expect(ring.locator('.ring-slice.is-marked')).toHaveCount(1);
  await expect(ring.locator('.ring-slice').first()).toHaveClass(/is-marked/);
  await page.keyboard.press('Tab');
  await expect(middle).toHaveText(/10\s?%\s*Категорія 1/);
  await food.blur();
  const href = await food.getAttribute('href');

  // The first slice, 48 %, is the right half of the ring.
  const box = (await ring.locator('.ring').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.915, box.y + box.height / 2);
  await expect(page).toHaveURL((url) => url.pathname + url.search === href);
  await expect(page.locator('main .row-title')).toHaveCount(2);
  await expect(page.locator('main .row-title').filter({ hasText: 'Кошик' })).toHaveCount(1);
  await expect(page.locator('main .row-title').filter({ hasText: 'Обід' })).toHaveCount(1);
});

test('a ring fits the narrowest card, and every width of the grid', async ({ page }) => {
  const widths = [3, 4, 6, 8, 12];
  await dashboard(
    page,
    widths.map((w) => top(`Ширина ${w}`, { view: 'Pie', limit: 8 }, w)),
  );
  await page.goto('/home');
  for (const w of widths) {
    const ring = card(page, `Ширина ${w}`);
    await ring.scrollIntoViewIfNeeded();
    await expect(ring.locator('.ring-slice')).toHaveCount(9);
    await fits(ring);
    const inside = await ring.locator('.ring').evaluate((el) => {
      const hole = el.clientWidth * 0.68;
      const total = el.querySelector('.ring-middle b')!.getBoundingClientRect();
      return total.width <= hole && Math.abs(el.clientWidth - el.clientHeight) <= 1;
    });
    expect(inside).toBe(true);
  }
});

test('From one ring to two: chosen in the editor, saved and shown again after a reload', async ({
  page,
}) => {
  await dashboard(page, [top('Топ', { view: 'Pie', limit: 3 })]);
  await page.goto('/home');
  await page.getByRole('button', { name: 'Дії з дашбордом «Огляд»' }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Дії з карткою «Топ»' }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  const editor = page.getByRole('dialog');
  await editor
    .getByLabel('Групувати', { exact: true })
    .selectOption({ label: 'За папками й категоріями' });
  await expect(editor.locator('.dash-preview .ring.is-double')).toHaveCount(1);
  await expect(editor.locator('.dash-preview a')).toHaveCount(0);
  await fits(editor);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const rings = card(page, 'Топ');
  const rows = rings.locator('.alloc-row');
  await expect(rows).toHaveCount(6);
  await expect(rings.locator('.dash-asset')).toHaveText(/Витрати\s*10\s?500,00\s?₴/);
  await expect(rows.nth(0)).toContainText(/Їжа\s*5\s?000,00\s?₴\s*48\s?%/);
  await expect(rows.nth(1)).toContainText(/Супермаркет\s*4\s?000,00\s?₴\s*38\s?%/);
  await expect(rows.nth(5)).toContainText('Решта: 8 позицій');
  await fits(rings);
});

test('Marking a folder by the keyboard, and from the legend of the rings to the entries', async ({
  page,
}) => {
  await dashboard(page, [
    top('Кільця', { view: 'Pie', groupBy: 'FoldersAndCategories', limit: 3 }),
  ]);
  await page.goto('/home');
  const rings = card(page, 'Кільця');
  const middle = rings.locator('.ring-middle');
  await rings.getByRole('link', { name: 'Їжа' }).focus();
  await expect(middle).toHaveText(/48\s?%\s*Їжа/);
  await expect(rings.locator('.ring-slice.is-marked')).toHaveCount(3);
  await page.keyboard.press('Tab');
  await expect(middle).toHaveText(/38\s?%\s*Супермаркет/);
  await expect(rings.locator('.ring-slice.is-marked')).toHaveCount(2);

  const titles = page.locator('main .row-title');
  await rings.getByRole('link', { name: 'Їжа' }).click();
  await expect(titles).toHaveCount(2);
  await page.goBack();
  await rings.getByRole('link', { name: 'Кафе', exact: true }).click();
  await expect(titles).toHaveCount(1);
  await expect(titles).toContainText('Обід');
});

test('two rings fit every width of the grid', async ({ page }) => {
  const widths = [3, 4, 6, 8, 12];
  await dashboard(
    page,
    widths.map((w) =>
      top(`Ширина ${w}`, { view: 'Pie', groupBy: 'FoldersAndCategories', limit: 8 }, w),
    ),
  );
  await page.goto('/home');
  for (const w of widths) {
    const rings = card(page, `Ширина ${w}`);
    await rings.scrollIntoViewIfNeeded();
    await expect(rings.locator('.ring.is-double')).toHaveCount(1);
    await fits(rings);
  }
});
