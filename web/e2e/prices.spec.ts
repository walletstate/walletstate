import { type Page, expect, test } from '@playwright/test';

import {
  choose,
  createAccount,
  createAsset,
  createGlobalAsset,
  createIncome,
  enableAsset,
  makeAdmin,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
} from './helpers';

const unique = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/** A manual price written through the API, as the signed-in user of `page`. */
async function createPrice(
  page: Page,
  price: { base: string; quote: string; value: string; at?: string },
): Promise<void> {
  const response = await page.request.post('/api/prices', {
    data: { at: new Date().toISOString(), ...price },
  });
  expect(response.status()).toBe(201);
}

const priceRows = (page: Page) =>
  page.locator('.report-table tbody tr, .list .row').filter({ hasText: '=' });

test('a member adds a manual price for a custom asset and sees it in the table', async ({
  page,
}) => {
  await registerWithWallet(page);
  await createAsset(page, { type: 'Fiat', ticker: 'UAH', name: 'Гривня', symbol: '₴' });
  const flat = await createAsset(page, {
    type: 'RealEstate',
    ticker: 'KV-PODIL',
    name: 'Квартира на Подолі',
  });
  await page.goto(`/assets/${flat}`);
  await expect(page.getByRole('heading', { name: 'Ціни ще немає' })).toBeVisible();

  await page.getByRole('button', { name: 'Додати ціну' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Нова ціна' })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: '1 KV-PODIL = … ₴' })).toBeChecked();
  await dialog.getByLabel('1 KV-PODIL =').fill('5000000');
  await dialog.getByRole('button', { name: 'Додати' }).click();

  await expect(dialog).toBeHidden();
  const row = priceRows(page).first();
  await expect(row).toContainText('1 KV-PODIL = 5 000 000,00 ₴');
  await expect(row).toContainText('ручна');
});

test('a price already entered for the moment is shown on the date field', async ({ page }) => {
  await registerWithWallet(page);
  const uah = await createAsset(page, { type: 'Fiat', ticker: 'UAH', name: 'Гривня' });
  const flat = await createAsset(page, { type: 'Other', ticker: 'KV', name: 'Квартира' });
  await createPrice(page, { base: flat, quote: uah, value: '100', at: '2026-11-20T10:00:00Z' });
  await page.goto(`/assets/${flat}`);
  await page.getByRole('button', { name: 'Додати ціну' }).click();
  const dialog = page.getByRole('dialog');
  const at = dialog.getByLabel('Дата й час');
  const existing = await page.evaluate(() => {
    const d = new Date('2026-11-20T10:00:00Z');
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  });
  await at.fill(existing);
  await dialog.getByLabel('1 KV =').fill('120');
  await dialog.getByRole('button', { name: 'Додати' }).click();
  await expect(dialog.getByText('На цей момент ціна для цієї пари вже є.')).toBeVisible();
});

test('an exchange shows a price from the exchange on the asset page, linked to the entry', async ({
  page,
}) => {
  await registerWithWallet(page);
  const { uah, usd, monoBlack } = await seedBooks(page);
  const response = await page.request.post('/api/entries/simple', {
    data: {
      datetime: new Date().toISOString(),
      description: null,
      tags: [],
      form: {
        kind: 'Exchange',
        from: { account: monoBlack, asset: uah, amount: '4150' },
        to: { account: monoBlack, asset: usd, amount: '100' },
        fee: null,
        subject: null,
      },
    },
  });
  expect(response.status()).toBe(201);
  const entry = ((await response.json()) as { id: string }).id;

  await page.goto(`/assets/${usd}`);
  const row = priceRows(page).first();
  await expect(row).toContainText('1 $ = 41,50 ₴');
  const badge = page.locator('main a[href^="/entries/"]', { hasText: 'з обміну' });
  await expect(row).toContainText('з обміну');
  await expect(badge).toHaveAttribute('href', `/entries/${entry}`);
  await badge.click();
  await expect(page).toHaveURL(new RegExp(`/entries/${entry}$`));
});

test('the accounts screen shows the net worth in the reporting currency with what has no price apart', async ({
  page,
}) => {
  await registerWithWallet(page);
  const { uah, usd, bankUah, bankUsd, salary } = await seedBooks(page);
  const flat = await createAsset(page, {
    type: 'RealEstate',
    ticker: 'KV-PODIL',
    name: 'Квартира на Подолі',
  });
  const flatAccount = await createAccount(page, { name: 'Квартира', supportedAssets: [flat] });
  await createIncome(page, { account: bankUah, category: salary, asset: uah, amount: '4189.26' });
  await createIncome(page, { account: bankUsd, category: salary, asset: usd, amount: '2000' });
  await createIncome(page, { account: flatAccount, category: salary, asset: flat, amount: '1' });
  await createPrice(page, { base: usd, quote: uah, value: '41.5' });
  await setReportingCurrency(page, uah);

  await page.goto('/accounts');
  const card = page.locator('section.card', { hasText: 'Чиста вартість' });
  await expect(card).toContainText('87 189,26 ₴');
  await expect(card.getByRole('link', { name: /KV-PODIL/ })).toHaveAttribute(
    'href',
    `/assets/${flat}`,
  );
  await expect(page.locator('.tree-item', { hasText: 'Bank USD' })).toContainText('83 000,00 ₴');
  await expect(page.locator('.tree-item', { hasText: 'Квартира' })).toContainText('немає ціни');
  await expect(page.locator('.tree-item', { hasText: 'Банки' }).first()).toContainText(
    '87 189,26 ₴',
  );

  await card.getByRole('link', { name: /KV-PODIL/ }).click();
  await expect(page).toHaveURL(new RegExp(`/assets/${flat}$`));
});

test('without a reporting currency the accounts screen offers the Settings page', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/accounts');
  await createAccount(page, { name: 'Готівка' });
  await page.goto('/accounts');
  await expect(page.getByText('Оберіть валюту звітності')).toBeVisible();
  await page.getByRole('link', { name: 'Обрати на сторінці «Налаштування»' }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test('an administrator adds a market price and a member sees it as market', async ({
  page,
  browser,
}, testInfo) => {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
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

  await page.goto(`/admin/assets/${btc}`);
  await expect(page.getByText(`BTC-${u}`).first()).toBeVisible();
  await page.getByRole('button', { name: 'Додати ціну' }).click();
  const dialog = page.getByRole('dialog');
  await choose(dialog.getByLabel('Інший актив'), `USD-${u}`);
  await dialog.getByLabel(`1 BTC-${u} =`).fill('91000');
  await dialog.getByRole('button', { name: 'Додати' }).click();
  await expect(dialog).toBeHidden();
  await expect(priceRows(page).first()).toContainText(`1 BTC-${u} = 91 000,00 USD-${u}`);

  const context = await browser.newContext(testInfo.project.use);
  try {
    const member = await context.newPage();
    await registerWithWallet(member);
    await enableAsset(member, btc);
    await enableAsset(member, usd);
    await member.goto(`/assets/${btc}`);
    const row = priceRows(member).first();
    await expect(row).toContainText(`1 BTC-${u} = 91 000,00 USD-${u}`);
    await expect(row).toContainText('ринкова');
    await expect(member.locator('main button[aria-label^="Дії з ціною"]')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
