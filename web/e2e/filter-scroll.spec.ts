import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createAsset,
  createFolder,
  createGlobalAsset,
  createSpending,
  filterChips,
  filterSheet,
  makeAdmin,
  openFilterSection,
  registerWithWallet,
  tickFilter,
  uniqueSuffix,
} from './helpers';

const area = (page: Page) => page.locator('main.scroll-area');
const column = (page: Page) => page.locator('main .has-filter-column .filter-panel');
const top = (region: Locator) => region.evaluate((e) => Math.round(e.scrollTop));
const scrollTo = (region: Locator, y: number) => region.evaluate((e, y) => e.scrollTo(0, y), y);
const number = (i: number) => String(i).padStart(2, '0');

/** Sixty accounts in folders and thirty entries: both are longer than any window here. Two entries are of «Рахунок 40». */
async function seedLong(page: Page): Promise<void> {
  const uah = await createAsset(page, { type: 'Fiat', ticker: 'UAH', name: 'Гривня', symbol: '₴' });
  const category = await createAccount(page, { name: 'Продукти', type: 'Expense' });
  const accounts: string[] = [];
  for (let f = 0; f < 6; f++) {
    const folder = await createFolder(page, `Тека ${f + 1}`);
    for (let i = 1; i <= 10; i++)
      accounts.push(
        await createAccount(page, {
          name: `Рахунок ${number(f * 10 + i)}`,
          folder,
          supportedAssets: [uah],
        }),
      );
  }
  for (let i = 1; i <= 30; i++)
    await createSpending(page, {
      account: accounts[i <= 2 ? 39 : 0]!,
      category,
      asset: uah,
      amount: `${i}`,
      description: `Покупка ${number(i)}`,
      datetime: `2026-11-${number(i)}T10:00:00Z`,
    });
}

/** The application fills the window, and the document has nothing to scroll. */
async function fillsWindow(page: Page): Promise<void> {
  const at = await page.evaluate(() => {
    const app = document.querySelector('.app')!.getBoundingClientRect();
    const root = document.documentElement;
    return {
      top: app.top,
      below: innerHeight - app.bottom,
      hidden: root.scrollHeight - root.clientHeight,
      moved: root.scrollTop + document.body.scrollTop,
    };
  });
  expect(at).toEqual({ top: 0, below: 0, hidden: 0, moved: 0 });
}

/** How far the column is from the upper and the lower edge of the scroll area. */
async function margins(page: Page): Promise<{ above: number; below: number }> {
  const [c, a] = [(await column(page).boundingBox())!, (await area(page).boundingBox())!];
  return { above: Math.round(c.y - a.y), below: Math.round(a.y + a.height - c.y - c.height) };
}

async function wheelOver(page: Page, region: Locator, by: number): Promise<void> {
  const box = (await region.boundingBox())!;
  await page.mouse.move(box.x + 120, Math.max(box.y, 80) + 200);
  await page.mouse.wheel(0, by);
  // the wheel is asynchronous: the next frames show what moved
  await page.waitForTimeout(200);
}

