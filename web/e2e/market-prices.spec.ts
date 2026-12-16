import { type Locator, type Page, expect, test } from '@playwright/test';

import { choose, createGlobalAsset, makeAdmin, registerWithWallet, uniqueUser } from './helpers';

const unique = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/** An administrator in a fresh wallet; the session reloads so the page knows the role. */
async function signedInAdmin(page: Page): Promise<void> {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
}

/** Three fiat assets with names of their own, so no other test's data is in the way of the filters. */
async function seedAssets(page: Page, u: string) {
  const usd = { ticker: `USD-${u}`, name: `Долар ${u}` };
  const eur = { ticker: `EUR-${u}`, name: `Євро ${u}` };
  const uah = { ticker: `UAH-${u}`, name: `Гривня ${u}` };
  const pln = { ticker: `PLN-${u}`, name: `Злотий ${u}` };
  const id = async (a: { ticker: string; name: string }) =>
    createGlobalAsset(page, { type: 'Fiat', ...a });
  return {
    usd: { ...usd, id: await id(usd) },
    eur: { ...eur, id: await id(eur) },
    uah: { ...uah, id: await id(uah) },
    pln: { ...pln, id: await id(pln) },
  };
}

/** A market price written through the admin API, at midday UTC of a day in 2026. */
async function marketPrice(
  page: Page,
  price: { base: string; quote: string; day: string; value: string },
): Promise<void> {
  const response = await page.request.post('/api/admin/prices', {
    data: {
      base: price.base,
      quote: price.quote,
      at: `${price.day}T12:00:00Z`,
      value: price.value,
    },
  });
  expect(response.status()).toBe(201);
}

/** The rows of the prices: a table on wide screens, a list on the phone. */
const priceRows = (page: Page) => page.locator('main .report-table tbody tr, main .list .row');
const chips = (page: Page) => page.locator('main .active-filters .filter-chip');
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Фільтри' });

/** Opens a section of the filter panel when it is folded. */
async function openSection(scope: Locator, name: string): Promise<void> {
  const head = scope.locator('.filter-section-head').filter({ hasText: name });
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
}

/** Ticks the row of a check list by its label. */
async function tick(scope: Locator, page: Page, label: string): Promise<void> {
  await scope
    .locator('.check-row')
    .filter({ has: page.getByText(label, { exact: true }) })
    .click();
}

