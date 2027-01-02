import { type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createAsset,
  createFolder,
  createIncome,
  createSpending,
  filterChips,
  filterSheet,
  openFilterSection,
  registerWithWallet,
  seedBooks,
  tickFilter,
} from './helpers';

const titles = (page: Page) => page.locator('main .row-title');

/** The middle of the month before this one, as an instant. */
function lastMonth(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 12)).toISOString();
}

/** MonoBank cards, another bank, and electronics bought from both. */
async function seedElectronics(page: Page) {
  const uah = await createAsset(page, { type: 'Fiat', ticker: 'UAH', name: 'Гривня', symbol: '₴' });
  const folder = await createFolder(page, 'MonoBank');
  const black = await createAccount(page, {
    name: 'Mono Black',
    folder,
    supportedAssets: [uah],
  });
  const white = await createAccount(page, { name: 'Mono White', folder, supportedAssets: [uah] });
  const privat = await createAccount(page, { name: 'Privat', supportedAssets: [uah] });
  const electronics = await createAccount(page, { name: 'Електроніка', type: 'Expense' });
  const groceries = await createAccount(page, { name: 'Продукти', type: 'Expense' });
  const spend = (
    account: string,
    category: string,
    amount: string,
    description: string,
    at: string,
  ) =>
    createSpending(page, {
      account,
      category,
      asset: uah,
      amount,
      description,
      datetime: `2026-11-${at}T10:00:00Z`,
    });
  await spend(black, electronics, '32000', 'Ноутбук', '10');
  await spend(privat, electronics, '1500', 'Навушники', '11');
  await spend(white, groceries, '300', 'Сільпо', '12');
  await spend(white, electronics, '400', 'Чохол', '13');
  return { uah, folder, black, white, privat, electronics, groceries };
}

