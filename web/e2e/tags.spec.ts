import { type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createFolder,
  createSpending,
  createSubject,
  registerWithWallet,
  seedBooks,
  treeRow,
} from './helpers';

/** The visible «Тег» button of the filter, and the picker it opens (a popover, or a sheet on the phone). */
const tagButton = (page: Page) => page.getByRole('button', { name: 'Тег', exact: true }).first();
const picker = (page: Page) => page.getByRole('dialog', { name: 'Фільтр за тегом' });
const chip = (page: Page) => page.locator('.active-filters .filter-chip');

/** An advanced entry with a tag on the entry and on one posting, written through the API. */
async function createTripEntry(
  page: Page,
  b: Awaited<ReturnType<typeof seedBooks>>,
  description: string,
  tags: { entry?: { key: string; value: string }[]; posting?: { key: string; value: string }[] },
): Promise<string> {
  const response = await page.request.post('/api/entries', {
    data: {
      datetime: new Date().toISOString(),
      description,
      kind: null,
      tags: tags.entry ?? [],
      postings: [
        { account: b.monoBlack, asset: b.uah, amount: '-100', subject: null, tags: [] },
        {
          account: b.groceries,
          asset: b.uah,
          amount: '100',
          subject: null,
          tags: tags.posting ?? [],
        },
      ],
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test('the tag input suggests the keys and values the wallet already uses', async ({ page }) => {
  await registerWithWallet(page);
  await createAccount(page, { name: 'Mono', tags: [{ key: 'bank', value: 'mono' }] });
  await createAccount(page, { name: 'Privat', tags: [{ key: 'bank', value: 'privat' }] });
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Новий рахунок' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Назва').fill('Нова картка');

  const tags = dialog.getByLabel('Новий тег');
  const suggestions = dialog.getByRole('listbox').getByRole('option');
  await tags.fill('ba');
  await expect(suggestions).toHaveText([/bank=…/]);
  await suggestions.click();
  await expect(tags).toHaveValue('bank=');
  await tags.fill('bank=p');
  await expect(suggestions).toHaveText([/privat/]);
  await suggestions.click();
  await expect(dialog.locator('.tag-input .tag')).toHaveText([/bankprivat/]);

  await tags.fill('trip=lviv');
  await tags.press('Enter');
  await expect(dialog.locator('.tag-input .tag')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Створити' }).click();
  await expect(page.getByText('Рахунок створено')).toBeVisible();
  await expect(page.locator('.tree-item', { hasText: 'Нова картка' }).locator('.tag')).toHaveCount(
    2,
  );
});

test('a posting tag set on «Розширена» is found from the entry page in «Операції»', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  const id = await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '90',
    description: 'Сільпо',
  });
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '20',
    description: 'Кава',
  });
  await page.goto(`/entries/${id}`);
  await page.getByRole('button', { name: 'Редагувати' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Розширена' }).click();
  const tags = dialog.getByLabel('Теги, рух 2');
  await tags.fill('trip=lviv');
  await tags.press('Enter');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Операції з тегом trip=lviv' }).click();
  await expect(page).toHaveURL(/\/entries\?tag=trip(=|%3D)lviv$/);
  await expect(page.locator('main .row-title')).toHaveText(['Сільпо']);
  await expect(page.locator('main .tag-src')).toHaveText('на русі «Продукти»');
  await expect(chip(page)).toContainText('trip=lviv');

  await chip(page)
    .getByRole('button', { name: /^Прибрати фільтр/ })
    .click();
  await expect(page).toHaveURL(/\/entries$/);
  await expect(page.locator('main .row-title')).toHaveText(['Кава', 'Сільпо']);
});

test('the filter panel sets a key and a value, and a filter with no match offers a reset', async ({
  page,
}) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createTripEntry(page, b, 'Львів', { entry: [{ key: 'trip', value: 'lviv' }] });
  await createTripEntry(page, b, 'Одеса', { entry: [{ key: 'trip', value: 'odesa' }] });
  await page.goto('/entries');
  await expect(page.locator('main .tag-filter')).toHaveCount(0);
  await page.getByRole('button', { name: 'Фільтри', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Фільтри' });
  await sheet.locator('.filter-section-head').filter({ hasText: 'Теги' }).click();
  await sheet.getByRole('button', { name: 'Додати тег' }).click();
  const pop = sheet.locator('.tag-filter-pop');
  await pop.getByRole('textbox', { name: 'Ключ' }).fill('tri');
  await pop.getByRole('option', { name: 'trip' }).click();
  await expect(pop.getByRole('option')).toHaveText(['Будь-яке', 'lviv', 'odesa']);
  await pop.getByRole('option', { name: 'odesa' }).click();
  await expect(page).toHaveURL(/tag=trip(=|%3D)odesa$/);
  await expect(page.locator('main .row-title')).toHaveText(['Одеса']);
  await expect(chip(page)).toContainText('trip=odesa');
  await sheet.getByRole('button', { name: 'Готово' }).click();

  await page.goto('/entries?tag=trip=nowhere');
  await expect(
    page.getByRole('heading', { name: 'Немає операцій за цими фільтрами' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Скинути фільтри' }).first().click();
  await expect(page).toHaveURL(/\/entries$/);
  await expect(page.locator('main .row-title')).toHaveText(['Одеса', 'Львів']);
});

test('a tag on a row joins the filters already on', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createTripEntry(page, b, 'Львів', {
    entry: [
      { key: 'trip', value: 'lviv' },
      { key: 'with', value: 'family' },
    ],
  });
  await createTripEntry(page, b, 'Одеса', { entry: [{ key: 'trip', value: 'odesa' }] });
  await page.goto('/entries?tag=trip=lviv');
  await expect(page.locator('main .row-title')).toHaveText(['Львів']);
  await page.getByRole('button', { name: 'Операції з тегом with=family' }).click();
  await expect(page).toHaveURL(/tag=trip(=|%3D)lviv&tag=with(=|%3D)family$/);
  await expect(page.locator('main .row-title')).toHaveText(['Львів']);
  await expect(chip(page)).toHaveText([/Тег:\s*trip=lviv/, /Тег:\s*with=family/]);
});

test('the register is filtered and keeps the real balance', async ({ page }) => {
  await registerWithWallet(page);
  const b = await seedBooks(page);
  await createSpending(page, {
    account: b.monoBlack,
    category: b.groceries,
    asset: b.uah,
    amount: '10',
    description: 'Без тегу',
    datetime: '2026-01-01T10:00:00Z',
  });
  await createTripEntry(page, b, 'З тегом', { entry: [{ key: 'trip', value: 'lviv' }] });
  await page.goto(`/accounts/${b.monoBlack}?tag=trip`);
  await expect(page.locator('main .card.list .row-title')).toHaveText(['З тегом']);
  await expect(page.locator('main .card.list .row-balance')).toContainText('110');
  await expect(chip(page)).toContainText('trip');
});

test('«Рахунки» filtered by the address keeps the folder path and hides the rest', async ({
  page,
}) => {
  await registerWithWallet(page);
  const banks = await createFolder(page, 'Банки');
  await createAccount(page, {
    name: 'Mono Black',
    folder: banks,
    tags: [{ key: 'bank', value: 'mono' }],
  });
  await createAccount(page, { name: 'Готівка' });
  await page.goto('/accounts?tag=bank=mono');
  await expect(page.locator('main .tree-item .tree-label')).toHaveText(['Банки', 'Mono Black']);
  await expect(page.getByText('Системні рахунки')).toHaveCount(0);
  await page.goto('/accounts?tag=bank=nobody');
  await expect(page.getByRole('heading', { name: 'Немає рахунків з цим тегом' })).toBeVisible();
  await page.getByRole('button', { name: 'Скинути фільтр' }).first().click();
  await expect(page).toHaveURL(/\/accounts$/);
  await expect(treeRow(page, 'Готівка')).toBeVisible();
});

test("«Об'єкти» filtered by a key shows the subjects that have it", async ({ page }) => {
  await registerWithWallet(page);
  await createSubject(page, { name: 'Квартира', tags: [{ key: 'city', value: 'kyiv' }] });
  await createSubject(page, { name: 'Дача', tags: [{ key: 'city', value: 'irpin' }] });
  await createSubject(page, { name: 'Авто' });
  await page.goto('/subjects?tag=city');
  await expect(page.locator('main .tree-item .tree-label')).toHaveText(['Квартира', 'Дача']);
  await expect(chip(page)).toContainText('city');
});

test('a category tab says no category has the tag', async ({ page }) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await page.goto('/categories/expenses?tag=bank=mono');
  await expect(page.getByRole('heading', { name: 'Немає категорій з цим тегом' })).toBeVisible();
});

test('the picker takes focus in, closes on Escape and gives focus back to «Тег»', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await createAccount(page, { name: 'Mono', tags: [{ key: 'bank', value: 'mono' }] });
  await page.goto('/accounts');
  const button = tagButton(page);
  await button.click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(picker(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.locator('a .tag-link')).toHaveCount(0);
});
