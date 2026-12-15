import { type Page, expect, test } from '@playwright/test';

import { createIncome, createSpending, registerWithWallet, seedBooks } from './helpers';

/** 5 March 2026 at 23:30 UTC: 6 March 01:30 in Kyiv, 5 March 23:30 in Lisbon. */
const lateEntry = '2026-03-05T23:30:00Z';

const save = (page: Page) => page.getByRole('button', { name: 'Зберегти', exact: true });

/** One spending late in the evening UTC; returns nothing, the entry shows in «Операції». */
async function lateSpending(page: Page): Promise<void> {
  const { bankUah, groceries, uah } = await seedBooks(page);
  await createSpending(page, {
    account: bankUah,
    category: groceries,
    asset: uah,
    amount: '5',
    description: 'Пізня покупка',
    datetime: lateEntry,
  });
}

async function walletZone(page: Page): Promise<string> {
  const response = await page.request.get('/api/wallets/current');
  return ((await response.json()) as { zone: string }).zone;
}

test.describe('a browser in Kyiv', () => {
  test.use({ locale: 'uk-UA', timezoneId: 'Europe/Kyiv' });

  test('member changes the wallet’s zone and «Операції» shows Lisbon time', async ({ page }) => {
    await registerWithWallet(page);
    expect(await walletZone(page)).toBe('Europe/Kyiv');
    await lateSpending(page);
    await page.goto('/entries');
    const row = page.locator('main .row').filter({ hasText: 'Пізня покупка' });
    await expect(row).toContainText('01:30');
    await expect(page.getByRole('heading', { name: /6 березня/ })).toBeVisible();

    await page.goto('/settings');
    await expect(save(page)).toBeDisabled();
    const zone = page.getByRole('button', { name: /Часовий пояс/ });
    await expect(zone).toContainText('Europe/Kyiv');
    await expect(zone).toContainText('UTC+');
    await zone.click();
    await page.getByRole('combobox', { name: 'Пошук поясу' }).fill('lisbon');
    await expect(page.locator('.zone-opt')).toHaveCount(1);
    await page.getByRole('option', { name: /Europe\/Lisbon/ }).click();
    await expect(zone).toContainText('Europe/Lisbon');
    await save(page).click();

    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: 'Змінити часовий пояс на Europe/Lisbon?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Скасувати' }).click();
    expect(await walletZone(page)).toBe('Europe/Kyiv');

    await save(page).click();
    await dialog.getByRole('button', { name: 'Змінити пояс' }).click();
    await expect(page.getByText('Налаштування збережено')).toBeVisible();
    expect(await walletZone(page)).toBe('Europe/Lisbon');

    await page.reload();
    await expect(page.getByRole('button', { name: /Часовий пояс/ })).toContainText('Europe/Lisbon');
    await page.goto('/entries');
    await expect(page.locator('main .row').filter({ hasText: 'Пізня покупка' })).toContainText(
      '23:30',
    );
    await expect(page.getByRole('heading', { name: /5 березня/ })).toBeVisible();
  });

  test('member renames the wallet on «Налаштування» and the switcher shows it', async ({
    page,
  }) => {
    await registerWithWallet(page, 'Домашній');
    await page.goto('/settings');
    await page.getByLabel('Назва', { exact: true }).fill('Сімейний');
    await save(page).click();
    await expect(page.getByText('Налаштування збережено')).toBeVisible();
    await expect(page.locator('.sidenav .wallet-switch-label')).toContainText('Сімейний');
    await expect(save(page)).toBeDisabled();
  });

  test('member picks the reporting currency on «Налаштування»', async ({ page }) => {
    await registerWithWallet(page);
    const { uah, bankUah, salary } = await seedBooks(page);
    await createIncome(page, { account: bankUah, category: salary, asset: uah, amount: '100' });

    await page.goto('/settings');
    const select = page.getByLabel('Валюта звітності');
    await expect(select).toHaveValue('');
    await select.selectOption({ label: 'UAH · Гривня' });
    await save(page).click();
    await expect(page.getByText('Налаштування збережено')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Валюта звітності')).not.toHaveValue('');

    await page.goto('/accounts');
    await expect(page.locator('section.card', { hasText: 'Чиста вартість' })).toContainText('₴');
  });
});

test.describe('a browser in another zone than the wallet', () => {
  test.use({ locale: 'uk-UA', timezoneId: 'Europe/Lisbon' });

  test('sees times in the wallet’s zone', async ({ page }) => {
    await registerWithWallet(page);
    expect(await walletZone(page)).toBe('Europe/Lisbon');
    const current = await page.request.get('/api/wallets/current');
    const { name } = (await current.json()) as { name: string };
    const moved = await page.request.put('/api/wallets/current', {
      data: { name, zone: 'Europe/Kyiv', displayAsset: null },
    });
    expect(moved.ok()).toBe(true);

    await lateSpending(page);
    await page.goto('/entries');
    await expect(page.locator('main .row').filter({ hasText: 'Пізня покупка' })).toContainText(
      '01:30',
    );
    await expect(page.getByRole('heading', { name: /6 березня/ })).toBeVisible();
  });
});

test.describe('a browser that still names Kyiv «Europe/Kiev»', () => {
  test.use({ timezoneId: 'Europe/Kiev' });

  test('creates the wallet in the supported zone Europe/Kyiv', async ({ page }) => {
    await registerWithWallet(page);
    expect(await walletZone(page)).toBe('Europe/Kyiv');
  });
});
