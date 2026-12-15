import { expect, test } from '@playwright/test';

import { registerWithWallet } from './helpers';

test.beforeEach(async ({ page }) => {
  await registerWithWallet(page);
});

const destinations = [
  { path: '/home', title: 'Головна', url: /\/home$/ },
  { path: '/entries', title: 'Операції', url: /\/entries$/ },
  { path: '/accounts', title: 'Рахунки', url: /\/accounts$/ },
  { path: '/categories', title: 'Категорії', url: /\/categories\/income$/ },
  { path: '/subjects', title: "Об'єкти", url: /\/subjects$/ },
  { path: '/assets', title: 'Активи', url: /\/assets$/ },
  { path: '/analytics', title: 'Аналітика', url: /\/analytics$/ },
  { path: '/imports', title: 'Імпорт', url: /\/imports$/ },
  { path: '/settings', title: 'Налаштування', url: /\/settings$/ },
];

const phoneBar = ['Головна', 'Операції', 'Рахунки', 'Аналітика'];

test('the shell loads on the web origin and shows the server version through the proxy', async ({
  page,
  request,
}) => {
  const version = await (await request.get('/version')).json();
  expect(version.version).toBeTruthy();

  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Головна');
  await page.getByRole('button', { name: 'Меню користувача' }).click();
  await expect(page.getByRole('menu')).toContainText(version.version);
});

test('every destination and «Нова операція» are reachable at this width', async ({ page }) => {
  await page.goto('/home');
  await expect(
    page.getByRole('button', { name: 'Нова операція' }).filter({ visible: true }),
  ).toHaveCount(1);

  for (const d of destinations) {
    const link = page.locator(`a.navlink[href="${d.path}"]`).filter({ visible: true });
    if ((await link.count()) > 0) {
      await link.click();
    } else {
      // Phones keep the other five in the user menu.
      await page.getByRole('button', { name: 'Меню користувача' }).click();
      await page.getByRole('menuitem', { name: d.title }).click();
    }
    await expect(page).toHaveURL(d.url);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(d.title);
  }
});

test('the phone bar holds four destinations and the user menu the other five', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone', 'phone layout only');
  await page.goto('/home');
  await expect(page.locator('.bottombar a.navlink')).toHaveText(phoneBar);
  await page.getByRole('button', { name: 'Меню користувача' }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'Профіль',
    'Категорії',
    "Об'єкти",
    'Активи',
    'Імпорт',
    'Налаштування',
    'Вийти',
  ]);
});

test('the last destination stays reachable on a short window', async ({ page }, info) => {
  test.skip(info.project.name !== 'tablet', 'tablet rail only');
  await page.setViewportSize({ width: 900, height: 420 });
  await page.goto('/home');
  await page.locator('a.navlink[href="/settings"]').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Налаштування');
});

test('a deep link opens the page directly', async ({ page }) => {
  await page.goto('/accounts');
  await expect(page).toHaveTitle('Рахунки — WalletState');
});

test('the theme choice survives a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/home');
  await page.getByRole('button', { name: 'Меню користувача' }).click();
  await page.getByRole('radio', { name: 'Темна', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('an unknown route shows the not-found page with a way home', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { level: 3, name: 'Сторінку не знайдено' })).toBeVisible();
  await page.getByRole('link', { name: 'На головну' }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test('every icon the page and the manifest name is served', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'wide', 'the same files on every width');
  await page.goto('/');
  const href = (selector: string) =>
    page.locator(`head link${selector}`).evaluate((link: HTMLLinkElement) => link.href);

  const manifest = await request.get(await href('[rel="manifest"]'));
  expect(manifest.headers()['content-type']).toBe('application/manifest+json');
  const { name, icons } = await manifest.json();
  expect(name).toBe('WalletState');

  const named: { url: string; type: string; size?: string }[] = [
    { url: await href('[type="image/svg+xml"]'), type: 'image/svg+xml' },
    { url: await href('[rel="icon"][sizes]'), type: 'image/x-icon' },
    { url: await href('[rel="apple-touch-icon"]'), type: 'image/png', size: '180x180' },
    ...icons.map((icon: { src: string; type: string; sizes: string }) => ({
      url: icon.src,
      type: icon.type,
      size: icon.sizes,
    })),
  ];
  for (const { url, type, size } of named) {
    const response = await request.get(url);
    expect(response.headers()['content-type'], url).toBe(type);
    if (size) {
      // Width and height of a PNG sit at a fixed place in its header.
      const png = await response.body();
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, url).toBe(size);
    }
  }
});
