import { type Locator, type Page, expect, test } from '@playwright/test';

import { createFolder, netWorthShown, registerWithWallet } from './helpers';

const row = (page: Page, name: string): Locator =>
  page.locator('.tree-item').filter({
    has: page.locator('.tree-label', { hasText: new RegExp(`^${name}$`) }),
  });

const labels = (page: Page) => page.locator('main .tree-item .tree-label');

async function menu(page: Page, name: string, item: string): Promise<void> {
  await row(page, name).hover();
  await page.getByRole('button', { name: `Дії з папкою ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function fill(page: Page, name: string, submit: string): Promise<void> {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Назва').fill(name);
  await dialog.getByRole('button', { name: submit, exact: true }).click();
}

/** Drags a row onto another one: `at` is the share of the target's height the pointer ends on. */
async function drag(page: Page, from: string, to: string, at: number): Promise<void> {
  const source = (await row(page, from).boundingBox())!;
  const target = (await row(page, to).boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2 + 12, {
    steps: 4,
  });
  await page.mouse.move(target.x + target.width / 2, target.y + target.height * at, { steps: 12 });
  await page.mouse.up();
}

test('empty accounts screen', async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/accounts');
  await expect(page.getByRole('heading', { name: 'Рахунків ще немає' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Нова папка' })).toBeVisible();
});

test('member creates a folder and a subfolder; a taken name is shown on the field', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Нова папка' }).click();
  await fill(page, 'Банки', 'Створити');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Папку створено')).toBeVisible();
  await expect(labels(page)).toHaveText(['Банки']);

  await menu(page, 'Банки', 'Нова підпапка');
  await expect(page.getByRole('dialog')).toContainText('У папці «Банки»');
  await fill(page, 'Monobank', 'Створити');
  await expect(labels(page)).toHaveText(['Банки', 'Monobank']);

  await page.getByRole('button', { name: 'Нова папка' }).click();
  await fill(page, 'банки', 'Створити');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Папка з такою назвою тут уже є.')).toBeVisible();
  await expect(dialog).toBeVisible();
});

test('member renames a folder', async ({ page }) => {
  await registerWithWallet(page);
  await createFolder(page, 'Банки');
  await page.goto('/accounts');
  await menu(page, 'Банки', 'Перейменувати');
  await expect(page.getByRole('dialog').getByLabel('Назва')).toHaveValue('Банки');
  await fill(page, 'Банки й картки', 'Зберегти');
  await expect(labels(page)).toHaveText(['Банки й картки']);
});

test('member reorders and moves by drag and drop; the order survives a reload', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'dragging is for wide pointer layouts; phones use the move dialog');
  await registerWithWallet(page);
  const banks = await createFolder(page, 'Банки');
  const mono = await createFolder(page, 'Monobank', banks);
  await createFolder(page, 'Депозити');
  await createFolder(page, 'Архів');
  await page.goto('/accounts');
  await expect(labels(page)).toHaveText(['Банки', 'Monobank', 'Депозити', 'Архів']);
  await netWorthShown(page);

  await drag(page, 'Депозити', 'Банки', 0.1);
  await expect(labels(page)).toHaveText(['Депозити', 'Банки', 'Monobank', 'Архів']);

  // The tree is updated before the server answers, and a reload would cancel the request.
  const moved = page.waitForResponse((r) => r.url().endsWith(`/folders/${mono}/move`));
  await drag(page, 'Monobank', 'Архів', 0.5);
  await expect(labels(page)).toHaveText(['Депозити', 'Банки', 'Архів', 'Monobank']);
  await expect(row(page, 'Monobank')).toHaveCSS('--depth', '1');

  expect((await moved).ok()).toBe(true);
  await page.reload();
  await expect(labels(page)).toHaveText(['Депозити', 'Банки', 'Архів', 'Monobank']);
  await expect(row(page, 'Monobank')).toHaveCSS('--depth', '1');
});

test('a folder cannot be dragged into its own subfolder', async ({ page, isMobile }) => {
  test.skip(isMobile, 'dragging is for wide pointer layouts; phones use the move dialog');
  await registerWithWallet(page);
  const banks = await createFolder(page, 'Банки');
  await createFolder(page, 'Monobank', banks);
  await createFolder(page, 'Депозити');
  await page.goto('/accounts');
  await expect(labels(page)).toHaveText(['Банки', 'Monobank', 'Депозити']);
  await netWorthShown(page);

  const source = (await row(page, 'Банки').boundingBox())!;
  const target = (await row(page, 'Monobank').boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2 + 12, {
    steps: 4,
  });
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  await expect(row(page, 'Monobank')).toHaveClass(/no-drop/);
  await expect(row(page, 'Monobank')).not.toHaveClass(/drop-target/);
  await expect(row(page, 'Депозити')).not.toHaveClass(/no-drop/);
  await page.mouse.up();

  await expect(labels(page)).toHaveText(['Банки', 'Monobank', 'Депозити']);
  await expect(row(page, 'Monobank')).toHaveCSS('--depth', '1');
  await page.reload();
  await expect(labels(page)).toHaveText(['Банки', 'Monobank', 'Депозити']);
  await expect(row(page, 'Monobank')).toHaveCSS('--depth', '1');
});

test('member moves a folder with the dialog; invalid targets are not offered', async ({ page }) => {
  await registerWithWallet(page);
  const banks = await createFolder(page, 'Банки');
  const mono = await createFolder(page, 'Monobank', banks);
  await createFolder(page, 'Картки', mono);
  await createFolder(page, 'Депозити');
  await page.goto('/accounts');

  await menu(page, 'Банки', 'Перемістити…');
  const targets = page.getByRole('dialog').getByRole('radiogroup').locator('.tree-label');
  await expect(targets).toHaveText(['Верхній рівень', 'Депозити']);
  await page.getByRole('dialog').getByRole('button', { name: 'Скасувати' }).click();

  await menu(page, 'Monobank', 'Перемістити…');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Верхній рівень' }).check();
  await dialog.getByLabel('Позиція на верхньому рівні').selectOption({ label: 'Першою' });
  await dialog.getByRole('button', { name: 'Перемістити', exact: true }).click();
  await expect(labels(page)).toHaveText(['Monobank', 'Картки', 'Банки', 'Депозити']);
  await expect(row(page, 'Monobank')).toHaveCSS('--depth', '0');
});

test('member deletes an empty folder; deleting a folder with subfolders is explained', async ({
  page,
}) => {
  await registerWithWallet(page);
  const banks = await createFolder(page, 'Банки');
  await createFolder(page, 'Monobank', banks);
  await createFolder(page, 'Готівка');
  await page.goto('/accounts');

  await menu(page, 'Банки', 'Видалити');
  const blocked = page.getByRole('dialog');
  await expect(
    blocked.getByRole('heading', { name: 'Папку «Банки» не можна видалити' }),
  ).toBeVisible();
  await expect(blocked).toContainText('Monobank');
  await expect(blocked.getByRole('button', { name: 'Видалити' })).toHaveCount(0);
  await blocked.getByRole('button', { name: 'Зрозуміло' }).click();
  await expect(labels(page)).toHaveText(['Банки', 'Monobank', 'Готівка']);

  await menu(page, 'Готівка', 'Видалити');
  const confirm = page.getByRole('dialog');
  await expect(confirm.getByRole('heading', { name: 'Видалити папку «Готівка»?' })).toBeVisible();
  await confirm.getByRole('button', { name: 'Видалити', exact: true }).click();
  await expect(labels(page)).toHaveText(['Банки', 'Monobank']);
  await expect(page.getByText('Папку видалено')).toBeVisible();
});
