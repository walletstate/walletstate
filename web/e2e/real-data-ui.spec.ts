import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  choose,
  createAccount,
  createAsset,
  createFolder,
  createIncome,
  createSubject,
  registerWithWallet,
  seedBooks,
  treeRow,
} from './helpers';

const longAccount = '[A] Mono накопичення Black';
const longSubject = 'Квартира на Подолі, велика';
const bonds = ['UA4000238968', 'UA4000238992', 'UA4000239081'];

/** Phone and wide widths of the change; the project's own viewport is not the point. */
const widths = [375, 1024] as const;

test.beforeEach(({ browserName: _browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
});

interface Crowded {
  readonly near: string;
  readonly doge: string;
  readonly salary: string;
}

/** An account with three bonds, two tags and a long name, an income category, a subject and a disabled asset still held. */
async function crowded(page: Page): Promise<Crowded> {
  const books = await seedBooks(page);
  const bondIds: string[] = [];
  for (const ticker of bonds)
    bondIds.push(await createAsset(page, { type: 'Bond', ticker, name: `Облігація ${ticker}` }));
  const near = await createAsset(page, { type: 'Crypto', ticker: 'NEAR', name: 'NEAR Protocol' });
  const doge = await createAsset(page, { type: 'Crypto', ticker: 'DOGE', name: 'Dogecoin' });
  const banks = await createFolder(page, 'Накопичення');
  const account = await createAccount(page, {
    name: longAccount,
    folder: banks,
    supportedAssets: [books.uah, ...bondIds, near],
    tags: [
      { key: 'bank', value: 'monobank' },
      { key: 'type', value: 'savings' },
    ],
  });
  const subject = await createSubject(page, {
    name: longSubject,
    tags: [
      { key: 'place', value: 'podil' },
      { key: 'kind', value: 'flat' },
    ],
  });
  for (const id of bondIds)
    await createIncome(page, {
      account,
      category: books.salary,
      asset: id,
      amount: '50',
      subject,
    });
  await createIncome(page, {
    account,
    category: books.salary,
    asset: books.uah,
    amount: '5000',
    subject,
  });
  await createIncome(page, {
    account,
    category: books.salary,
    asset: near,
    amount: '24.61830275',
  });
  const off = await page.request.post(`/api/wallet-assets/${near}/disable`);
  expect(off.status()).toBe(200);
  const offLoose = await page.request.post(`/api/wallet-assets/${doge}/disable`);
  expect(offLoose.status()).toBe(200);
  return { near, doge, salary: books.salary };
}

async function expectFits(page: Page): Promise<void> {
  const main = page.locator('main');
  const widthsOf = await main.evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth }));
  expect(widthsOf.scroll).toBeLessThanOrEqual(widthsOf.client);
  // every name keeps its text: it is cut only when it alone is wider than the row
  const cut = await page
    .locator('main .tree-item .tree-label')
    .evaluateAll((labels) =>
      labels
        .filter((l) => l.scrollWidth > l.clientWidth + 1)
        .map((l) => l.textContent?.trim() ?? ''),
    );
  expect(cut).toEqual([]);
}

for (const width of widths) {
  test(`tree rows fit their content at ${width} px, without sideways scroll`, async ({ page }) => {
    await registerWithWallet(page);
    await crowded(page);
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/accounts', '/categories/income', '/subjects', '/assets']) {
      await page.goto(path);
      await expect(page.locator('main .tree-item').first()).toBeVisible();
      await expectFits(page);
    }
    await page.goto('/accounts');
    const row = treeRow(page, longAccount);
    await expect(row.locator('.tree-label')).toBeVisible();
    await expect(row.locator('.tree-balance > .tree-balances > .tree-amt > .amount')).toHaveCount(
      5,
    );
  });
}

test('a wallet asset row opens its page, and a disabled asset that is still held stays visible', async ({
  page,
}) => {
  await registerWithWallet(page);
  const { near, doge } = await crowded(page);
  await page.goto('/assets');
  const row = treeRow(page, 'NEAR Protocol');
  await expect(row).toBeVisible();
  await expect(row.locator('.pill', { hasText: 'Вимкнено' })).toBeVisible();
  await expect(treeRow(page, 'Dogecoin')).toHaveCount(0);

  // the icon is under the name cell of a tabular row: the click lands on the row, as a user's does
  await row.locator('.tree-icon').click({ force: true });
  await expect(page).toHaveURL(new RegExp(`/assets/${near}$`));
  expect(doge).not.toBe(near);
});

test('an income category reads positive on «Доходи» and on its page', async ({ page }) => {
  await registerWithWallet(page);
  await crowded(page);
  await page.goto('/categories/income');
  const row = treeRow(page, 'Зарплата');
  await expect(
    row.locator('.tree-balance > .tree-balances > .tree-amt > .amount').first(),
  ).toHaveText(/^\d[\d\s]*,\d\d\s₴$/);
  await expect(row).not.toContainText('−');
  // the icon is under the name cell of a tabular row: the click lands on the row, as a user's does
  await row.locator('.tree-icon').click({ force: true });
  await expect(page).toHaveURL(/\/accounts\/\d+$/);
  await expect(page.locator('.balance-figure').first()).not.toContainText('−');
  await expect(page.locator('.row-amt .amount').first()).toContainText('+');
});

test('«Розширена» reads its postings at 1024 px and shows the balance only once an amount is typed', async ({
  page,
}) => {
  await registerWithWallet(page);
  await crowded(page);
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/entries');
  await page.locator('.new-entry, .fab').filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Розширена' }).click();
  await expect(dialog.getByText('Баланс за активами')).toHaveCount(0);
  const account = dialog.getByLabel('Рахунок, рух 1');
  const subject = dialog.getByLabel("Об'єкт, рух 1");
  await choose(account, longAccount);
  await choose(subject, longSubject);
  const selected = (select: Locator) =>
    select.evaluate((e) => (e as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() ?? '');
  expect(await selected(account)).toContain(longAccount);
  expect(await selected(subject)).toContain(longSubject);
  expect((await account.boundingBox())?.width ?? 0).toBeGreaterThan(160);
  expect((await subject.boundingBox())?.width ?? 0).toBeGreaterThan(120);
  await expect(dialog.getByPlaceholder('Теги').first()).toBeVisible();
  await dialog.getByLabel('Сума, рух 1').fill('100');
  await expect(dialog.getByText('Баланс за активами')).toBeVisible();
});

test('the reporting-currency select on «Налаштування» keeps clear of its description and cuts long values with an ellipsis', async ({
  page,
}) => {
  await registerWithWallet(page);
  await crowded(page);
  const select = page.locator('#settings-reporting');
  const description = page.getByText('У ній рахуються вартість рахунків і чиста вартість.');
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/settings');
    await expect(select).toBeVisible();
    const s = (await select.boundingBox())!;
    const d = (await description.boundingBox())!;
    expect(d.y).toBeGreaterThanOrEqual(s.y + s.height);
  }
  await expect(select).toHaveCSS('text-overflow', 'ellipsis');
});
