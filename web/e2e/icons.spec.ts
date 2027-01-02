import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  closePicker,
  createAsset,
  createSubject,
  makeAdmin,
  openDialog,
  pickerPanel,
  registerWithWallet,
  treeRow,
  uniqueSuffix,
} from './helpers';

/** A valid 1×1 PNG with trailing bytes no other test uses, so every upload is a new picture. */
function png(): Buffer {
  const base = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAfbLI3wAAAABJRU5ErkJggg==',
    'base64',
  );
  return Buffer.concat([base, Buffer.from(`${Date.now()}-${Math.random()}`)]);
}

async function openPicker(page: Page): Promise<void> {
  await openDialog(page).getByRole('button', { name: 'Іконка', exact: true }).click();
  await expect(pickerPanel(page)).toBeVisible();
}

async function chooseFile(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await pickerPanel(page).locator('input[type="file"]').setInputFiles(file);
}

async function addKeyword(scope: Locator, word: string): Promise<void> {
  const input = scope.getByLabel('Нове ключове слово');
  await input.fill(word);
  await input.press('Enter');
}

/** Uploads a wallet icon through the API as the signed-in user; returns its id. */
async function uploadIcon(page: Page, purposes: string[], keywords: string[]): Promise<string> {
  const response = await page.request.post('/api/icons', {
    data: { contentType: 'image/png', content: png().toString('base64'), purposes, keywords },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function pictureLoaded(img: Locator): Promise<void> {
  await expect
    .poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0))
    .toBe(true);
}

test('member uploads an icon from the category dialog; it is saved and shown in the tree and on the category page', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова категорія' }).first().click();
  const dialog = openDialog(page);
  await dialog.getByLabel('Назва').fill('Кіт');
  await openPicker(page);
  await chooseFile(page, { name: 'cat.png', mimeType: 'image/png', buffer: png() });
  await expect(pickerPanel(page).getByRole('heading', { name: 'Нова іконка' })).toBeVisible();
  await expect(pickerPanel(page)).toContainText('Призначення: «Категорії»');
  await addKeyword(pickerPanel(page), 'кіт');
  await pickerPanel(page).getByRole('button', { name: 'Завантажити', exact: true }).click();
  await closePicker(page);
  await expect(dialog.locator('.pic-field-name')).toHaveText('кіт');
  await dialog.getByRole('button', { name: 'Створити' }).click();
  await expect(page.getByText('Категорію створено')).toBeVisible();

  const row = treeRow(page, 'Кіт');
  await expect(row.locator('img.ent-icon')).toBeVisible();
  await pictureLoaded(row.locator('img.ent-icon'));
  await row.locator('a.tree-label').click();
  await expect(page).toHaveURL(/\/accounts\/\d+$/);
  await expect(page.locator('main img.ent-icon')).toBeVisible();
});

test('a picture of the full 100 KB is uploaded through the picker', async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова категорія' }).first().click();
  await openPicker(page);
  const head = png();
  const big = Buffer.concat([head, Buffer.alloc(102_400 - head.length, 7)]);
  await chooseFile(page, { name: 'big.png', mimeType: 'image/png', buffer: big });
  await addKeyword(pickerPanel(page), 'великий');
  await pickerPanel(page).getByRole('button', { name: 'Завантажити' }).click();
  await closePicker(page);
  await expect(openDialog(page).locator('.pic-field-name')).toHaveText('великий');
});

test('a wrong file in the picker shows the error and keeps the selection', async ({ page }) => {
  await registerWithWallet(page);
  await uploadIcon(page, ['Categories'], ['мій-вибір']);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова категорія' }).first().click();
  await openPicker(page);
  await pickerPanel(page).getByRole('radio', { name: 'мій-вибір' }).click();
  await closePicker(page);
  await openPicker(page);
  await chooseFile(page, {
    name: 'big.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.alloc(300 * 1024, 1),
  });
  await expect(pickerPanel(page).getByRole('alert')).toHaveText(
    'Файл не підходить: PNG, JPEG, WebP, AVIF або SVG до 100 КБ.',
  );
  await expect(pickerPanel(page).getByRole('radio', { name: 'мій-вибір' })).toBeChecked();
});

