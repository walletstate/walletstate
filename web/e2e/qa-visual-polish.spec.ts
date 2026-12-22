import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  choose,
  createAccount,
  createAsset,
  createSpending,
  createSubject,
  openUserMenu,
  registerWithWallet,
  seedBooks,
} from './helpers';

// Playwright hides scroll bars in headless Chromium; the scroll bar scenario needs the classic ones.
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--disable-features=OverlayScrollbar'],
  },
});

test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
});

const px = (value: string): number => Number.parseFloat(value);

/** The text of a select's chosen option is as wide as the select allows: nothing is cut. */
async function textFits(select: Locator): Promise<boolean> {
  return select.evaluate((e) => {
    const element = e as HTMLSelectElement;
    const style = getComputedStyle(element);
    const text = element.selectedOptions[0]?.textContent?.trim() ?? '';
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${style.font};letter-spacing:${style.letterSpacing}`;
    probe.textContent = text;
    document.body.append(probe);
    const wide = probe.getBoundingClientRect().width;
    probe.remove();
    const pad =
      (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
    return element.scrollWidth <= element.clientWidth && wide <= element.clientWidth - pad + 1;
  });
}

const fitsItself = (field: Locator): Promise<boolean> =>
  field.evaluate((e) => e.scrollWidth <= e.clientWidth);

test('hovering the first and the last row of a tree in a card keeps the highlight inside the card', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/accounts');
  await expect(page.locator('section.card', { hasText: 'Чиста вартість' })).toBeVisible();
  const card = page.locator('main .card', { has: page.locator('> ws-tree') });
  await expect(card.locator('.tree-item').first()).toBeVisible();
  const items = card.locator('.tree-item');
  for (const row of [items.first(), items.last()]) {
    await row.hover();
    const box = (await row.boundingBox())!;
    const outer = (await card.boundingBox())!;
    expect(box.x - outer.x).toBeGreaterThanOrEqual(8);
    expect(outer.x + outer.width - (box.x + box.width)).toBeGreaterThanOrEqual(8);
    expect(box.y + box.height).toBeLessThanOrEqual(outer.y + outer.height - 8 + 1);
    expect(px(await row.evaluate((e) => getComputedStyle(e).borderTopLeftRadius))).toBeGreaterThan(
      0,
    );
    expect(await row.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(
      'rgba(0, 0, 0, 0)',
    );
  }
});

test('hovering the first row of a day card follows the card corners', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '120',
    description: 'Хліб',
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/entries');
  const card = page.locator('main .card.list').first();
  const rows = card.locator('> .row');
  await expect(rows.first()).toBeVisible();
  // The list may be drawn again while it loads: a replaced card has no computed style.
  let radius = Number.NaN;
  await expect(async () => {
    radius = px(await card.evaluate((e) => getComputedStyle(e).borderTopLeftRadius));
    expect(radius).toBeGreaterThan(0);
  }).toPass();
  await rows.first().hover();
  for (const corner of ['borderTopLeftRadius', 'borderTopRightRadius'] as const) {
    const own = await rows.first().evaluate((e, c) => getComputedStyle(e)[c], corner);
    expect(px(own)).toBeCloseTo(radius - 1, 0);
  }
  for (const corner of ['borderBottomLeftRadius', 'borderBottomRightRadius'] as const) {
    const own = await rows.last().evaluate((e, c) => getComputedStyle(e)[c], corner);
    expect(px(own)).toBeCloseTo(radius - 1, 0);
  }
});

/** A lookup of accounts with two records, made through the pages: a keyword with a long target, then a range. */
async function seedLookup(page: Page): Promise<void> {
  await seedBooks(page);
  await createAccount(page, { name: 'Продукти, супермаркети', type: 'Expense' });
  await createAccount(page, { name: 'Ресторани', type: 'Expense' });
  await page.goto('/imports/lookups/new');
  await page.getByLabel('Назва', { exact: true }).fill('Картки MCC');
  const records: { kind: 'Keyword' | 'Range'; value: string; to?: string; target: string }[] = [
    { kind: 'Keyword', value: 'сільпо', target: 'Продукти, супермаркети' },
    { kind: 'Range', value: '5811', to: '5814', target: 'Ресторани' },
  ];
  for (const [i, record] of records.entries()) {
    const n = i + 1;
    await page.getByRole('button', { name: 'Додати запис' }).click();
    if (record.kind === 'Range') {
      await page.getByLabel(`Як порівнювати, запис ${n}`).selectOption({ label: 'Діапазон' });
      await page.getByLabel(`Від, запис ${n}`).fill(record.value);
      await page.getByLabel(`До, запис ${n}`).fill(record.to ?? record.value);
    } else {
      await page.getByLabel(`Як порівнювати, запис ${n}`).selectOption({ label: 'Містить' });
      await page.getByLabel(`Значення, запис ${n}`).fill(record.value);
    }
    await choose(page.getByLabel(`Рахунок або категорія, запис ${n}`), record.target);
  }
  await page.getByRole('button', { name: 'Зберегти', exact: true }).first().click();
  await expect(page).toHaveURL(/\/imports\/lookups$/);
  await page.getByRole('link', { name: /^Картки MCC/ }).click();
  await expect(page.getByLabel('Значення, запис 1')).toBeVisible();
}

test('the first «вище» of a lookup is disabled and dimmed, the «нижче» beside it is not', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLookup(page);
  const up = page.getByRole('button', { name: 'Посунути запис 1 вище' });
  const down = page.getByRole('button', { name: 'Посунути запис 1 нижче' });
  await expect(up).toBeDisabled();
  await expect(down).toBeEnabled();
  expect(Number(await up.evaluate((e) => getComputedStyle(e).opacity))).toBeLessThan(1);
  expect(Number(await down.evaluate((e) => getComputedStyle(e).opacity))).toBe(1);
  // the «вище» arrow points up: the wrapper that is turned is a real box (ws-icon's host is display: contents)
  const turned = await up.locator('.icon-up').evaluate((e) => {
    const style = getComputedStyle(e);
    const m = new DOMMatrix(style.transform);
    return { display: style.display, a: Math.round(m.a), d: Math.round(m.d) };
  });
  expect(turned.display).not.toBe('contents');
  expect(turned).toMatchObject({ a: -1, d: -1 });
  await expect(down.locator('.icon-up')).toHaveCount(0);
  const before = await up.evaluate((e) => getComputedStyle(e).backgroundColor);
  await up.hover({ force: true });
  expect(await up.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(before);
});

test('the records table reads at a glance at 1440 px: nothing is cut, the headers stay on a line', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLookup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const n of [1, 2]) {
    expect(await textFits(page.getByLabel(`Як порівнювати, запис ${n}`))).toBe(true);
    expect(await textFits(page.getByLabel(`Рахунок або категорія, запис ${n}`))).toBe(true);
  }
  const heads = page.locator('.lk-table th');
  for (const head of await heads.all()) {
    expect(await head.evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(40);
  }
  await expect(page.getByLabel('Від, запис 2')).toHaveValue('5811');
  for (const label of ['Від, запис 2', 'До, запис 2']) {
    const field = page.getByLabel(label);
    // Linux draws digits a whole pixel wide; without the tight spacing other systems need as much room.
    await field.evaluate((e) => (e.style.letterSpacing = '0'));
    expect(await fitsItself(field)).toBe(true);
  }
});

test('a page that grows a scroll bar does not move the tabs', async ({ page }) => {
  await registerWithWallet(page);
  await seedBooks(page);
  for (let i = 1; i <= 40; i++)
    await createAccount(page, { name: `Витрата ${String(i).padStart(2, '0')}`, type: 'Expense' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/categories/income');
  const income = page.getByRole('tab', { name: 'Доходи' });
  await expect(income).toBeVisible();
  const area = page.locator('main.scroll-area');
  // the track is always there (the rule itself); the position below is what a member sees of it
  await expect(area).toHaveCSS('overflow-y', 'scroll');
  const before = (await income.boundingBox())!.x;
  await page.getByRole('tab', { name: 'Витрати' }).click();
  await expect(page.getByText('Витрата 40')).toBeVisible();
  expect(await area.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  expect((await income.boundingBox())!.x).toBe(before);
});

test('the version in the user menu keeps its case under an uppercase label', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  const version = ((await (await request.get('/version')).json()) as { version: string }).version;
  await openUserMenu(page);
  const label = page.locator('.menu .menu-label', { hasText: 'Версія' });
  await expect(label).toBeVisible();
  const value = label.locator('.menu-value');
  await expect(value).toHaveText(version);
  await expect(value).toHaveCSS('text-transform', 'none');
  await expect(label).toHaveCSS('text-transform', 'uppercase');
  await expect(page.getByRole('menuitem', { name: 'Налаштування' }).locator('svg')).toBeVisible();
});

test('«Свій період» in the filter column keeps whole dates in both fields at 1800 px', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '50',
  });
  await page.setViewportSize({ width: 1800, height: 1000 });
  await page.goto('/entries');
  const panel = page.locator('main .has-filter-column .filter-panel');
  await expect(panel).toBeVisible();
  const head = panel.locator('.filter-section-head').filter({ hasText: 'Період' });
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
  await panel.getByRole('button', { name: 'Свій період' }).click();
  const from = panel.getByLabel('Від', { exact: true });
  const to = panel.getByLabel('До', { exact: true });
  await from.fill('2026-12-15');
  await expect(from).toHaveValue('2026-12-15');
  // «До» stays empty: its whole placeholder and the calendar button fit
  await expect(to).toHaveValue('');
  for (const field of [from, to]) {
    expect(await fitsItself(field)).toBe(true);
    expect((await field.boundingBox())!.width).toBeGreaterThanOrEqual(150);
  }
  // stacked: «До» sits below «Від»
  expect((await to.boundingBox())!.y).toBeGreaterThan((await from.boundingBox())!.y);
});

test('«Розширена» shows a long account, a long subject and a twelve-character ISIN in full', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const ticker = 'UA4000917755';
  const coin = await createAsset(page, { type: 'Bond', ticker, name: 'Облігація' });
  const longName = 'Мій накопичувальний рахунок у Моно';
  await createAccount(page, { name: longName, supportedAssets: [b.uah, coin] });
  await createSubject(page, { name: 'Квартира на Оболоні, 2 кімнати' });
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/entries');
  await page.locator('.new-entry, .fab').filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Розширена' }).click();
  const account = dialog.getByLabel('Рахунок, рух 1');
  const asset = dialog.getByLabel('Актив, рух 1');
  const who = dialog.getByLabel("Об'єкт, рух 1");
  await choose(account, longName);
  await choose(asset, ticker);
  await choose(who, 'Квартира на Оболоні, 2 кімнати');
  for (const select of [account, asset, who]) {
    expect(await textFits(select)).toBe(true);
  }
});

test('a total row in analytics puts its label and its first amount on one baseline', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '300',
  });
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.usd,
    amount: '12',
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/analytics');
  const total = page
    .locator('main .totals-card')
    .filter({ has: page.getByRole('heading', { name: 'Витрати' }) })
    .locator('tfoot tr');
  await expect(total).toBeVisible();
  // the bottom edge of an empty inline-block is the baseline of the line it starts
  const baselines = await total.evaluate((row) => {
    const baselineOf = (node: Element): number => {
      const probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0';
      node.insertBefore(probe, node.firstChild);
      const bottom = probe.getBoundingClientRect().bottom;
      probe.remove();
      return bottom;
    };
    return [baselineOf(row.querySelector('th')!), baselineOf(row.querySelector('td .amount')!)];
  });
  expect(Math.abs(baselines[0]! - baselines[1]!)).toBeLessThanOrEqual(1);
});

/** «Свій період» in the filter sheet of «Операції» at `width` px, both dates entered. */
async function customPeriodInSheet(page: Page, width: number): Promise<Locator[]> {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '50',
  });
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/entries');
  await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Фільтри' });
  await expect(sheet).toBeVisible();
  const head = sheet.locator('.filter-section-head').filter({ hasText: 'Період' });
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
  await sheet.getByRole('button', { name: 'Свій період' }).click();
  const from = sheet.getByLabel('Від', { exact: true });
  const to = sheet.getByLabel('До', { exact: true });
  await from.fill('2026-12-01');
  await to.fill('2026-12-15');
  await expect(to).toHaveValue('2026-12-15');
  return [from, to];
}

test('«Свій період» in the filter sheet at 1280 px keeps both dates whole', async ({ page }) => {
  const fields = await customPeriodInSheet(page, 1280);
  for (const field of fields) expect(await fitsItself(field)).toBe(true);
});

test('«Свій період» in the phone filter sheet keeps both dates whole', async ({ page }) => {
  const fields = await customPeriodInSheet(page, 375);
  for (const field of fields) expect(await fitsItself(field)).toBe(true);
  const sheet = page.getByRole('dialog', { name: 'Фільтри' });
  expect(await sheet.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test('the lookup records at 375 px: target and actions take the whole row, nothing is cut', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedLookup(page);
  await page.setViewportSize({ width: 375, height: 800 });
  const row = page.locator('.lk-table tbody tr').first();
  await expect(row).toBeVisible();
  const rowBox = (await row.boundingBox())!;
  const target = (await row.locator('.lk-target').boundingBox())!;
  const actions = (await row.locator('.lk-acts-cell').boundingBox())!;
  for (const cell of [target, actions]) {
    expect(Math.abs(cell.width - rowBox.width)).toBeLessThanOrEqual(1);
  }
  expect(await textFits(page.getByLabel('Як порівнювати, запис 1'))).toBe(true);
  expect(await textFits(page.getByLabel('Рахунок або категорія, запис 1'))).toBe(true);
  expect(await fitsItself(page.getByLabel('Значення, запис 1'))).toBe(true);
  const main = page.locator('main');
  expect(await main.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test('«Розширена» at 375 px shows the account, the subject and the asset in full', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const ticker = 'UA4000917755';
  const coin = await createAsset(page, { type: 'Bond', ticker, name: 'Облігація' });
  // the account shares its line with remove: 218 px at 375 px, room for about 20 characters
  // the subject has a whole line: 264 px, room for about 24 characters
  const longName = 'Моно накопичення';
  await createAccount(page, { name: longName, supportedAssets: [b.uah, coin] });
  await createSubject(page, { name: 'Квартира на Оболоні' });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/entries');
  await page.locator('.new-entry, .fab').filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Розширена' }).click();
  const account = dialog.getByLabel('Рахунок, рух 1');
  const asset = dialog.getByLabel('Актив, рух 1');
  const who = dialog.getByLabel("Об'єкт, рух 1");
  await choose(account, longName);
  await choose(asset, ticker);
  await choose(who, 'Квартира на Оболоні');
  for (const select of [account, asset, who]) {
    expect(await textFits(select)).toBe(true);
  }
  // one block: the account above the subject above the asset
  const [a, w, t] = await Promise.all([account, who, asset].map((f) => f.boundingBox()));
  expect(w!.y).toBeGreaterThan(a!.y);
  expect(t!.y).toBeGreaterThan(w!.y);
});