async function openRowMenu(page: Page, row: Locator, item: string): Promise<void> {
  await row.getByRole('button', { name: /^Дії з ціною/ }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('an administrator filters the market prices by assets and dates, and the filters survive a reload', async ({
  page,
}) => {
  await signedInAdmin(page);
  const u = unique();
  const a = await seedAssets(page, u);
  await marketPrice(page, { base: a.usd.id, quote: a.uah.id, day: '2026-12-01', value: '41.6402' });
  await marketPrice(page, { base: a.eur.id, quote: a.uah.id, day: '2026-12-03', value: '48.512' });
  await marketPrice(page, { base: a.usd.id, quote: a.uah.id, day: '2026-12-05', value: '41.7015' });
  await marketPrice(page, { base: a.usd.id, quote: a.uah.id, day: '2026-12-10', value: '41.9' });
  await marketPrice(page, { base: a.pln.id, quote: a.uah.id, day: '2026-12-04', value: '10.2' });
  await marketPrice(page, { base: a.usd.id, quote: a.pln.id, day: '2026-12-04', value: '4.05' });

  await page.goto('/admin/prices');
  await expect(page.getByRole('heading', { level: 1, name: 'Ринкові ціни' })).toBeVisible();
  await expect(priceRows(page).first()).toBeVisible();

  await page.getByRole('button', { name: 'Фільтри' }).click();
  const panel = sheet(page);
  await openSection(panel, 'З активів');
  await tick(panel, page, `${a.usd.ticker} · ${a.usd.name}`);
  await tick(panel, page, `${a.eur.ticker} · ${a.eur.name}`);
  await openSection(panel, 'В активи');
  await tick(
    panel.locator('.filter-section').filter({ hasText: 'В активи' }),
    page,
    `${a.uah.ticker} · ${a.uah.name}`,
  );
  await panel.getByLabel('Дата з').fill('2026-12-01');
  await panel.getByLabel('Дата по').fill('2026-12-07');
  await panel.getByRole('button', { name: 'Показати ціни' }).click();
  await expect(panel).toBeHidden();

  await expect(priceRows(page)).toHaveCount(3);
  for (const row of await priceRows(page).all()) {
    await expect(row).toContainText(a.uah.ticker);
    await expect(row).not.toContainText(a.pln.ticker);
  }
  await expect(priceRows(page).first()).toContainText('05.12.2026');
  await expect(chips(page)).toHaveCount(4);
  await expect(chips(page).first()).toContainText('Дата: 01.12.2026 – 07.12.2026');
  await expect(page).toHaveURL(new RegExp(`base=${a.usd.id}`));
  await expect(page).toHaveURL(/from=2026-12-01/);
  await expect(page).toHaveURL(/to=2026-12-07/);

  await page.reload();
  await expect(priceRows(page)).toHaveCount(3);
  await expect(chips(page)).toHaveCount(4);
  await expect(page.getByRole('button', { name: /Фільтри/ })).toContainText('4');

  // A chip removes one value; «Скинути все» removes the rest.
  await chips(page).first().getByRole('button').click();
  await expect(page).not.toHaveURL(/from=/);
  await expect(priceRows(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Скинути все' }).click();
  await expect(chips(page)).toHaveCount(0);
});

test('an administrator sees that nothing matches, and resets the filters', async ({ page }) => {
  await signedInAdmin(page);
  const u = unique();
  const a = await seedAssets(page, u);
  await marketPrice(page, { base: a.usd.id, quote: a.uah.id, day: '2026-12-01', value: '41.6402' });

  await page.goto(`/admin/prices?base=${a.pln.id}&quote=${a.uah.id}`);
  await expect(page.getByRole('heading', { name: 'Немає цін за цими фільтрами' })).toBeVisible();
  await page.getByRole('button', { name: 'Скинути фільтри' }).click();
  await expect(page).toHaveURL(/\/admin\/prices$/);
  await expect(priceRows(page).first()).toBeVisible();
});

test('an administrator corrects a price and sees it on the global asset page', async ({ page }) => {
  await signedInAdmin(page);
  const u = unique();
  const btc = await createGlobalAsset(page, {
    type: 'Crypto',
    ticker: `BTC-${u}`,
    name: `Біткоїн ${u}`,
  });
  const usd = await createGlobalAsset(page, {
    type: 'Fiat',
    ticker: `USD-${u}`,
    name: `Долар ${u}`,
  });
  await marketPrice(page, { base: btc, quote: usd, day: '2026-11-24', value: '91000' });

  await page.goto(`/admin/prices?base=${btc}&quote=${usd}`);
  const row = priceRows(page).first();
  await expect(row).toContainText('91 000,00 USD-' + u);
  await openRowMenu(page, row, 'Змінити');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Змінити ціну' })).toBeVisible();
  await dialog.getByLabel(`1 BTC-${u} =`).fill('92500');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(dialog).toBeHidden();
  await expect(priceRows(page)).toHaveCount(1);
  await expect(priceRows(page).first()).toContainText('92 500,00 USD-' + u);
  await expect(page).toHaveURL(new RegExp(`base=${btc}`));

  await page.goto(`/admin/assets/${btc}`);
  await expect(priceRows(page).first()).toContainText('92 500,00 USD-' + u);
});

test('an administrator adds a price, picking its asset in the dialog, and deletes it', async ({
  page,
}) => {
  await signedInAdmin(page);
  const u = unique();
  const a = await seedAssets(page, u);
  await page.goto(`/admin/prices?base=${a.eur.id}&quote=${a.usd.id}`);
  await expect(page.getByRole('heading', { name: 'Немає цін за цими фільтрами' })).toBeVisible();

  await page
    .getByRole('button', { name: /^Додати/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Нова ринкова ціна' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Актив', exact: false }).first().click();
  await page.getByRole('combobox', { name: 'Пошук активу' }).fill(a.eur.ticker);
  // Only the picker's list: the «Інший актив» select has options of its own.
  await page
    .getByRole('listbox', { name: 'Актив' })
    .getByRole('option', { name: new RegExp(a.eur.ticker) })
    .first()
    .click();
  await choose(dialog.getByLabel('Інший актив'), a.usd.ticker);
  await dialog.getByLabel(`1 ${a.eur.ticker} =`).fill('1,08');
  await dialog.getByRole('button', { name: 'Додати' }).click();
  await expect(dialog).toBeHidden();

  await expect(priceRows(page)).toHaveCount(1);
  await expect(priceRows(page).first()).toContainText(`1,08 ${a.usd.ticker}`);
  await expect(priceRows(page).first()).toContainText(a.eur.ticker);

  await openRowMenu(page, priceRows(page).first(), 'Видалити');
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(priceRows(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Немає цін за цими фільтрами' })).toBeVisible();
});

test('a member without admin rights is sent home from the market prices page', async ({ page }) => {
  await registerWithWallet(page, 'Звичайний', uniqueUser('plain'));
  await page.goto('/admin/prices');
  await expect(page).toHaveURL(/\/home$/);
});
