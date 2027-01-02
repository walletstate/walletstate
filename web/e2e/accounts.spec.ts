import { type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  createAsset,
  createFolder,
  dragRow,
  findAccount,
  folderMenu,
  netWorthShown,
  registerWithWallet,
  treeLabels,
  treeRow,
} from './helpers';

async function accountMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з рахунком ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Own assets with these tickers, so the picker has something to find. */
async function currencies(page: Page): Promise<{ uah: string; usd: string }> {
  const uah = await createAsset(page, { type: 'Fiat', ticker: 'UAH', name: 'Гривня' });
  const usd = await createAsset(page, { type: 'Fiat', ticker: 'USD', name: 'Долар США' });
  return { uah, usd };
}

test('empty tab offers a category and a folder; the accounts tab shows the system accounts', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/categories/expenses');
  await expect(page.getByRole('heading', { name: 'Категорій витрат ще немає' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Нова категорія' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Нова папка' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Системні рахунки' })).toHaveCount(0);

  await page.goto('/accounts');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Рахунків ще немає' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Новий рахунок' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Нова папка' })).toBeVisible();
});

test('system accounts are listed read-only on the accounts tab', async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/accounts');
  const card = page.locator('.card').filter({ hasText: 'Системні рахунки' });
  await expect(card.locator('.row-title')).toHaveText([
    'Конвертація',
    'Початкові залишки',
    'Нерозібране',
  ]);
  await expect(card.getByRole('button')).toHaveCount(0);
});

test('member creates an account in a folder; a taken name is shown on the field', async ({
  page,
}) => {
  await registerWithWallet(page);
  await currencies(page);
  await createFolder(page, 'Банки');
  await page.goto('/accounts');

  await folderMenu(page, 'Банки', 'Новий рахунок тут');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('У папці «Банки»');
  await dialog.getByLabel('Назва').fill('Mono Black');
  for (const ticker of ['UAH', 'USD']) {
    await dialog.getByLabel('Знайти серед активів гаманця').fill(ticker);
    await dialog.getByRole('option', { name: new RegExp(ticker) }).click();
  }
  await dialog.getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Рахунок створено')).toBeVisible();
  await expect(treeLabels(page)).toHaveText(['Банки', 'Mono Black']);
  await expect(treeRow(page, 'Mono Black')).toContainText('UAH · USD');

  await page.getByRole('button', { name: 'Новий рахунок' }).click();
  await page.getByRole('dialog').getByLabel('Назва').fill('mono black');
  await page.getByRole('dialog').getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('Рахунок з такою назвою вже є.')).toBeVisible();
});

test('member creates a liability and an expense category with their own dialogs', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Новий рахунок' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: "Зобов'язання" }).click();
  await dialog.getByLabel('Назва').fill('Кредитка Mono');
  await dialog.getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(treeRow(page, 'Кредитка Mono')).toContainText("Зобов'язання");

  await page.goto('/categories');
  await expect(page).toHaveURL(/\/categories\/income$/);
  await page.getByRole('tab', { name: 'Витрати' }).click();
  await expect(page).toHaveURL(/\/categories\/expenses$/);
  await page.getByRole('button', { name: 'Нова категорія' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await dialog.getByLabel('Назва').fill('Продукти');
  await dialog.getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(treeLabels(page)).toHaveText(['Продукти']);
  await page.getByRole('tab', { name: 'Доходи' }).click();
  await expect(page.getByRole('heading', { name: 'Категорій доходів ще немає' })).toBeVisible();
});

test('member moves an account by drag and drop and by dialog; the order survives a reload', async ({
  page,
  isMobile,
}) => {
  await registerWithWallet(page);
  const mono = await createFolder(page, 'Монобанк');
  const archive = await createFolder(page, 'Архів');
  await createAccount(page, { name: 'Privat', folder: mono });
  await createAccount(page, { name: 'Mono White', folder: mono });
  await page.goto('/accounts');
  await expect(treeLabels(page)).toHaveText(['Монобанк', 'Privat', 'Mono White', 'Архів']);

  if (!isMobile) {
    await netWorthShown(page);
    await dragRow(page, 'Privat', 'Архів', 0.5);
    await expect(treeLabels(page)).toHaveText(['Монобанк', 'Mono White', 'Архів', 'Privat']);
    await expect(treeRow(page, 'Privat')).toHaveCSS('--depth', '1');
    await expect.poll(async () => (await findAccount(page, 'Privat')).folder).toBe(archive);
  } else {
    await accountMenu(page, 'Privat', 'Перемістити…');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: 'Архів' }).check();
    await dialog.getByRole('button', { name: 'Перемістити', exact: true }).click();
  }
  await expect(treeLabels(page)).toHaveText(['Монобанк', 'Mono White', 'Архів', 'Privat']);

  await accountMenu(page, 'Mono White', 'Перемістити…');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Верхній рівень' }).check();
  await dialog.getByLabel('Позиція').selectOption({ label: 'Першим' });
  await dialog.getByRole('button', { name: 'Перемістити', exact: true }).click();
  await expect(treeLabels(page)).toHaveText(['Монобанк', 'Архів', 'Privat', 'Mono White']);
  await expect(treeRow(page, 'Mono White')).toHaveCSS('--depth', '0');
  await expect
    .poll(async () => {
      const { folder, idx } = await findAccount(page, 'Mono White');
      return { folder, idx };
    })
    .toEqual({ folder: null, idx: 0 });

  await page.reload();
  await expect(treeLabels(page)).toHaveText(['Монобанк', 'Архів', 'Privat', 'Mono White']);
});

