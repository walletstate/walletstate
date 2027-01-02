import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  bondTickers,
  monoBlackName,
  monoUsdName,
  registerWithWallet,
  savingsName,
  seedRealBooks,
  treeRow,
} from './helpers';

test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
});

const box = async (locator: Locator) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not shown');
  return b;
};

/** A signed-in member with the real-data books, the window `width` px wide. */
async function open(page: Page, width: number, path: string, height = 900): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(path);
}

async function setUp(page: Page) {
  await registerWithWallet(page);
  return seedRealBooks(page);
}

const accountRow = (page: Page, name: string) => treeRow(page, name);

test('a list page on a wide screen is 1440 px wide and centred, and its toolbar is as wide as the list', async ({
  page,
}) => {
  await setUp(page);
  // The loading skeleton of «Операції» is a `.card.list` too, and the filter column beside the list narrows it.
  const cards = page.locator('main .card:has(ws-tree), main .card.list:not([aria-busy])');
  for (const { path, last } of [
    { path: '/accounts', last: 'ws-tree' },
    { path: '/entries', last: 'ws-ledger-filter' },
  ]) {
    await open(page, 2000, path);
    const list = page.locator('main .page-list');
    await expect(list).toBeVisible();
    await expect(page.locator('main').locator(last)).toBeVisible();
    await expect(cards.first()).toBeVisible();
    const area = await box(page.locator('.scroll-area'));
    const b = await box(list);
    expect(Math.round(b.width)).toBe(1440);
    const left = b.x - area.x;
    const right = area.x + area.width - (b.x + b.width);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(10);
    const toolbar = await box(page.locator('main .toolbar').first());
    const card = await box(cards.first());
    expect(Math.abs(toolbar.width - card.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(toolbar.x - card.x)).toBeLessThanOrEqual(1);
  }
});

test('a list page on a laptop fills the content area apart from the page padding', async ({
  page,
}) => {
  await setUp(page);
  await open(page, 1280, '/assets');
  await expect(page.locator('main ws-tree .tree-item').first()).toBeVisible();
  const area = await page.locator('.scroll-area').evaluate((e) => e.clientWidth);
  const list = await box(page.locator('main .page-list'));
  expect(Math.abs(list.width - area)).toBeLessThanOrEqual(1);
  const card = await box(page.locator('main .card').filter({ has: page.locator('.tree') }));
  const padding = await page
    .locator('main .page-list')
    .evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft));
  expect(Math.abs(card.width - (area - 2 * padding))).toBeLessThanOrEqual(1);
});