test.describe('on a wide screen', () => {
  test.beforeEach(({ browserName: _browser }, testInfo) => {
    test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
  });

  test('Electronics from the Mono cards: a folder and a category at 2000 px', async ({ page }) => {
    await registerWithWallet(page);
    const b = await seedElectronics(page);
    await page.setViewportSize({ width: 2000, height: 1000 });
    await page.goto('/entries');
    await expect(titles(page)).toHaveText(['Чохол', 'Сільпо', 'Навушники', 'Ноутбук']);

    const panel = page.locator('main .has-filter-column .filter-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByRole('button', { name: 'Фільтри', exact: true })).toHaveCount(0);
    expect(await panel.evaluate((e) => Math.round(e.getBoundingClientRect().width))).toBe(272);

    await openFilterSection(panel, 'Рахунки');
    await tickFilter(panel, page, 'MonoBank');
    await openFilterSection(panel, 'Категорії');
    await tickFilter(panel, page, 'Електроніка');

    await expect(titles(page)).toHaveText(['Чохол', 'Ноутбук']);
    await expect(filterChips(page)).toHaveText([/Рахунки:\s*MonoBank/, /Категорія:\s*Електроніка/]);
    await expect(page).toHaveURL(new RegExp(`folder=${b.folder}`));
    await expect(page).toHaveURL(new RegExp(`category=${b.electronics}`));
    await expect(panel.locator('.check-row.is-inherited')).toHaveCount(2);
  });

  test('Filters on a laptop: no column, a side sheet that Esc closes and gives focus back', async ({
    page,
  }) => {
    await registerWithWallet(page);
    await seedElectronics(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/entries');
    await expect(titles(page)).toHaveCount(4);
    await expect(page.locator('main .has-filter-column')).toHaveCount(0);

    const button = page.getByRole('button', { name: 'Фільтри', exact: true });
    await button.click();
    await expect(filterSheet(page)).toBeVisible();
    const box = await filterSheet(page).boundingBox();
    expect(Math.round(box?.x ?? -1)).toBe(0);
    expect(Math.round(box?.width ?? 0)).toBe(360);
    await expect
      .poll(() => filterSheet(page).evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);

    await page.keyboard.press('Escape');
    await expect(filterSheet(page)).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test('Filters on the phone: a bottom sheet, «Готово» and the count on «Фільтри»', async ({
    page,
  }) => {
    await registerWithWallet(page);
    const b = await seedElectronics(page);
    await createSpending(page, {
      account: b.black,
      category: b.groceries,
      asset: b.uah,
      amount: '55',
      description: 'Свіжа кава',
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/entries');
    await expect(titles(page)).toHaveCount(5);

    await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
    await expect(filterSheet(page)).toBeVisible();
    const box = await filterSheet(page).boundingBox();
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(812);
    expect(Math.round(box?.width ?? 0)).toBe(375);
    await filterSheet(page).getByRole('button', { name: 'Цей місяць' }).click();
    await filterSheet(page).getByRole('button', { name: 'Готово' }).click();

    await expect(filterSheet(page)).toHaveCount(0);
    await expect(titles(page)).toHaveText(['Свіжа кава']);
    await expect(page).toHaveURL(/period=this-month/);
    await expect(page.locator('main .filters-badge')).toHaveText('1');
  });
});

test('the arrow of a filter section stands at the end and turns when the section is folded', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedElectronics(page);
  await page.goto('/entries');
  await expect(titles(page)).toHaveCount(4);
  const toggle = page.getByRole('button', { name: 'Фільтри', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  const head = page.locator('.filter-section-head').filter({ hasText: 'Категорії' });
  const arrow = head.locator('svg');
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(arrow).toHaveCSS('transform', /^matrix\((?!1,)/);
  const [outer, inner] = [(await head.boundingBox())!, (await arrow.boundingBox())!];
  expect(outer.x + outer.width - (inner.x + inner.width)).toBeLessThanOrEqual(4);
  await head.click();
  await expect(arrow).toHaveCSS('transform', 'none');
});

test('Filtered link survives reload', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const entry = (description: string, datetime: string, tags: { key: string; value: string }[]) =>
    page.request.post('/api/entries', {
      data: {
        datetime,
        description,
        kind: null,
        tags,
        postings: [
          { account: b.monoBlack, asset: b.uah, amount: '-100', subject: null, tags: [] },
          { account: b.groceries, asset: b.uah, amount: '100', subject: null, tags: [] },
        ],
      },
    });
  const lviv = [{ key: 'trip', value: 'lviv' }];
  for (const [description, at, tags] of [
    ['Львів', lastMonth(), lviv],
    ['Без тегу', lastMonth(), []],
    ['Цього місяця', new Date().toISOString(), lviv],
  ] as const)
    expect((await entry(description, at, [...tags])).status()).toBe(201);

  const address = `/entries?period=last-month&category=${b.groceries}&tag=trip=lviv`;
  await page.goto(address);
  const check = async () => {
    await expect(titles(page)).toHaveText(['Львів']);
    await expect(filterChips(page)).toHaveText([
      /Період:\s*Минулий місяць/,
      /Категорія:\s*Продукти/,
      /Тег:\s*trip=lviv/,
    ]);
  };
  await check();
  await page.reload();
  await check();
  await expect(page).toHaveURL(/period=last-month/);
});

test('Invalid value in the address', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '10',
    description: 'Витрата',
  });
  await createIncome(page, {
    account: b.monoBlack,
    category: b.salary,
    asset: b.uah,
    amount: '20',
    description: 'Дохід',
  });
  await page.goto('/entries?period=next-decade&kind=Spending');
  await expect(page).toHaveURL(/\/entries\?kind=Spending$/);
  await expect(titles(page)).toHaveText(['Витрата']);
  await expect(filterChips(page)).toHaveText([/Тип:\s*Витрата/]);
});

test('Filtered list with no match', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '10',
    description: 'Сільпо',
  });
  await page.goto('/entries?tag=trip=nowhere');
  await expect(
    page.getByRole('heading', { name: 'Немає операцій за цими фільтрами' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Скинути фільтри' }).click();
  await expect(page).toHaveURL(/\/entries$/);
  await expect(titles(page)).toHaveText(['Сільпо']);
  await expect(filterChips(page)).toHaveCount(0);
});

test('Register of Mono Black filtered by category', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedElectronics(page);
  await page.goto(`/accounts/${b.black}`);
  const rows = page.locator('main .card.list .row-title');
  await createSpending(page, {
    account: b.black,
    category: b.groceries,
    asset: b.uah,
    amount: '800',
    description: 'Продукти',
    datetime: '2026-11-14T10:00:00Z',
  });
  await page.reload();
  await expect(rows).toHaveText(['Продукти', 'Ноутбук']);

  await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
  await openFilterSection(filterSheet(page), 'Категорії');
  await tickFilter(filterSheet(page), page, 'Електроніка');
  await filterSheet(page).getByRole('button', { name: 'Готово' }).click();

  await expect(rows).toHaveText(['Ноутбук']);
  await expect(filterChips(page)).toHaveText([/Категорія:\s*Електроніка/]);
  await expect(page.locator('main .card.list .row-balance')).toContainText('32');
  await expect(page).toHaveURL(new RegExp(`/accounts/${b.black}\\?category=${b.electronics}$`));

  await page.getByRole('button', { name: /^Фільтри/ }).click();
  await filterSheet(page).getByRole('button', { name: 'Скинути', exact: true }).click();
  await filterSheet(page).getByRole('button', { name: 'Готово' }).click();
  await expect(rows).toHaveText(['Продукти', 'Ноутбук']);
});

test('a register filter with no match says so and resets', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedElectronics(page);
  await page.goto(`/accounts/${b.black}?category=${b.groceries}`);
  await expect(page.getByRole('heading', { name: 'Немає рухів за цими фільтрами' })).toBeVisible();
  await page.getByRole('button', { name: 'Скинути фільтри' }).click();
  await expect(page).toHaveURL(new RegExp(`/accounts/${b.black}$`));
  await expect(page.locator('main .card.list .row-title')).toHaveText(['Ноутбук']);
});
