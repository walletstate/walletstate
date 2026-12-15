import { type Browser, type BrowserContext, type Page, expect, test } from '@playwright/test';

import {
  createAccount,
  expireInvite,
  password,
  registerWithWallet,
  signIn,
  uniqueUser,
} from './helpers';

const joinLink = /\/join#[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;

/** A browser context of its own (cookies, storage) with the same device settings as the test's project. */
async function otherVisitor(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext(test.info().project.use);
  return { context, page: await context.newPage() };
}

/** Registers a user and stops on the first-wallet screen: an account without wallets. */
async function register(page: Page, username = uniqueUser()): Promise<string> {
  await page.goto('/register');
  await fillRegistration(page, username);
  await expect(page).toHaveURL(/\/welcome$/);
  return username;
}

async function fillRegistration(page: Page, username: string): Promise<void> {
  await page.getByLabel("Ім'я користувача").fill(username);
  await page.getByLabel('Як до вас звертатися').fill('Запрошений');
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByLabel('Повторіть пароль').fill(password);
  await page.getByRole('button', { name: 'Зареєструватися' }).click();
}

/** An invitation of the signed-in user's wallet through the API; returns the code without hyphens. */
async function inviteCode(page: Page): Promise<string> {
  const response = await page.request.post('/api/wallets/current/invites');
  expect(response.status()).toBe(201);
  return ((await response.json()) as { code: string }).code;
}

const grouped = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');
const switcher = (page: Page) => page.getByRole('button', { name: /^Гаманець:/ });
const join = (page: Page) => page.getByRole('button', { name: 'Приєднатися', exact: true });