test('accounts with different balances line up in one line each, and three bonds sit in the balances column', async ({
  page,
}) => {
  await setUp(page);
  await open(page, 1440, '/accounts');
  const black = accountRow(page, monoBlackName);
  const usd = accountRow(page, monoUsdName);
  const savings = accountRow(page, savingsName);
  await expect(black).toBeVisible();
  for (const row of [black, usd, savings]) expect((await box(row)).height).toBeLessThan(56);

  const blackValue = await box(black.locator('.tree-worth'));
  const usdValue = await box(usd.locator('.tree-worth'));
  expect(
    Math.abs(blackValue.x + blackValue.width - (usdValue.x + usdValue.width)),
  ).toBeLessThanOrEqual(1);
  await expect(black.locator('.tree-worth')).toContainText('−6 218,35');
  expect((await box(black.locator('.tree-worth'))).x).toBeGreaterThan(
    (await box(black.locator('.tree-label'))).x,
  );
  await expect(usd.locator('.tree-worth')).toContainText('≈');
  await expect(usd.locator('.tree-balances .tree-amt')).toHaveText([/^1\s240,75\s\$$/]);

  await expect(savings.locator('.tree-balances .tree-amt')).toHaveCount(3);
  for (const ticker of bondTickers)
    await expect(savings.locator('.tree-balances')).toContainText(ticker);
  const savingsValue = await box(savings.locator('.tree-worth'));
  await expect(savings.locator('.tree-worth')).toContainText('₴');
  expect(savingsValue.x).toBeGreaterThan(
    (await box(savings.locator('.tree-balances'))).x +
      (await box(savings.locator('.tree-balances'))).width -
      1,
  );
  const name = await box(savings.locator('.tree-label'));
  const balances = await box(savings.locator('.tree-balances'));
  expect(balances.x).toBeGreaterThan(name.x + name.width);
  const label = savings.locator('.tree-label');
  expect(await label.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
});

test('the «⋯» of a folder stands at the end of its row, in line with those of the accounts', async ({
  page,
}) => {
  await setUp(page);
  await open(page, 1440, '/accounts');
  const end = async (button: Locator) => {
    const b = await box(button);
    return b.x + b.width;
  };
  const folder = page.locator('main .tree-item[aria-expanded] .tree-action').first();
  const account = accountRow(page, monoBlackName).locator('.tree-action');
  expect(Math.abs((await end(folder)) - (await end(account)))).toBeLessThanOrEqual(1);
});

test('service tags do not push the balance away: «+N» shows the rest on hover and on focus, and filtering by a hidden tag keeps the row', async ({
  page,
}) => {
  await setUp(page);
  await open(page, 1440, '/accounts');
  const black = accountRow(page, monoBlackName);
  await expect(black).toBeVisible();
  expect((await box(black)).height).toBeLessThan(56);
  const more = black.locator('.tag-more');
  await expect(more).toHaveText(/^\s*\+\d\s*$/);
  const hidden = Number((await more.textContent())!.replace('+', ''));
  expect(hidden).toBeGreaterThan(0);
  await expect(more).toHaveAttribute('aria-label', /mono-account|owner/);
  await expect(black.locator('.tag-slot.is-hidden', { hasText: 'owner' })).toHaveCount(1);
  await expect(black.locator('.tag-slot.is-hidden', { hasText: 'owner' })).toBeHidden();
  await expect(more).toHaveAttribute('aria-label', /owner=A/);

  await more.hover();
  const pop = page.locator('.tag-pop');
  await expect(pop).toBeVisible();
  await expect(pop.locator('.tag')).toHaveCount(3);
  await expect(pop).toContainText('sample-account-0001bl');
  await page.mouse.move(5, 5);
  await expect(pop).toHaveCount(0);

  await more.focus();
  await expect(pop).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);

  await page.goto('/accounts?tag=owner=A');
  await expect(accountRow(page, monoBlackName)).toBeVisible();
  await expect(accountRow(page, savingsName)).toBeVisible();
  await expect(accountRow(page, monoUsdName)).toHaveCount(0);
});

test('rows wrap again in a narrow list, with no sideways scroll and every name readable', async ({
  page,
}) => {
  await setUp(page);
  await open(page, 1024, '/accounts');
  const savings = accountRow(page, savingsName);
  await expect(savings).toBeVisible();
  const main = await page
    .locator('main')
    .evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth }));
  expect(main.scroll).toBeLessThanOrEqual(main.client);
  const cut = await page
    .locator('main .tree-item .tree-label')
    .evaluateAll((labels) =>
      labels.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent),
    );
  expect(cut).toEqual([]);
  await expect(page.locator('main .tag-more')).toHaveCount(0);
  const label = await box(savings.locator('.tree-label'));
  const balances = await box(savings.locator('.tree-balance'));
  expect(balances.y).toBeGreaterThan(label.y + label.height - 1);
});

