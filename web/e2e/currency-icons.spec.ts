import { type Locator, type Page, expect, test } from '@playwright/test';

import { makeAdmin, registerWithWallet, treeRow } from './helpers';

/** A valid 1×1 PNG with trailing bytes no other test uses, so every upload is a new picture. */
function png(): string {
  const base = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAfbLI3wAAAABJRU5ErkJggg==',
    'base64',
  );
  return Buffer.concat([base, Buffer.from(`${Date.now()}-${Math.random()}`)]).toString('base64');
}

const unique = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

const dialogOf = (page: Page): Locator => page.locator('.cdk-dialog-container');
const panelOf = (page: Page): Locator => page.locator('.pic-panel');

async function openPicker(page: Page): Promise<void> {
  await dialogOf(page).locator('.pic-field .pic-cell').click();
  await expect(panelOf(page)).toBeVisible();
}

/** On a phone the panel stays open after a choice: «Готово» closes it. */
async function closePicker(page: Page): Promise<void> {
  const done = panelOf(page).getByRole('button', { name: 'Готово' });
  await expect
    .poll(async () => (await done.isVisible()) || (await panelOf(page).isHidden()))
    .toBe(true);
  if (await done.isVisible()) await done.click();
  await expect(panelOf(page)).toBeHidden();
}

async function itemMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з активом ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** The picture of a row, once it has loaded. */
async function picture(row: Locator): Promise<string> {
  const img = row.locator('img.ent-icon');
  await expect(img).toBeVisible();
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  return (await img.getAttribute('src')) ?? '';
}

test('a seeded currency enabled from the catalogue shows its icon in «Активи»; a wallet icon overrides it and «Без іконки» brings it back', async ({
  page,
}) => {
  await registerWithWallet(page);
  const u = unique();
  const keyword = `моя-${u}`;
  const uploaded = await page.request.post('/api/icons', {
    data: { contentType: 'image/png', content: png(), purposes: ['Assets'], keywords: [keyword] },
  });
  expect(uploaded.status()).toBe(201);
  const own = ((await uploaded.json()) as { id: string }).id;

  await page.goto('/assets');
  await page.getByRole('button', { name: 'Додати з каталогу' }).first().click();
  const catalogue = page.getByRole('dialog');
  await catalogue.getByLabel('Пошук активів').fill('UAH');
  const catalogueRow = catalogue.locator('.row', { hasText: 'Hryvnia' });
  await expect(catalogueRow).toBeVisible();
  const currencyIcon = await picture(catalogueRow);
  await catalogueRow.getByRole('button', { name: 'Увімкнути UAH' }).click();
  await expect(catalogueRow).toContainText('Увімкнено');
  await catalogue.getByRole('button', { name: 'Готово' }).click();

  const row = treeRow(page, 'Hryvnia');
  await expect(row.locator('.chip')).toHaveCount(0);
  expect(await picture(row)).toBe(currencyIcon);

  await itemMenu(page, 'Hryvnia', 'Налаштувати');
  await openPicker(page);
  await panelOf(page).getByRole('radio', { name: keyword }).click();
  await closePicker(page);
  await dialogOf(page).getByRole('button', { name: 'Зберегти' }).click();
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(row.locator('img.ent-icon')).toHaveAttribute('src', new RegExp(own));

  await itemMenu(page, 'Hryvnia', 'Налаштувати');
  await openPicker(page);
  await panelOf(page).getByRole('radio', { name: 'Без іконки' }).click();
  await closePicker(page);
  await dialogOf(page).getByRole('button', { name: 'Зберегти' }).click();
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(row.locator('img.ent-icon')).toHaveAttribute('src', currencyIcon);

  await itemMenu(page, 'Hryvnia', 'Відкрити в каталозі');
  await expect(page.locator('main img.ent-icon').first()).toHaveAttribute('src', currencyIcon);
});

test('an administrator gives a seeded currency another global icon and sees it on the admin page', async ({
  page,
}, testInfo) => {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
  // The projects run side by side against one database: each edits a currency of its own.
  const code = { wide: 'BWP', tablet: 'BND', phone: 'BTN' }[testInfo.project.name] ?? 'BZD';

  const listed = await page.request.get('/api/admin/icons');
  const icons = (await listed.json()) as { id: string; keywords: string[] }[];
  const iconOf = (keyword: string) => icons.find((i) => i.keywords[0] === keyword)!.id;
  const original = iconOf(code);
  const other = iconOf('USD');

  const found = await page.request.get(`/api/admin/assets?q=${code}&includeRetired=true`);
  const seeded = ((await found.json()) as { items: Record<string, unknown>[] }).items.find(
    (a) => a['ticker'] === code,
  )!;
  const id = String(seeded['id']);
  const name = String(seeded['name']);
  const enabled = await page.request.post('/api/wallet-assets', { data: { asset: id } });
  expect(enabled.status()).toBe(200);

  try {
    await page.goto(`/admin/assets?q=${code}`);
    const row = page.locator('.row', { hasText: `iso4217=${code}` });
    await expect(row.locator('img.ent-icon')).toHaveAttribute('src', new RegExp(original));
    await expect(row.locator('.chip')).toHaveCount(0);

    await row.getByRole('button', { name: `Редагувати ${code}` }).click();
    await openPicker(page);
    await expect(panelOf(page).getByRole('radio', { name: 'Без іконки' })).toBeVisible();
    await panelOf(page).getByLabel('Пошук іконки').fill('USD');
    await panelOf(page).getByRole('radio', { name: 'USD', exact: true }).click();
    await closePicker(page);
    await dialogOf(page).getByRole('button', { name: 'Зберегти' }).click();
    await expect(dialogOf(page)).toHaveCount(0);
    await expect(row.locator('img.ent-icon')).toHaveAttribute('src', new RegExp(other));

    await page.goto('/assets');
    await expect(treeRow(page, name).locator('img.ent-icon')).toHaveAttribute(
      'src',
      new RegExp(other),
    );
  } finally {
    const { id: _id, scope: _scope, ...rest } = seeded;
    const restored = await page.request.put(`/api/admin/assets/${id}`, {
      data: {
        ...rest,
        icon: original,
        identifiers: Object.entries(seeded['identifiers'] as Record<string, string>).map(
          ([key, value]) => ({ key, value }),
        ),
      },
    });
    expect(restored.status()).toBe(200);
  }
});

test('a member enables a seeded cryptocurrency from the catalogue and sees its badge in «Активи»', async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/assets');
  await page.getByRole('button', { name: 'Додати з каталогу' }).first().click();
  const catalogue = page.getByRole('dialog');
  await catalogue.getByRole('button', { name: 'Криптовалюта' }).click();
  await catalogue.getByLabel('Пошук активів').fill('btc');
  const catalogueRow = catalogue.locator('.row', { hasText: /^BitcoinBTC · /u });
  await expect(catalogueRow).toBeVisible();
  await expect(catalogueRow.locator('.chip')).toHaveCount(0);
  const badge = await picture(catalogueRow);
  await catalogueRow.getByRole('button', { name: 'Увімкнути BTC', exact: true }).click();
  await expect(catalogueRow).toContainText('Увімкнено');
  await catalogue.getByRole('button', { name: 'Готово' }).click();

  const row = treeRow(page, 'Bitcoin');
  await expect(row.locator('.chip')).toHaveCount(0);
  expect(await picture(row)).toBe(badge);
});