test.describe('wallet membership', () => {
  test('the Owner shares a link, the invited user joins and sees the wallet but cannot rename it', async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    test.skip(test.info().project.name !== 'wide', 'one run of the sharing flow is enough');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await registerWithWallet(page, 'Спільний');
    await createAccount(page, { name: 'Спільна картка' });

    await page.goto('/settings');
    await expect(page.getByLabel('Назва', { exact: true })).toBeEditable();
    await page.getByRole('button', { name: 'Запросити' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Запрошення до гаманця' })).toBeVisible();
    await expect(dialog.getByLabel('Код запрошення')).toHaveText(
      /^\s*[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}\s*$/,
    );
    await expect(dialog).toContainText('і спрацює один раз.');
    await dialog.getByRole('button', { name: 'Скопіювати посилання' }).click();
    await expect(page.getByText('Посилання скопійовано')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link.startsWith(`${baseURL}/join#`)).toBe(true);
    expect(link).toMatch(joinLink);

    const { context: second, page: invited } = await otherVisitor(browser);
    const username = await register(invited);
    await invited.getByRole('link', { name: 'Вийти' }).click();
    await expect(invited).toHaveURL(/\/sign-in$/);

    await invited.goto(link);
    await expect(invited).toHaveURL(/\/sign-in\?return=/);
    await signIn(invited, username);
    await expect(invited).toHaveURL(/\/join#/);
    await expect(invited.getByLabel('Код запрошення')).toHaveValue(link.split('#')[1]!);
    await join(invited).click();
    await expect(invited).toHaveURL(/\/home$/);
    await expect(invited.getByText('Ви приєдналися до гаманця «Спільний»')).toBeVisible();
    await expect(switcher(invited).first()).toBeAttached();

    await invited.goto('/accounts');
    await expect(invited.getByText('Спільна картка')).toBeVisible();
    await invited.goto('/settings');
    const name = invited.getByLabel('Назва', { exact: true });
    await expect(name).toHaveValue('Спільний');
    await expect(name).not.toBeEditable();
    await expect(invited.getByText('Назву змінює лише власник гаманця.')).toBeVisible();
    await expect(invited.getByRole('heading', { name: 'Спільний доступ' })).toBeVisible();
    await second.close();
  });

  test('joining from the switcher with a typed code, a used code and the own link', async ({
    page,
    browser,
  }) => {
    test.skip(test.info().project.name === 'tablet', 'covered by the wide and phone runs');
    await registerWithWallet(page, 'Спільний');
    const code = await inviteCode(page);

    const { context: bContext, page: b } = await otherVisitor(browser);
    await registerWithWallet(b, 'Свій');
    await switcher(b).first().click();
    await b.getByRole('menuitem', { name: 'Приєднатися за кодом' }).click();
    await expect(b).toHaveURL(/\/join$/);
    await expect(b).toHaveTitle(/Приєднатися до гаманця/);
    await b.getByLabel('Код запрошення').fill(code.toLowerCase());
    await join(b).click();
    await expect(b).toHaveURL(/\/home$/);
    await expect(b.getByText('Ви приєдналися до гаманця «Спільний»')).toBeVisible();
    await switcher(b).first().click();
    await expect(b.getByRole('menuitemradio')).toHaveCount(2);
    await b.keyboard.press('Escape');

    const { context: cContext, page: c } = await otherVisitor(browser);
    await registerWithWallet(c, 'Третій');
    await c.goto('/join');
    await c.getByLabel('Код запрошення').fill(grouped(code));
    await join(c).click();
    await expect(c.getByText('Такого коду немає або ним уже скористалися.')).toBeVisible();
    await expect(c).toHaveURL(/\/join$/);

    const own = await inviteCode(page);
    await page.goto(`/join#${grouped(own)}`);
    await expect(page.getByLabel('Код запрошення')).toHaveValue(grouped(own));
    await join(page).click();
    await expect(page.getByText('Ви вже учасник цього гаманця.')).toBeVisible();
    await page.getByRole('button', { name: 'Відкрити гаманець' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await bContext.close();
    await cContext.close();
  });

  test('an invited visitor without an account registers from the link and returns to the join screen', async ({
    page,
    browser,
  }) => {
    test.skip(test.info().project.name === 'tablet', 'covered by the wide and phone runs');
    await registerWithWallet(page, 'Спільний');
    const code = grouped(await inviteCode(page));

    const { context, page: visitor } = await otherVisitor(browser);
    await visitor.goto(`/join#${code}`);
    await expect(visitor).toHaveURL(/\/sign-in\?return=/);
    await visitor.getByRole('link', { name: 'Зареєструватися' }).click();
    await expect(visitor).toHaveURL(/\/register\?return=/);
    await fillRegistration(visitor, uniqueUser());
    await expect(visitor).toHaveURL(new RegExp(`/join#${code}$`));
    await expect(visitor.getByLabel('Код запрошення')).toHaveValue(code);
    await join(visitor).click();
    await expect(visitor).toHaveURL(/\/home$/);
    await expect(visitor.getByText('Ви приєдналися до гаманця «Спільний»')).toBeVisible();
    await context.close();
  });

  test('an expired link shows that the code has expired', async ({ page, browser }) => {
    test.skip(test.info().project.name !== 'wide', 'one run is enough');
    await registerWithWallet(page, 'Спільний');
    const code = await inviteCode(page);
    expireInvite(code);

    const { context, page: visitor } = await otherVisitor(browser);
    await registerWithWallet(visitor, 'Свій');
    await visitor.goto(`/join#${grouped(code)}`);
    await join(visitor).click();
    await expect(
      visitor.getByText('Термін дії коду минув. Попросіть нове запрошення.'),
    ).toBeVisible();
    await expect(visitor).toHaveURL(/\/join#/);
    await context.close();
  });

  test('a user without wallets joins through the link on the first-wallet screen', async ({
    page,
    browser,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'one run is enough');
    await registerWithWallet(page, 'Спільний');
    const code = await inviteCode(page);

    const { context, page: visitor } = await otherVisitor(browser);
    await register(visitor);
    await visitor.getByRole('link', { name: 'Приєднатися за кодом' }).click();
    await expect(visitor).toHaveURL(/\/join$/);
    await visitor.getByLabel('Код запрошення').fill(grouped(code));
    await join(visitor).click();
    await expect(visitor).toHaveURL(/\/home$/);
    await expect(visitor.getByText('Ви приєдналися до гаманця «Спільний»')).toBeVisible();
    await switcher(visitor).first().click();
    await expect(visitor.getByRole('menuitemradio')).toHaveCount(1);
    await context.close();
  });
});