test('a detail page has two columns on a wide screen, and one with the facts first below 1100 px', async ({
  page,
}) => {
  const books = await setUp(page);
  await open(page, 1440, `/accounts/${books.monoBlack}`);
  const aside = page.locator('main .detail-aside');
  const content = page.locator('main .detail-main');
  await expect(content.getByRole('heading', { name: 'Рухи' })).toBeVisible();
  const a = await box(aside);
  const m = await box(content);
  expect(a.x).toBeGreaterThanOrEqual(m.x + m.width);
  expect(Math.abs(a.y - m.y)).toBeLessThanOrEqual(2);
  await expect(aside).toContainText('−6 218,35');
  for (const fact of ['Тип', 'Папка'])
    await expect(aside.locator('.stat-label', { hasText: fact })).toBeVisible();
  for (const action of ['Редагувати', 'Перемістити…', 'Архівувати'])
    await expect(aside.getByRole('button', { name: action })).toBeVisible();

  await open(page, 1100, `/accounts/${books.monoBlack}`);
  const edge = await box(page.locator('main .detail-aside'));
  const edgeMain = await box(page.locator('main .detail-main'));
  expect(edge.x).toBeGreaterThanOrEqual(edgeMain.x + edgeMain.width);
  await open(page, 1099, `/accounts/${books.monoBlack}`);
  const below = await box(page.locator('main .detail-aside'));
  const belowMain = await box(page.locator('main .detail-main'));
  expect(Math.abs(below.x - belowMain.x)).toBeLessThanOrEqual(2);

  await open(page, 1024, `/subjects/${books.subject}`);
  const facts = await box(page.locator('main .detail-aside'));
  const movements = await box(page.locator('main .detail-main'));
  expect(Math.abs(facts.x - movements.x)).toBeLessThanOrEqual(2);
  expect(facts.y + facts.height).toBeLessThanOrEqual(movements.y + 1);
});

test('the main column of a detail page takes about two thirds, whatever the facts and tables beside it need', async ({
  page,
}) => {
  const books = await setUp(page);
  const paths = [
    `/accounts/${books.monoBlack}`,
    `/assets/${books.usd}`,
    `/assets/${books.bond}`,
    `/subjects/${books.subject}`,
  ];
  for (const path of paths)
    for (const width of [1440, 1100]) {
      await open(page, width, path);
      await expect(page.locator('main .detail-main .card').first()).toBeVisible();
      await expect(async () => {
        const main = await box(page.locator('main .detail-main'));
        const aside = await box(page.locator('main .detail-aside'));
        expect(main.width / aside.width).toBeGreaterThan(1.5);
        expect(main.width / aside.width).toBeLessThan(2.1);
        expect(aside.width).toBeGreaterThanOrEqual(299);
      }).toPass({ timeout: 5000 });
    }
});

test('the headings of cards are one size on every page', async ({ page }) => {
  const books = await setUp(page);
  for (const path of ['/profile', `/subjects/${books.subject}`, `/assets/${books.usd}`]) {
    await open(page, 1440, path);
    const headings = page.locator('main .card-head').locator('h2, h3');
    await expect(headings.first()).toBeVisible();
    const sizes = await headings.evaluateAll((all) => all.map((h) => getComputedStyle(h).fontSize));
    expect(new Set(sizes)).toEqual(new Set(['15px']));
  }
});

test('the entry dialog on a phone moves only its tabs sideways, and shows the chosen one', async ({
  page,
}) => {
  await setUp(page);
  for (const width of [390, 320]) {
    await open(page, width, '/entries', 844);
    await page.locator('.fab').click();
    const dialog = page.getByRole('dialog');
    const body = dialog.locator('.modal-body');
    for (const kind of ['Витрата', 'Дохід', 'Переказ', 'Обмін', 'Розширена']) {
      const tab = dialog.getByRole('tab', { name: kind });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      const sizes = await body.evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth }));
      expect(sizes.scroll, `${kind} at ${width}`).toBeLessThanOrEqual(sizes.client);
      await expect(async () => {
        const t = await box(tab);
        const b = await box(body);
        expect(t.x).toBeGreaterThanOrEqual(b.x);
        expect(t.x + t.width).toBeLessThanOrEqual(b.x + b.width);
      }).toPass({ timeout: 2000 });
    }
    await dialog.getByRole('button', { name: 'Закрити' }).click();
  }
});