test('a folder is never dropped among accounts and an account never among folders', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'dragging is for wide pointer layouts; phones use the move dialog');
  await registerWithWallet(page);
  const banks = await createFolder(page, 'Банки');
  await createFolder(page, 'Архів');
  await createAccount(page, { name: 'Privat', folder: banks });
  await page.goto('/accounts');
  await netWorthShown(page);

  const source = (await treeRow(page, 'Архів').boundingBox())!;
  const target = (await treeRow(page, 'Privat').boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2 - 12, {
    steps: 4,
  });
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  await expect(treeRow(page, 'Privat')).toHaveClass(/no-drop/);
  await page.mouse.up();
  await expect(treeLabels(page)).toHaveText(['Банки', 'Privat', 'Архів']);
});

test('member archives an account without confirmation, shows archived ones and restores it', async ({
  page,
}) => {
  await registerWithWallet(page);
  await createAccount(page, { name: 'Privat' });
  await createAccount(page, { name: 'Mono White' });
  await page.goto('/accounts');

  await accountMenu(page, 'Privat', 'Архівувати');
  await expect(page.getByText('Архівовано')).toBeVisible();
  await expect(treeLabels(page)).toHaveText(['Mono White']);

  await page.getByRole('switch', { name: 'Показати архівні' }).click();
  await expect(treeLabels(page)).toHaveText(['Privat', 'Mono White']);
  await expect(treeRow(page, 'Privat')).toContainText('В архіві');
  await expect(treeRow(page, 'Privat')).toHaveClass(/is-retired/);

  await page.reload();
  await expect(treeLabels(page)).toHaveText(['Privat', 'Mono White']);

  await accountMenu(page, 'Privat', 'Відновити');
  await expect(page.getByText('Відновлено з архіву')).toBeVisible();
  await expect(treeRow(page, 'Privat')).not.toContainText('В архіві');
});

test('a folder with accounts cannot be deleted; the explanation counts archived ones', async ({
  page,
}) => {
  await registerWithWallet(page);
  const banks = await createFolder(page, 'Банки');
  await createAccount(page, { name: 'Privat', folder: banks });
  await page.goto('/accounts');
  await accountMenu(page, 'Privat', 'Архівувати');
  await page.getByRole('switch', { name: 'Показати архівні' }).click();

  await folderMenu(page, 'Банки', 'Видалити');
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Папку «Банки» не можна видалити' }),
  ).toBeVisible();
  await expect(dialog).toContainText('1 рахунок');
  await expect(dialog).toContainText('Privat');
  await expect(dialog.getByRole('button', { name: 'Видалити' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Зрозуміло' }).click();
  await expect(treeLabels(page)).toHaveText(['Банки', 'Privat']);
});

test('folders belong to their tab', async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/categories/expenses');
  await page.getByRole('button', { name: 'Нова папка' }).first().click();
  await page.getByRole('dialog').getByLabel('Назва').fill('Їжа');
  await page.getByRole('dialog').getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(treeLabels(page)).toHaveText(['Їжа']);

  await page.getByRole('tab', { name: 'Доходи' }).click();
  await expect(page.getByRole('heading', { name: 'Категорій доходів ще немає' })).toBeVisible();
  await page.getByRole('tab', { name: 'Витрати' }).click();
  await expect(treeLabels(page)).toHaveText(['Їжа']);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Витрати', selected: true })).toBeVisible();
  await page.goto('/accounts');
  await expect(page.getByRole('heading', { name: 'Рахунків ще немає' })).toBeVisible();
});

test('back from a category returns to its tab', async ({ page }) => {
  await registerWithWallet(page);
  await createAccount(page, { name: 'Продукти', type: 'Expense' });
  await page.goto('/categories/expenses');
  await page.getByRole('link', { name: 'Продукти' }).click();
  await expect(page).toHaveURL(/\/accounts\/\d+$/);
  const back = page.locator('.topbar a.icon-btn, .topbar a.topbar-back').filter({ visible: true });
  await expect(back).toHaveAttribute('href', '/categories/expenses');
  await back.click();
  await expect(page).toHaveURL(/\/categories\/expenses$/);
  await expect(page.getByRole('tab', { name: 'Витрати', selected: true })).toBeVisible();
});
