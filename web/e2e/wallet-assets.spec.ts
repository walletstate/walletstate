import { type Page, expect, test } from '@playwright/test';

import {
  createAsset,
  createFolder,
  createGlobalAsset,
  dragRow,
  makeAdmin,
  registerWithWallet,
  treeRow,
} from './helpers';

/** A short suffix no other test or run uses, so searches find only this test's assets. */
const unique = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

const labels = (page: Page) => page.locator('main .tree-item .tree-label');

async function itemMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з активом ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function folderMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з папкою ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Registers a member who is an administrator, so the test can add global assets to the catalogue. */
async function registerAdmin(page: Page): Promise<void> {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
}

test('a new wallet has no assets and offers the catalogue and an own asset', async ({ page }) => {
  await registerWithWallet(page);
  await page.goto('/assets');
  await expect(page.getByRole('heading', { name: 'У гаманці ще немає активів' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Додати з каталогу' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Створити свій актив' })).toBeVisible();
});

test('member enables global assets from the catalogue; they are marked enabled', async ({
  page,
}) => {
  await registerAdmin(page);
  const u = unique();
  await createGlobalAsset(page, { type: 'Fiat', ticker: `UAH-${u}`, name: `Гривня ${u}` });
  await createGlobalAsset(page, { type: 'Fiat', ticker: `USD-${u}`, name: `Долар ${u}` });
  await page.goto('/assets');

  await page.getByRole('button', { name: 'Додати з каталогу' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Пошук активів').fill(u);
  await dialog.getByRole('button', { name: `Увімкнути UAH-${u}` }).click();
  await expect(dialog.locator('.row', { hasText: `Гривня ${u}` })).toContainText('Увімкнено');
  await dialog.getByRole('button', { name: `Увімкнути USD-${u}` }).click();
  await expect(dialog.locator('.row', { hasText: `Долар ${u}` })).toContainText('Увімкнено');
  await dialog.getByRole('button', { name: 'Готово' }).click();
  await expect(labels(page)).toHaveText([`Гривня ${u}`, `Долар ${u}`]);
  await expect(treeRow(page, `Гривня ${u}`)).toHaveCSS('--depth', '0');

  await page.reload();
  await page.getByRole('button', { name: 'Додати з каталогу' }).first().click();
  await page.getByRole('dialog').getByLabel('Пошук активів').fill(u);
  await expect(page.getByRole('dialog').locator('.row', { hasText: `Гривня ${u}` })).toContainText(
    'Увімкнено',
  );
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Увімкнути' })).toHaveCount(0);
});

test('member creates an own asset that is enabled at once, last at the top level', async ({
  page,
}) => {
  await registerWithWallet(page);
  const u = unique();
  await createAsset(page, { type: 'Fiat', ticker: `UAH-${u}`, name: `Гривня ${u}` });
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Створити свій актив' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Тип', { exact: true }).selectOption('RealEstate');
  await dialog.getByLabel('Тікер').fill(`FLAT-${u}`);
  await dialog.getByLabel('Назва').fill(`Квартира ${u}`);
  await dialog.getByRole('button', { name: 'Додати', exact: true }).click();
  await expect(page.getByText(`Актив «Квартира ${u}» додано`)).toBeVisible();
  await expect(labels(page)).toHaveText([`Гривня ${u}`, `Квартира ${u}`]);
  await expect(treeRow(page, `Квартира ${u}`)).toContainText('Свій');
});

test('member files assets in a folder by drag and drop and by dialog; the order survives a reload', async ({
  page,
  isMobile,
}) => {
  await registerWithWallet(page);
  const u = unique();
  await createAsset(page, { type: 'Crypto', ticker: `BTC-${u}`, name: `Біткоїн ${u}` });
  await createAsset(page, { type: 'Crypto', ticker: `ETH-${u}`, name: `Ethereum ${u}` });
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Нова папка' }).first().click();
  await page.getByRole('dialog').getByLabel('Назва').fill('Крипта');
  await page.getByRole('dialog').getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(labels(page)).toHaveText(['Крипта', `Біткоїн ${u}`, `Ethereum ${u}`]);

  if (!isMobile) {
    await dragRow(page, `Біткоїн ${u}`, 'Крипта', 0.5);
  } else {
    await itemMenu(page, `Біткоїн ${u}`, 'Перемістити…');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: 'Крипта' }).check();
    await dialog.getByRole('button', { name: 'Перемістити', exact: true }).click();
  }
  await expect(labels(page)).toHaveText(['Крипта', `Біткоїн ${u}`, `Ethereum ${u}`]);
  await expect(treeRow(page, `Біткоїн ${u}`)).toHaveCSS('--depth', '1');
  await expect(treeRow(page, `Ethereum ${u}`)).toHaveCSS('--depth', '0');

  await itemMenu(page, `Ethereum ${u}`, 'Перемістити…');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Перемістити актив' })).toBeVisible();
  await dialog.getByRole('radio', { name: 'Крипта' }).check();
  await dialog.getByLabel('Позиція').selectOption({ label: 'Першим' });
  await dialog.getByRole('button', { name: 'Перемістити', exact: true }).click();
  await expect(labels(page)).toHaveText(['Крипта', `Ethereum ${u}`, `Біткоїн ${u}`]);
  await expect(treeRow(page, `Ethereum ${u}`)).toHaveCSS('--depth', '1');

  await expect
    .poll(async () => {
      const list = (await (await page.request.get('/api/wallet-assets')).json()) as {
        asset: { ticker: string };
      }[];
      return list.map((w) => w.asset.ticker);
    })
    .toEqual([`ETH-${u}`, `BTC-${u}`]);
  await page.reload();
  await expect(labels(page)).toHaveText(['Крипта', `Ethereum ${u}`, `Біткоїн ${u}`]);
});

