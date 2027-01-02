import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createDashboard,
  createFolder,
  createSpending,
  dashCard,
  fitsCard,
  registerWithWallet,
  seedBooks,
} from './helpers';

const top = (title: string, more: object = {}, width = 6, height = 4) => ({
  title,
  width,
  height,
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

/** Spending of this month: Їжа (Продукти 4 000 and Кафе 1 000) and ten categories outside folders, 1 000 to 100. */
async function spendings(page: Page) {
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
  return { books, cafe, groceries };
}

let shop: Awaited<ReturnType<typeof spendings>>;

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
  shop = await spendings(page);
});

test('From a list to a ring: 8 folders of 10 and «Решта», shown again after a reload', async ({
  page,
}) => {
  await createDashboard(page, 'Огляд', [top('Топ')]);
  await page.goto('/home');
  await expect(dashCard(page, 'Топ').locator('.dash-top li')).toHaveCount(11);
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
  await fitsCard(editor);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const ring = dashCard(page, 'Топ');
  await expect(ring.locator('.ring-slice')).toHaveCount(9);
  await expect(ring.locator('.ring-middle')).toHaveText(/10\s?500,00\s?₴\s*Витрати/);
  await expect(ring.locator('.dash-top li').first()).toContainText(/Їжа\s*5\s?000,00\s?₴\s*48\s?%/);
  await expect(ring.locator('.dash-top li').last()).toContainText('Решта: 3 позиції');
  await fitsCard(ring);
});

test('From a slice to the entries: a row by the keyboard and its slice mark each other and open the same', async ({
  page,
}) => {
  await createDashboard(page, 'Огляд', [top('Кільце', { view: 'Pie', limit: 3 })]);
  await page.goto('/home');
  const ring = dashCard(page, 'Кільце');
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
  await createDashboard(
    page,
    'Огляд',
    widths.map((w) => top(`Ширина ${w}`, { view: 'Pie', limit: 8 }, w)),
  );
  await page.goto('/home');
  for (const w of widths) {
    const ring = dashCard(page, `Ширина ${w}`);
    await ring.scrollIntoViewIfNeeded();
    await expect(ring.locator('.ring-slice')).toHaveCount(9);
    await fitsCard(ring);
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
  await createDashboard(page, 'Огляд', [top('Топ', { view: 'Pie', limit: 3 })]);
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
  await fitsCard(editor);
  await editor.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);

  await page.reload();
  const rings = dashCard(page, 'Топ');
  const rows = rings.locator('.alloc-row');
  await expect(rows).toHaveCount(6);
  await expect(rings.locator('.dash-asset')).toHaveText(/Витрати\s*10\s?500,00\s?₴/);
  await expect(rows.nth(0)).toContainText(/Їжа\s*5\s?000,00\s?₴\s*48\s?%/);
  await expect(rows.nth(1)).toContainText(/Супермаркет\s*4\s?000,00\s?₴\s*38\s?%/);
  await expect(rows.nth(5)).toContainText('Решта: 8 позицій');
  await fitsCard(rings);
});

test('Marking a folder by the keyboard, and from the legend of the rings to the entries', async ({
  page,
}) => {
  await createDashboard(page, 'Огляд', [
    top('Кільця', { view: 'Pie', groupBy: 'FoldersAndCategories', limit: 3 }),
  ]);
  await page.goto('/home');
  const rings = dashCard(page, 'Кільця');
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
  await createDashboard(
    page,
    'Огляд',
    widths.map((w) =>
      top(`Ширина ${w}`, { view: 'Pie', groupBy: 'FoldersAndCategories', limit: 8 }, w),
    ),
  );
  await page.goto('/home');
  for (const w of widths) {
    const rings = dashCard(page, `Ширина ${w}`);
    await rings.scrollIntoViewIfNeeded();
    await expect(rings.locator('.ring.is-double')).toHaveCount(1);
    await fitsCard(rings);
  }
});

/** How far from the top of the page the head of the card is. */
const head = (of: Locator) =>
  of
    .locator('.dash-period, .dash-links')
    .evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));

