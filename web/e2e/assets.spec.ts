import { type Page, expect, test } from '@playwright/test';

import {
  createAsset,
  createGlobalAsset,
  makeAdmin,
  openUserMenu,
  registerWithWallet,
  treeRow,
  uniqueUser,
} from './helpers';

/** A short suffix no other test or run uses, so searches find only this test's assets. */
const unique = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

async function itemMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з активом ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('member browses and searches the global catalogue in the dialog', async ({ page }) => {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
  const u = unique();
  await createGlobalAsset(page, { type: 'Crypto', ticker: `BTC-${u}`, name: `Біткоїн ${u}` });
  await createGlobalAsset(page, { type: 'Fiat', ticker: `UAH-${u}`, name: `Гривня ${u}` });
  await createAsset(page, { type: 'RealEstate', ticker: `FLAT-${u}`, name: `Квартира ${u}` });

  await page.goto('/settings');
  await expect(page.getByRole('link', { name: /Валюти, крипта й свої активи/ })).toHaveCount(0);
  await page.goto('/assets');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Активи');
  await expect(treeRow(page, `Квартира ${u}`)).toContainText('Свій');

  await page.getByRole('button', { name: 'Додати з каталогу' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await expect(dialog.getByRole('switch')).toHaveCount(0);
  const search = dialog.getByLabel('Пошук активів');
  await search.fill(u);
  await expect(dialog.locator('.row', { hasText: `Біткоїн ${u}` })).toBeVisible();
  await expect(dialog.locator('.row', { hasText: `Гривня ${u}` })).toBeVisible();
  await expect(dialog.locator('.row', { hasText: `Квартира ${u}` })).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Криптовалюта' }).click();
  await expect(dialog.locator('.row', { hasText: `Біткоїн ${u}` })).toBeVisible();
  await expect(dialog.locator('.row', { hasText: `Гривня ${u}` })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Усі типи' }).click();

  await search.fill(`немає-такого-${u}`);
  await expect(dialog.getByRole('heading', { name: 'Нічого не знайдено' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Скинути фільтри' }).click();
  await expect(search).toHaveValue('');
});

test('member creates, edits, archives and restores an own asset; field errors', async ({
  page,
}) => {
  await registerWithWallet(page);
  const u = unique();
  const name = `Квартира ${u}`;
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Створити свій актив' }).first().click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Новий актив' })).toBeVisible();
  await dialog.getByLabel('Тікер').fill(`FLAT-${u}`);
  await dialog.getByLabel('Точність').fill('19');
  await dialog.getByRole('button', { name: 'Додати', exact: true }).click();
  await expect(dialog.getByText('Вкажіть назву.')).toBeVisible();
  await expect(dialog.getByText('Від 0 до 18 знаків.')).toBeVisible();

  await dialog.getByLabel('Назва').fill(name);
  await dialog.getByLabel('Точність').fill('0');
  await dialog.getByLabel('Тип', { exact: true }).selectOption('RealEstate');
  await dialog.getByRole('button', { name: 'Додати', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(`Актив «${name}» додано`)).toBeVisible();
  await expect(treeRow(page, name)).toContainText('Свій');

  await itemMenu(page, name, 'Відкрити в каталозі');
  await expect(page).toHaveURL(/\/assets\/\d+$/);
  await expect(page.getByText('У гаманці', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Редагувати' }).click();
  await expect(dialog.getByRole('heading', { name: 'Редагування активу' })).toBeVisible();
  await dialog.getByLabel('Назва').fill(`${name} (нова)`);
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} (нова)`);

  await page.getByRole('button', { name: 'Архівувати' }).click();
  await expect(page.getByText(`Актив «${name} (нова)» архівовано`)).toBeVisible();
  await page.goBack();
  await expect(treeRow(page, `${name} (нова)`)).toContainText('В архіві');

  await itemMenu(page, `${name} (нова)`, 'Відкрити в каталозі');
  await page.getByRole('button', { name: 'Відновити' }).click();
  await expect(page.getByText(`Актив «${name} (нова)» відновлено`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Архівувати' })).toBeVisible();
});

test('admin manages a global asset; a member of another wallet sees it read-only', async ({
  page,
  browser,
}) => {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
  const u = unique();
  const ticker = `UA-${u}`;
  const name = `Гривня ${u}`;

  await openUserMenu(page);
  await page.getByRole('menuitem', { name: 'Адміністрування' }).click();
  await expect(page).toHaveURL(/\/admin\/assets$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Глобальні активи' })).toBeVisible();

  const fill = async () => {
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Тип', { exact: true }).selectOption('Fiat');
    await dialog.getByLabel('Тікер').fill(ticker);
    await dialog.getByLabel('Назва').fill(name);
    await dialog.getByLabel('Символ').fill('₴');
    await dialog.getByLabel('Точність').fill('2');
    await dialog.getByRole('button', { name: 'Додати ідентифікатор' }).click();
    await dialog.getByLabel('Ключ').fill('iso4217');
    await dialog.getByLabel('Значення').fill(`iso-${u}`);
    return dialog;
  };

  await page.getByRole('button', { name: 'Додати глобальний актив' }).first().click();
  const dialog = await fill();
  await dialog.getByRole('button', { name: 'Додати', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel('Пошук активів').fill(u);
  const adminRow = page.locator('.row', { hasText: name });
  await expect(adminRow).toBeVisible();

  await page.getByRole('button', { name: 'Додати глобальний актив' }).first().click();
  await fill();
  await page.getByRole('button', { name: 'Додати', exact: true }).click();
  await expect(page.getByText('Цей ідентифікатор уже має інший глобальний актив.')).toBeVisible();
  await page.getByRole('button', { name: 'Скасувати' }).click();

  await adminRow.getByRole('button', { name: `Редагувати ${ticker}` }).click();
  const editDialog = page.getByRole('dialog');
  await expect(editDialog.getByLabel('Тип', { exact: true })).toBeDisabled();
  await expect(editDialog.getByLabel('Тип', { exact: true })).toHaveValue('Fiat');
  await expect(
    editDialog.getByText('Тип глобального активу не змінюється після створення.'),
  ).toBeVisible();
  await editDialog.getByRole('button', { name: 'Скасувати' }).click();
  await expect(editDialog).toHaveCount(0);

  await adminRow.getByRole('button', { name: `Архівувати ${ticker}` }).click();
  await expect(adminRow).toContainText('Архівний');
  await adminRow.getByRole('button', { name: `Відновити ${ticker}` }).click();
  await expect(adminRow).not.toContainText('Архівний');

  const member = await browser.newContext({ ...test.info().project.use });
  const other = await member.newPage();
  await registerWithWallet(other, 'Чужий');
  await other.goto('/assets');
  await other.getByRole('button', { name: 'Додати з каталогу' }).first().click();
  await other.getByRole('dialog').getByLabel('Пошук активів').fill(u);
  const catalogueRow = other.getByRole('dialog').locator('.row', { hasText: name });
  await expect(catalogueRow).toContainText('Увімкнути');
  await expect(catalogueRow.getByRole('button', { name: 'Увімкнути' })).toBeVisible();
  await catalogueRow.getByRole('button', { name: 'Увімкнути' }).click();
  await expect(catalogueRow).toContainText('Увімкнено');
  await other.getByRole('button', { name: 'Готово' }).click();
  await treeRow(other, name).hover();
  await other.getByRole('button', { name: `Дії з активом ${name}` }).click();
  await other.getByRole('menuitem', { name: 'Відкрити в каталозі' }).click();
  await expect(other.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(other.getByRole('button', { name: 'Редагувати' })).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Архівувати' })).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Відновити' })).toHaveCount(0);
  await expect(other.getByText('Керувати в адмініструванні')).toHaveCount(0);
  await openUserMenu(other);
  await expect(other.getByRole('menuitem', { name: 'Налаштування' })).toBeVisible();
  await expect(other.getByRole('menuitem', { name: 'Адміністрування' })).toHaveCount(0);
  await other.keyboard.press('Escape');
  await other.goto('/admin/assets');
  await expect(other).toHaveURL(/\/home$/);

  // The admin sees the same asset read-only in the catalogue, with a way to the admin page.
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Додати з каталогу' }).first().click();
  await page.getByRole('dialog').getByLabel('Пошук активів').fill(u);
  await expect(page.getByRole('dialog').locator('.row', { hasText: name })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Готово' }).click();
  await page.goto(`/admin/assets?q=${ticker}`);
  await expect(adminRow).toBeVisible();

  // Leave the shared catalogue as it was found.
  await adminRow.getByRole('button', { name: `Архівувати ${ticker}` }).click();
  await expect(adminRow).toContainText('Архівний');
  await member.close();
});

test('a member without admin rights is sent home from the admin page', async ({ page }) => {
  await registerWithWallet(page, 'Звичайний', uniqueUser('plain'));
  await page.goto('/admin/assets');
  await expect(page).toHaveURL(/\/home$/);
});

test('empty catalogue state in the dialog', async ({ page }) => {
  await registerWithWallet(page);
  // Other tests add global assets to the shared database, so the empty list is stubbed.
  await page.route(/\/api\/assets(\?.*)?$/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { items: [], next: null, prev: null } })
      : route.fallback(),
  );
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Додати з каталогу' }).first().click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Глобальних активів ще немає' }),
  ).toBeVisible();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Створити свій актив' }),
  ).toBeVisible();
});