test('an asset is never dropped between folders', async ({ page, isMobile }) => {
  test.skip(isMobile, 'dragging is for wide pointer layouts; phones use the move dialog');
  await registerWithWallet(page);
  const u = unique();
  const crypto = await createFolder(page, 'Крипта', undefined, 'Assets');
  await createFolder(page, 'ОВДП', undefined, 'Assets');
  await createAsset(page, { type: 'Crypto', ticker: `BTC-${u}`, name: `Біткоїн ${u}` });
  await page.goto('/assets');
  expect(crypto).toBeTruthy();

  const source = (await treeRow(page, `Біткоїн ${u}`).boundingBox())!;
  const target = (await treeRow(page, 'ОВДП').boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2 - 12, {
    steps: 4,
  });
  await page.mouse.move(target.x + target.width / 2, target.y + target.height * 0.9, { steps: 12 });
  await page.mouse.up();
  await expect(labels(page)).toHaveText(['Крипта', 'ОВДП', `Біткоїн ${u}`]);
  await expect(treeRow(page, `Біткоїн ${u}`)).toHaveCSS('--depth', '0');
});

test('member gives an asset a name in the wallet', async ({ page }) => {
  await registerWithWallet(page);
  const u = unique();
  await createAsset(page, { type: 'Fiat', ticker: `USD-${u}`, name: `Долар США ${u}` });
  await page.goto('/assets');
  await itemMenu(page, `Долар США ${u}`, 'Налаштувати');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Назва в гаманці').fill(`Долар ${u}`);
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(labels(page)).toHaveText([`Долар ${u}`]);
  await expect(treeRow(page, `Долар ${u}`)).toContainText(`USD-${u}`);

  await page.reload();
  await expect(treeRow(page, `Долар ${u}`)).toContainText(`USD-${u}`);
});

test('disabled assets are hidden until shown, then enabled again from the tree', async ({
  page,
}) => {
  await registerWithWallet(page);
  const u = unique();
  await createAsset(page, { type: 'Crypto', ticker: `BTC-${u}`, name: `Біткоїн ${u}` });
  await createAsset(page, { type: 'Fiat', ticker: `UAH-${u}`, name: `Гривня ${u}` });
  await page.goto('/assets');

  await itemMenu(page, `Біткоїн ${u}`, 'Вимкнути');
  await expect(labels(page)).toHaveText([`Гривня ${u}`]);
  await page.getByRole('switch', { name: 'Показати вимкнені' }).click();
  await expect(labels(page)).toHaveText([`Біткоїн ${u}`, `Гривня ${u}`]);
  await expect(treeRow(page, `Біткоїн ${u}`)).toContainText('Вимкнено');
  await expect(treeRow(page, `Біткоїн ${u}`)).toHaveClass(/is-retired/);

  await page.getByRole('button', { name: `Увімкнути Біткоїн ${u}` }).click();
  await expect(treeRow(page, `Біткоїн ${u}`)).not.toContainText('Вимкнено');
  await expect(treeRow(page, `Біткоїн ${u}`)).not.toHaveClass(/is-retired/);
});

/** Picks the reporting currency on «Налаштування» and saves. */
async function pickReporting(page: Page, label: string): Promise<void> {
  await page.goto('/settings');
  await page.getByLabel('Валюта звітності').selectOption({ label });
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByText('Налаштування збережено')).toBeVisible();
}

test('the reporting currency cannot be disabled until another is picked on «Налаштування»', async ({
  page,
}) => {
  await registerWithWallet(page);
  const u = unique();
  await createAsset(page, { type: 'Fiat', ticker: `UAH-${u}`, name: `Гривня ${u}` });
  await createAsset(page, { type: 'Fiat', ticker: `USD-${u}`, name: `Долар ${u}` });
  await page.goto('/assets');
  await expect(page.getByLabel('Валюта звітності')).toHaveCount(0);

  await page.goto('/settings');
  await expect(page.getByLabel('Валюта звітності')).toHaveValue('');
  await pickReporting(page, `UAH-${u} · Гривня ${u}`);
  await page.reload();
  await expect(page.getByLabel('Валюта звітності')).not.toHaveValue('');

  await page.goto('/assets');
  await expect(treeRow(page, `Гривня ${u}`)).toContainText('Валюта звітності');
  await itemMenu(page, `Гривня ${u}`, 'Вимкнути');
  await expect(
    page.getByText(
      'Це валюта звітності. Спершу оберіть іншу на сторінці «Налаштування» або «Не вибрано».',
    ),
  ).toBeVisible();
  await expect(treeRow(page, `Гривня ${u}`)).not.toContainText('Вимкнено');

  await pickReporting(page, `USD-${u} · Долар ${u}`);
  await page.goto('/assets');
  await itemMenu(page, `Гривня ${u}`, 'Вимкнути');
  await expect(labels(page)).toHaveText([`Долар ${u}`]);

  await pickReporting(page, 'Не вибрано');
  await page.goto('/assets');
  await itemMenu(page, `Долар ${u}`, 'Вимкнути');
  await expect(page.getByRole('heading', { name: 'Усе тут вимкнено' })).toBeVisible();
});