/** How far from the top of the card its diagrams are, and whether each is seen whole in the scrolling region. */
const rings = (of: Locator) =>
  of.evaluate((el) => {
    const region = el.querySelector('.dash-scroll')!.getBoundingClientRect();
    return [...el.querySelectorAll('.ring')].map((ring) => {
      const box = ring.getBoundingClientRect();
      return {
        top: Math.round(box.top - el.getBoundingClientRect().top),
        whole: box.top >= region.top && box.bottom <= region.bottom,
      };
    });
  });

test('Beside its rows a ring stays while they scroll, by the wheel and by the keyboard', async ({
  page,
}, { project }) => {
  test.skip(project.name === 'phone', 'on a phone a card is as tall as its content');
  await createDashboard(page, 'Огляд', [
    top('Одне', { view: 'Pie', groupBy: 'Folders', limit: 8 }, 6, 3),
    top('Два', { view: 'Pie', groupBy: 'FoldersAndCategories', limit: 8 }, 6, 3),
  ]);
  await page.goto('/home');
  for (const title of ['Одне', 'Два']) {
    const shown = dashCard(page, title);
    const region = shown.getByRole('group', { name: title, exact: true });
    // The keys scroll smoothly; the next one waits for the end of it.
    const left = () =>
      region.evaluate((el) => ({
        above: Math.round(el.scrollTop),
        below: Math.max(0, Math.floor(el.scrollHeight - el.clientHeight - el.scrollTop)),
      }));
    const last = region.getByText(/^\s*Решта/).last();
    await expect(shown.locator('.ring')).toBeVisible();
    await shown.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(last).not.toBeInViewport();
    const before = await rings(shown);
    const headBefore = await head(shown);
    expect(headBefore).toHaveLength(2);
    expect(before).toEqual([{ top: expect.any(Number), whole: true }]);

    await region.focus();
    await page.keyboard.press('End');
    await expect.poll(async () => (await left()).below).toBe(0);
    await expect(last).toBeInViewport();
    expect(await rings(shown)).toEqual(before);
    expect(await head(shown)).toEqual(headBefore);
    await page.keyboard.press('Home');
    await expect.poll(async () => (await left()).above).toBe(0);
    await expect(last).not.toBeInViewport();

    await shown.locator('.ring').hover();
    await page.mouse.wheel(0, 2000);
    await expect(last).toBeInViewport();
    expect(await rings(shown)).toEqual(before);
    expect(await head(shown)).toEqual(headBefore);
    await expect(shown.locator('[tabindex="0"]')).toHaveCount(1);
  }
});

test('The rings of an asset give way to those of the next one', async ({ page }, { project }) => {
  test.skip(project.name === 'phone', 'on a phone a card is as tall as its content');
  const { books, cafe, groceries } = shop;
  for (const [category, amount] of [
    [cafe, '30'],
    [groceries, '20'],
  ] as const)
    await createSpending(page, {
      account: books.monoBlack,
      category,
      asset: books.usd,
      amount,
      description: 'У відпустці',
    });
  await createDashboard(page, 'Огляд', [
    top('Валюти', { view: 'Pie', groupBy: 'FoldersAndCategories', limit: 8 }),
  ]);
  await page.goto('/home');
  const shown = dashCard(page, 'Валюти');
  await expect(shown.locator('.ring')).toHaveCount(2);
  await shown.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const [first, second] = await rings(shown);
  expect(first!.whole).toBe(true);
  expect(second!.whole).toBe(false);
  await shown.getByRole('group', { name: 'Валюти', exact: true }).focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await rings(shown))[1]!.whole).toBe(true);
  expect((await rings(shown))[0]!.top).toBeLessThan(first!.top);
});

test('With the rows under it, or in the lowest card, a ring scrolls away with the card', async ({
  page,
}, { project }) => {
  const pie = { view: 'Pie', limit: 8 };
  await createDashboard(page, 'Огляд', [top('Вузька', pie, 3), top('Низька', pie, 6, 2)]);
  await page.goto('/home');
  for (const title of ['Вузька', 'Низька']) {
    const shown = dashCard(page, title);
    await expect(shown.locator('.ring-slice')).toHaveCount(9);
    await expect(shown.getByRole('group')).toHaveCount(0);
    const scrolls = await shown.locator('.dash-card-body').evaluate((body) => {
      body.scrollTop = 9999;
      return body.scrollTop > 0;
    });
    // On a tablet a card of width 3 takes half the row, still with the rows under the ring.
    expect(scrolls).toBe(project.name !== 'phone');
  }
});