test('a form page is at most 760 px wide', async ({ page }) => {
  await setUp(page);
  await open(page, 1440, '/profile');
  await expect(page.locator('main .page-form')).toBeVisible();
  expect((await box(page.locator('main .page-form'))).width).toBeLessThanOrEqual(760);
});

test('an active tag filter shows as a chip under the toolbar, and removing it shows every entry again', async ({
  page,
}) => {
  await setUp(page);
  await open(page, 1440, '/entries?tag=owner=B');
  const chip = page.locator('main .active-filters .filter-chip');
  await expect(chip).toContainText('Тег');
  await expect(chip).toContainText('owner=B');
  await expect(page.locator('main .list > .row')).toHaveCount(1);
  const toolbar = await box(page.locator('main .toolbar'));
  expect((await box(chip)).y).toBeGreaterThan(toolbar.y + toolbar.height - 1);
  await chip.getByRole('button', { name: /^Прибрати фільтр/ }).click();
  await expect(page).toHaveURL(/\/entries$/);
  await expect(page.locator('main .active-filters')).toHaveCount(0);
  expect(await page.locator('main .list > .row').count()).toBeGreaterThan(1);
});

test('the actions of the toolbar stay side by side at the end', async ({ page }) => {
  await setUp(page);
  await open(page, 1024, '/accounts');
  // The net worth above loads on its own and moves the toolbar between two measurements.
  await expect(async () => {
    const folder = await box(page.getByRole('button', { name: 'Нова папка' }));
    const account = await box(page.getByRole('button', { name: 'Новий рахунок' }));
    expect(Math.abs(folder.y - account.y)).toBeLessThanOrEqual(1);
    expect(account.x).toBeGreaterThan(folder.x + folder.width - 1);
    const toolbar = await box(page.locator('main .toolbar').first());
    expect(Math.abs(toolbar.x + toolbar.width - (account.x + account.width))).toBeLessThanOrEqual(
      2,
    );
  }).toPass({ timeout: 5000 });
});

test('a row with several balances on a phone keeps the name first, the balances below, and opens its page from anywhere on the row', async ({
  page,
}) => {
  await setUp(page);
  await open(page, 375, '/accounts', 800);
  const savings = accountRow(page, savingsName);
  await expect(savings).toBeVisible();
  await savings.scrollIntoViewIfNeeded();
  const label = await box(savings.locator('.tree-label'));
  const balances = await box(savings.locator('.tree-balance'));
  expect(balances.y).toBeGreaterThan(label.y + label.height - 1);
  const main = await page
    .locator('main')
    .evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth }));
  expect(main.scroll).toBeLessThanOrEqual(main.client);
  await page.mouse.click(balances.x + balances.width / 2, balances.y + balances.height / 2);
  await expect(page).toHaveURL(/\/accounts\/\d+$/);
});

test('«Операції» rows are one link by their title, with the tags beside it', async ({ page }) => {
  await setUp(page);
  await open(page, 1440, '/entries');
  const row = page.locator('main .list > .row').filter({ hasText: 'Сільпо' });
  await expect(row.locator('.row-tags .tag-link').first()).toBeVisible();
  await expect(row.locator('a')).toHaveCount(1);
  const box1 = await box(row);
  await page.mouse.click(box1.x + box1.width / 2, box1.y + box1.height - 4);
  await expect(page).toHaveURL(/\/entries\/\d+$/);
});

test('the name of an account is edited from its own page', async ({ page }) => {
  const books = await setUp(page);
  await open(page, 1440, `/accounts/${books.monoBlack}`);
  await page.locator('main .detail-aside').getByRole('button', { name: 'Редагувати' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Назва').fill('Mono Black (нова)');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mono Black (нова)' })).toBeVisible();
});