test.describe('the filter column on a wide screen', () => {
  test.beforeEach(({ browserName: _browser }, testInfo) => {
    test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
  });

  async function openEntries(page: Page, height: number): Promise<void> {
    await registerWithWallet(page);
    await seedLong(page);
    await page.setViewportSize({ width: 2000, height });
    await page.goto('/entries');
    await openFilterSection(column(page), 'Рахунки');
    await expect(column(page).locator('.check-row')).toHaveCount(66);
  }

  test('a filter ticked far down the page never moves the application', async ({ page }) => {
    await openEntries(page, 1300);
    await fillsWindow(page);
    await scrollTo(area(page), 600);
    const row = column(page).locator('.check-row').filter({ hasText: 'Рахунок 40' });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await expect(filterChips(page)).toHaveText([/Рахунок:\s*Рахунок 40/]);
    await fillsWindow(page);
  });

  for (const height of [1300, 600]) {
    test(`the column and the list scroll independently, ${height} px high`, async ({ page }) => {
      await openEntries(page, height);
      expect(await margins(page)).toEqual({ above: 32, below: 32 });

      await wheelOver(page, page.locator('main .list-area'), 99_999);
      const end = await area(page).evaluate((e) => e.scrollHeight - e.clientHeight);
      expect(end).toBeGreaterThan(500);
      await expect.poll(() => top(area(page))).toBe(Math.round(end));
      expect(await top(column(page))).toBe(0);
      expect(await margins(page)).toEqual({ above: 32, below: 32 });

      await scrollTo(area(page), 300);
      // a synthetic wheel stays with its first scroller, so the rule that keeps a real one in the column is read as well
      await expect(column(page)).toHaveCSS('overscroll-behavior-y', 'contain');
      await wheelOver(page, column(page), 99_999);
      await wheelOver(page, column(page), 500);
      await expect(column(page).getByRole('button', { name: 'Сума' })).toBeInViewport();
      await expect(column(page).getByRole('heading', { name: 'Фільтри' })).toBeInViewport();
      expect(await top(area(page))).toBe(300);
      await wheelOver(page, column(page), -99_999);
      await wheelOver(page, column(page), -200);
      await expect.poll(() => top(column(page))).toBe(0);
      expect(await top(area(page))).toBe(300);
    });
  }

  test('over a column that fits the wheel scrolls the list', async ({ page }) => {
    await openEntries(page, 1300);
    await column(page).locator('.filter-section-head').filter({ hasText: 'Рахунки' }).click();
    await expect(column(page).locator('.check-row')).toHaveCount(0);
    await expect(column(page)).not.toHaveClass(/is-scrolling/);
    await wheelOver(page, column(page), 400);
    await expect.poll(() => top(area(page))).toBe(400);
  });

  test('a long name wraps and the column does not scroll sideways', async ({ page }) => {
    await registerWithWallet(page);
    await seedLong(page);
    await createAccount(page, { name: 'Облігації_ZZ0000000000_довгострокові_приклад' });
    await page.setViewportSize({ width: 2000, height: 700 });
    await page.goto('/entries?tag=trip=довга-вигадана-назва-подорожі-без-пробілів');
    await openFilterSection(column(page), 'Рахунки');
    await openFilterSection(column(page), 'Теги');
    await expect(column(page).getByText('Облігації_ZZ')).toBeAttached();
    await expect(column(page).locator('.filter-chosen .filter-chip')).toBeAttached();
    expect(await column(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
    const outside = await column(page).evaluate((panel) => {
      const edge = panel.querySelector('.filter-section')!.getBoundingClientRect().right;
      const names = panel.querySelectorAll('.check-row > span, .filter-chosen .filter-chip');
      return [...names]
        .filter((e) => e.getBoundingClientRect().right > edge + 1)
        .map((e) => e.textContent);
    });
    expect(outside).toEqual([]);
  });

  test('a changed filter shows its result from the start and keeps the column', async ({
    page,
  }) => {
    await openEntries(page, 700);
    await scrollTo(area(page), 800);
    const row = column(page).locator('.check-row').filter({ hasText: 'Рахунок 01' });
    await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await scrollTo(area(page), 800);
    const before = { column: await top(column(page)), y: (await row.boundingBox())!.y };
    await row.click();
    await expect(filterChips(page)).toHaveCount(1);
    await expect(page.locator('main .row-title')).toHaveCount(28);
    expect(await top(area(page))).toBe(0);
    await expect(filterChips(page).first()).toBeInViewport();
    expect(await top(column(page))).toBe(before.column);
    expect((await row.boundingBox())!.y).toBe(before.y);
  });

  test('a short list beside a long column: only the column scrolls', async ({ page }) => {
    await openEntries(page, 700);
    await tickFilter(column(page), page, 'Рахунок 40');
    await expect(page.locator('main .row-title')).toHaveText(['Покупка 02', 'Покупка 01']);
    expect(await area(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBe(0);
    await wheelOver(page, column(page), 99_999);
    await expect(column(page).getByRole('button', { name: 'Сума' })).toBeInViewport();
  });

  for (const height of [600, 800])
    test(`by the keyboard the focused control is never under the head of the column, ${height} px high`, async ({
      page,
    }) => {
      await openEntries(page, height);
      const covered = () =>
        column(page).evaluate((panel) => {
          const focused = document.activeElement!;
          const shown = (focused.closest('.check-row') ?? focused).getBoundingClientRect();
          const head = panel.querySelector('.filter-panel-head')!.getBoundingClientRect();
          const box = panel.getBoundingClientRect();
          return !panel.contains(focused)
            ? 'outside'
            : shown.top < head.bottom - 1 || shown.bottom > box.bottom + 1
              ? focused.parentElement!.textContent
              : null;
        });
      await column(page).getByLabel('Рахунок 30').focus();
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab');
        expect(await covered()).toBeNull();
      }
      for (let i = 0; i < 45; i++) {
        await page.keyboard.press('Shift+Tab');
        expect(await covered()).toBeNull();
      }
      await fillsWindow(page);
    });

  for (const path of ['/analytics', '/analytics/net-worth']) {
    test(`tabs above the column on ${path}: its lower edge stays in the window`, async ({
      page,
    }) => {
      await registerWithWallet(page);
      await seedLong(page);
      await page.setViewportSize({ width: 2000, height: 600 });
      await page.goto(`${path}?period=all`);
      await openFilterSection(column(page), 'Рахунки');
      await expect(column(page).locator('.check-row').first()).toBeVisible();
      expect((await margins(page)).below).toBe(32);
      await scrollTo(area(page), 99_999);
      const after = await margins(page);
      expect(after.above).toBeGreaterThanOrEqual(32);
      expect(after.below).toBeGreaterThanOrEqual(32);
      await fillsWindow(page);
    });
  }

  test('the same column on the market prices', async ({ page }) => {
    const username = await registerWithWallet(page);
    makeAdmin(username);
    await page.reload();
    const u = uniqueSuffix();
    for (let i = 0; i < 20; i++)
      await createGlobalAsset(page, {
        type: 'Fiat',
        ticker: `T${i}-${u}`,
        name: `Монета ${i} ${u}`,
      });
    await page.setViewportSize({ width: 2000, height: 600 });
    await page.goto('/admin/prices');
    await openFilterSection(column(page), 'З активів');
    await expect(column(page).locator('.check-row').nth(19)).toBeAttached();
    expect(await margins(page)).toEqual({ above: 32, below: 32 });
    const row = column(page).locator('.check-row').nth(19);
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await expect(filterChips(page)).toHaveCount(1);
    await fillsWindow(page);
  });
});

test('a filter ticked at the end of a sheet moves neither the sheet nor the application', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLong(page);
  await page.goto('/entries');
  await expect(page.locator('main .row-title').first()).toBeVisible();
  await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
  await openFilterSection(filterSheet(page), 'Рахунки');
  const before = (await filterSheet(page).boundingBox())!;
  const sections = filterSheet(page).locator('.filter-sheet-scroll');
  const row = filterSheet(page).locator('.check-row').filter({ hasText: 'Рахунок 60' });
  await row.scrollIntoViewIfNeeded();
  const at = await top(sections);
  expect(at).toBeGreaterThan(500);
  await row.click();
  await expect(row.locator('.checkbox')).toHaveClass(/\bon\b/);
  await fillsWindow(page);
  expect(await filterSheet(page).boundingBox()).toEqual(before);
  expect(await top(sections)).toBe(at);
});