test("member edits a wallet icon's keywords in the picker and finds it by a part of one", async ({
  page,
}) => {
  await registerWithWallet(page);
  await uploadIcon(page, ['Categories'], ['монобанк']);
  await uploadIcon(page, ['Categories'], ['приват']);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова категорія' }).first().click();
  await openPicker(page);
  await pickerPanel(page).getByRole('radio', { name: 'монобанк' }).click();
  await closePicker(page);
  await openPicker(page);
  await pickerPanel(page).getByRole('button', { name: 'Редагувати' }).click();
  await expect(pickerPanel(page).getByRole('heading', { name: 'Редагувати іконку' })).toBeVisible();
  await addKeyword(pickerPanel(page), 'кешбек');
  await pickerPanel(page).getByRole('button', { name: 'Зберегти' }).click();
  await pickerPanel(page).getByLabel('Пошук іконки').fill('кеш');
  await expect(pickerPanel(page).getByRole('radio', { name: 'монобанк' })).toBeVisible();
  await expect(pickerPanel(page).getByRole('radio', { name: 'приват' })).toHaveCount(0);
});

test('member sets an icon on a wallet asset and on a subject; an asset without one keeps its ticker chip', async ({
  page,
}) => {
  await registerWithWallet(page);
  const u = uniqueSuffix().toUpperCase().slice(0, 4);
  await createAsset(page, { type: 'Fiat', ticker: `A${u}`, name: `Перший ${u}` });
  await createAsset(page, { type: 'Fiat', ticker: `B${u}`, name: `Другий ${u}` });
  await createSubject(page, { name: `Дача ${u}` });
  await uploadIcon(page, ['Assets'], [`актив-${u}`]);
  await uploadIcon(page, ['Subjects'], [`дача-${u}`]);

  await page.goto('/assets');
  await treeRow(page, `Перший ${u}`).hover();
  await page.getByRole('button', { name: `Дії з активом Перший ${u}` }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  await openPicker(page);
  await pickerPanel(page)
    .getByRole('radio', { name: `актив-${u}` })
    .click();
  await closePicker(page);
  await openDialog(page).getByRole('button', { name: 'Зберегти' }).click();
  await expect(treeRow(page, `Перший ${u}`).locator('img.ent-icon')).toBeVisible();
  await expect(treeRow(page, `Перший ${u}`).locator('.chip')).toHaveCount(0);
  await expect(treeRow(page, `Другий ${u}`).locator('.chip')).toHaveText(`B${u}`.slice(0, 3));

  await page.goto('/subjects');
  await treeRow(page, `Дача ${u}`).hover();
  await page.getByRole('button', { name: `Дії з об'єктом Дача ${u}` }).click();
  await page.getByRole('menuitem', { name: 'Редагувати' }).click();
  await openPicker(page);
  await pickerPanel(page)
    .getByRole('radio', { name: `дача-${u}` })
    .click();
  await closePicker(page);
  await openDialog(page).getByRole('button', { name: 'Зберегти' }).click();
  await expect(treeRow(page, `Дача ${u}`).locator('img.ent-icon')).toBeVisible();
});

test('an administrator uploads a global icon for assets; a member finds it by its keyword in the first group', async ({
  page,
}) => {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
  const u = uniqueSuffix();
  await createAsset(page, {
    type: 'Crypto',
    ticker: `X${u.slice(0, 4).toUpperCase()}`,
    name: `Монета ${u}`,
  });

  await page.goto('/admin/icons');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Іконки');
  await page
    .locator('main input[type="file"]')
    .setInputFiles({ name: 'coin.png', mimeType: 'image/png', buffer: png() });
  const dialog = openDialog(page);
  await expect(dialog.getByRole('heading', { name: 'Завантажити глобальну іконку' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Активи', exact: true }).click();
  await addKeyword(dialog, `біткоїн-${u}`);
  await dialog.getByRole('button', { name: 'Завантажити', exact: true }).click();
  await page.getByLabel('Фільтр іконок').fill(`біткоїн-${u}`);
  await expect(page.locator('.ic-card')).toHaveCount(1);
  await expect(page.locator('.ic-card.selected .ic-kw')).toHaveText(`біткоїн-${u}`);
  await expect(page.locator('.ic-card.selected .ic-sub').first()).toHaveText('Активи');

  await page.goto('/assets');
  await treeRow(page, `Монета ${u}`).hover();
  await page.getByRole('button', { name: `Дії з активом Монета ${u}` }).click();
  await page.getByRole('menuitem', { name: 'Налаштувати' }).click();
  await openPicker(page);
  await pickerPanel(page).getByLabel('Пошук іконки').fill(`біткоїн-${u}`);
  const first = pickerPanel(page).locator('.pic-grid').first();
  await expect(first.getByRole('radio', { name: `біткоїн-${u}` })).toBeVisible();
  await expect(pickerPanel(page).locator('.pic-group').first()).toHaveText('Для активів');
  await expect(pickerPanel(page).getByText('Інші', { exact: true })).toHaveCount(0);
});

test('the picker of a custom asset finds the seeded Bitcoin icon by its ticker in the first group', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Створити свій актив' }).first().click();
  await openDialog(page).locator('.pic-field .pic-cell').click();
  await expect(pickerPanel(page)).toBeVisible();
  await pickerPanel(page).getByLabel('Пошук іконки').fill('btc');
  await expect(pickerPanel(page).locator('.pic-group').first()).toHaveText('Для активів');
  await expect(
    pickerPanel(page).locator('.pic-grid').first().getByRole('radio', { name: 'BTC', exact: true }),
  ).toBeVisible();
});

test('the picker of a category finds a seeded category icon by its Ukrainian and English name in the first group', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова категорія' }).first().click();
  await openPicker(page);
  const search = pickerPanel(page).getByLabel('Пошук іконки');
  for (const word of ['кафе', 'cafe']) {
    await search.fill(word);
    await expect(pickerPanel(page).locator('.pic-group').first()).toHaveText('Для категорій');
    await expect(
      pickerPanel(page)
        .locator('.pic-grid')
        .first()
        .getByRole('radio', { name: 'кафе', exact: true }),
    ).toBeVisible();
  }
});

test('the picker loads the pictures of the icons only as they come into view', async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова категорія' }).first().click();
  const pictures = new Set<string>();
  page.on('request', (r) => {
    if (r.resourceType() === 'image' && new URL(r.url()).pathname.startsWith('/api/icons/'))
      pictures.add(r.url());
  });
  await openPicker(page);
  const cells = pickerPanel(page).locator('.pic-cell:not(.none):not(.upload)');
  await pictureLoaded(cells.first().locator('img'));
  const shown = await cells.count();
  expect(shown).toBeGreaterThan(150);
  // The seeded library is hundreds of icons: loading them all at once would hold up the form's own requests.
  expect(pictures.size).toBeLessThan(shown / 2);

  await cells.last().scrollIntoViewIfNeeded();
  await pictureLoaded(cells.last().locator('img'));
});

test("searching a category group's name shows its icons in the first group", async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова категорія' }).first().click();
  await openPicker(page);
  await pickerPanel(page).getByLabel('Пошук іконки').fill('Житло');
  await expect(pickerPanel(page).locator('.pic-group').first()).toHaveText('Для категорій');
  const first = pickerPanel(page).locator('.pic-grid').first();
  await expect(first.getByRole('radio', { name: 'оренда', exact: true })).toBeVisible();
  await expect(first.locator('.pic-cell:not(.none):not(.upload)')).toHaveCount(11);
});