test('the account dialog offers only the wallet’s enabled assets', async ({ page }) => {
  await registerAdmin(page);
  const u = unique();
  await createAsset(page, { type: 'Fiat', ticker: `UAH-${u}`, name: `Гривня ${u}` });
  const off = await createAsset(page, { type: 'Fiat', ticker: `OFF-${u}`, name: `Вимкнена ${u}` });
  await createGlobalAsset(page, { type: 'Fiat', ticker: `NEW-${u}`, name: `Нова ${u}` });
  const response = await page.request.post(`/api/wallet-assets/${off}/disable`);
  expect(response.status()).toBe(200);

  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Новий рахунок' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Назва').fill('Wise');
  const picker = dialog.getByLabel('Знайти серед активів гаманця');
  await picker.fill(u);
  await expect(dialog.getByRole('option', { name: new RegExp(`UAH-${u}`) })).toBeVisible();
  await expect(dialog.getByRole('option', { name: new RegExp(`OFF-${u}`) })).toHaveCount(0);
  await expect(dialog.getByRole('option', { name: new RegExp(`NEW-${u}`) })).toHaveCount(0);
  await expect(
    dialog.getByRole('link', { name: 'Немає потрібного? Активи гаманця' }),
  ).toBeVisible();
  await dialog.getByRole('option', { name: new RegExp(`UAH-${u}`) }).click();
  await dialog.getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(page.getByText('Рахунок створено')).toBeVisible();
});

test('a folder with assets cannot be deleted; the explanation counts disabled ones', async ({
  page,
}) => {
  await registerWithWallet(page);
  const u = unique();
  const crypto = await createFolder(page, 'Крипта', undefined, 'Assets');
  const id = await createAsset(page, { type: 'Crypto', ticker: `BTC-${u}`, name: `Біткоїн ${u}` });
  const moved = await page.request.put(`/api/wallet-assets/${id}`, { data: { folder: crypto } });
  expect(moved.status()).toBe(200);
  const disabled = await page.request.post(`/api/wallet-assets/${id}/disable`);
  expect(disabled.status()).toBe(200);
  await page.goto('/assets');
  await page.getByRole('switch', { name: 'Показати вимкнені' }).click();

  await folderMenu(page, 'Крипта', 'Видалити');
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Папку «Крипта» не можна видалити' }),
  ).toBeVisible();
  await expect(dialog).toContainText('1 актив');
  await expect(dialog).toContainText(`Біткоїн ${u}`);
  await expect(dialog.getByRole('button', { name: 'Видалити' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Зрозуміло' }).click();
  await expect(labels(page)).toHaveText(['Крипта', `Біткоїн ${u}`]);
});

test('the asset page offers the wallet settings of an enabled asset and enabling for others', async ({
  page,
}) => {
  await registerAdmin(page);
  const u = unique();
  const own = await createAsset(page, { type: 'Fiat', ticker: `UAH-${u}`, name: `Гривня ${u}` });
  const global = await createGlobalAsset(page, {
    type: 'Fiat',
    ticker: `HUF-${u}`,
    name: `Форинт ${u}`,
  });

  await page.goto(`/assets/${own}`);
  await expect(page.getByText('У гаманці', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Налаштувати' }).click();
  await page.getByRole('dialog').getByLabel('Назва в гаманці').fill(`Гривня-${u}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText(`Гривня-${u}`, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Вимкнути' }).click();
  await expect(page.getByText('Вимкнено', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Увімкнути' }).click();
  await expect(page.getByRole('button', { name: 'Вимкнути' })).toBeVisible();

  await page.goto(`/assets/${global}`);
  await expect(page.getByText('Актив не увімкнено в цьому гаманці.')).toBeVisible();
  await page.getByRole('button', { name: 'Увімкнути' }).click();
  await expect(page.getByRole('button', { name: 'Налаштувати' })).toBeVisible();
});

test('an asset opens from «Активи» and back returns there', async ({ page }) => {
  await registerWithWallet(page);
  const u = unique();
  const name = `Квартира ${u}`;
  await createAsset(page, { type: 'RealEstate', ticker: `FLAT-${u}`, name });
  await page.goto('/assets');
  await itemMenu(page, name, 'Відкрити в каталозі');
  await expect(page).toHaveURL(/\/assets\/\d+$/);
  await page.locator('.topbar a.icon-btn, .topbar a.topbar-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/assets$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Активи');
});
