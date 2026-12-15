import { expect, test } from '@playwright/test';

import { password, registerWithWallet, signIn, signOut, uniqueUser } from './helpers';

test('sign in and return to the requested page', async ({ page }) => {
  const username = await registerWithWallet(page);
  await signOut(page);
  await page.goto('/accounts');
  await expect(page).toHaveURL(/\/sign-in\?return=%2Faccounts$/);
  await signIn(page, username);
  await expect(page).toHaveURL(/\/accounts$/);
});

test('wrong password message', async ({ page }) => {
  const username = await registerWithWallet(page);
  await signOut(page);
  await signIn(page, username, 'not the password');
  await expect(page.getByRole('alert')).toHaveText("Неправильне ім'я користувача або пароль.");
  await expect(page.getByLabel("Ім'я користувача")).toHaveValue(username);
});

test('registration field errors', async ({ page }) => {
  const username = await registerWithWallet(page);
  await signOut(page);
  await page.goto('/register');
  await page.getByLabel("Ім'я користувача").fill(username.toUpperCase());
  await page.getByLabel('Як до вас звертатися').fill('Хтось');
  await page.getByLabel('Пароль', { exact: true }).fill('1234567');
  await page.getByLabel('Повторіть пароль').fill('1234568');
  await page.getByRole('button', { name: 'Зареєструватися' }).click();
  await expect(page.getByText('Пароль має містити щонайменше 8 символів.')).toBeVisible();
  await expect(page.getByText('Паролі не збігаються.')).toBeVisible();
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByLabel('Повторіть пароль').fill(password);
  await page.getByRole('button', { name: 'Зареєструватися' }).click();
  await expect(page.getByText("Це ім'я вже зайняте — оберіть інше.")).toBeVisible();
});

test('server validation shows each rule under its field', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel("Ім'я користувача").fill('ab');
  await page.getByLabel('Як до вас звертатися').fill('Хтось');
  await page.getByLabel('Пароль', { exact: true }).fill('x'.repeat(129));
  await page.getByLabel('Повторіть пароль').fill('x'.repeat(129));
  await page.getByRole('button', { name: 'Зареєструватися' }).click();
  await expect(page.getByText('Мінімум символів: 3.')).toBeVisible();
  await expect(page.getByText('Максимум символів: 128.')).toBeVisible();
});

test('session restored on reload', async ({ page }) => {
  await registerWithWallet(page, 'Перезавантаження');
  await page.goto('/analytics');
  await page.reload();
  await expect(page).toHaveURL(/\/analytics$/);
  await expect(
    page.getByRole('button', { name: /Гаманець: Перезавантаження/ }).first(),
  ).toBeAttached();
});

test('sign out from the user menu', async ({ page }) => {
  await registerWithWallet(page);
  await signOut(page);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/sign-in\?return=%2Fhome$/);
});

test('first wallet after registration', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel("Ім'я користувача").fill(uniqueUser());
  await page.getByLabel('Як до вас звертатися').fill('Новий');
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByLabel('Повторіть пароль').fill(password);
  await page.getByRole('button', { name: 'Зареєструватися' }).click();
  await expect(page.getByRole('heading', { name: 'Створіть перший гаманець' })).toBeVisible();
  await page.getByLabel('Назва гаманця').fill('Перший');
  await page.getByRole('button', { name: 'Створити гаманець' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('button', { name: /Гаманець: Перший/ }).first()).toBeAttached();
});

test('last used wallet is entered on sign-in', async ({ page }) => {
  const username = await registerWithWallet(page, 'Альфа');
  await page
    .getByRole('button', { name: /Гаманець: Альфа/ })
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Створити гаманець' }).click();
  await page.getByLabel('Назва гаманця').fill('Бета');
  await page.getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(page.getByRole('button', { name: /Гаманець: Бета/ }).first()).toBeAttached();
  await signOut(page);
  await signIn(page, username);
  await expect(page.getByRole('button', { name: /Гаманець: Бета/ }).first()).toBeAttached();
});

test('switching wallets', async ({ page }) => {
  await registerWithWallet(page, 'Альфа');
  await page
    .getByRole('button', { name: /Гаманець: Альфа/ })
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Створити гаманець' }).click();
  await page.getByLabel('Назва гаманця').fill('Бета');
  await page.getByRole('button', { name: 'Створити', exact: true }).click();
  await page
    .getByRole('button', { name: /Гаманець: Бета/ })
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitemradio', { name: /Альфа/ }).click();
  await expect(page.getByRole('button', { name: /Гаманець: Альфа/ }).first()).toBeAttached();
  await page.reload();
  await expect(page.getByRole('button', { name: /Гаманець: Альфа/ }).first()).toBeAttached();
});

test('creating a wallet from the switcher; blank wallet name', async ({ page }) => {
  await registerWithWallet(page, 'Альфа');
  await page
    .getByRole('button', { name: /Гаманець: Альфа/ })
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Створити гаманець' }).click();
  await page.getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(page.getByText('Вкажіть назву гаманця.')).toBeVisible();
  await page.getByLabel('Назва гаманця').fill('Гамма');
  await page.getByRole('button', { name: 'Створити', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Гаманець «Гамма» створено')).toBeVisible();
  await expect(page.getByRole('button', { name: /Гаманець: Гамма/ }).first()).toBeAttached();
});
