import { type Page, expect, test } from '@playwright/test';

import {
  makeAdmin,
  openUserMenu,
  password,
  registerWithWallet,
  signIn,
  signOut,
  uniqueUser,
} from './helpers';

const newPassword = 'another long password';

async function openProfile(page: Page): Promise<void> {
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: 'Профіль' }).click();
  await expect(page).toHaveURL(/\/profile$/);
}

/** Registers a user who becomes an administrator; ends on the home page, signed in. */
async function registerAdmin(page: Page): Promise<string> {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
  return username;
}

async function openRowMenu(page: Page, username: string): Promise<void> {
  await page.getByRole('button', { name: `Дії з користувачем ${username}` }).click();
}

test('changing the display name shows it in the user menu', async ({ page }) => {
  await registerWithWallet(page);
  await openProfile(page);
  await page.getByLabel("Ім'я", { exact: true }).fill('Нове Ім’я');
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText('Профіль збережено')).toBeVisible();
  await openUserMenu(page);
  await expect(page.locator('.menu-user-name')).toHaveText('Нове Ім’я');
});

test('a taken username is shown under the username field', async ({ page }) => {
  const other = await registerWithWallet(page);
  await signOut(page);
  await registerWithWallet(page);
  await openProfile(page);
  await page.getByLabel("Ім'я користувача").fill(other);
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText("Це ім'я користувача вже зайняте.")).toBeVisible();
});

test('changing the password keeps this device signed in; the new password signs in', async ({
  page,
}) => {
  const username = await registerWithWallet(page);
  await openProfile(page);
  await page.getByLabel('Поточний пароль').fill('not the password');
  await page.getByLabel('Новий пароль', { exact: true }).fill(newPassword);
  await page.getByLabel('Повторіть новий пароль').fill(newPassword);
  await page.getByRole('button', { name: 'Змінити пароль' }).click();
  await expect(page.getByText('Неправильний поточний пароль.')).toBeVisible();

  await page.getByLabel('Поточний пароль').fill(password);
  await page.getByRole('button', { name: 'Змінити пароль' }).click();
  await expect(
    page.getByText('Пароль змінено. На інших пристроях потрібно увійти знову.'),
  ).toBeVisible();
  await expect(page.getByLabel('Поточний пароль')).toHaveValue('');
  await page.reload();
  await expect(page).toHaveURL(/\/profile$/);

  await signOut(page);
  await signIn(page, username, newPassword);
  await expect(page).toHaveURL(/\/home$/);
});

test('a mismatched repeat is refused in the form', async ({ page }) => {
  await registerWithWallet(page);
  await openProfile(page);
  await page.getByLabel('Поточний пароль').fill(password);
  await page.getByLabel('Новий пароль', { exact: true }).fill(newPassword);
  await page.getByLabel('Повторіть новий пароль').fill('something else');
  await page.getByRole('button', { name: 'Змінити пароль' }).click();
  await expect(page.getByText('Паролі не збігаються.')).toBeVisible();
});

test('an administrator grants the role and the user then opens the admin area', async ({
  page,
}) => {
  const member = await registerWithWallet(page);
  await signOut(page);
  await registerAdmin(page);

  await page.goto('/admin/users');
  await expect(page.getByText('Ви', { exact: true })).toBeVisible();
  await openRowMenu(page, member);
  await page.getByRole('menuitem', { name: 'Зробити адміністратором' }).click();
  await expect(
    page.locator('.row', { hasText: member }).getByText('Адміністратор', { exact: true }),
  ).toBeVisible();

  await signOut(page);
  await signIn(page, member);
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.locator('.row', { hasText: member })).toBeVisible();
});

test('a refused revocation of the last administrator is explained in the dialog', async ({
  page,
}) => {
  // Other tests keep administrators in the shared database, so the server's answer is simulated.
  const admin = await registerAdmin(page);
  await page.route('**/api/admin/users/*/role', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'LastAdmin', message: 'LastAdmin', details: {} }),
    }),
  );
  await page.goto('/admin/users');
  await openRowMenu(page, admin);
  await page.getByRole('menuitem', { name: 'Забрати права адміністратора' }).click();
  await page.getByRole('button', { name: 'Забрати права', exact: true }).click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await expect(
    dialog.getByText('Ви — останній адміністратор. Спершу надайте цю роль комусь іншому.'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Забрати права', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Закрити' }).last().click();
  await expect(page.locator('.row', { hasText: admin }).getByText('Адміністратор')).toBeVisible();
});

test('an administrator sets a password and the user signs in with it', async ({ page }) => {
  const member = await registerWithWallet(page);
  await signOut(page);
  await registerAdmin(page);

  await page.goto('/admin/users');
  await openRowMenu(page, member);
  await page.getByRole('menuitem', { name: 'Задати пароль' }).click();
  await page.getByLabel('Новий пароль', { exact: true }).fill(newPassword);
  await page.getByLabel('Повторіть пароль').fill(newPassword);
  await page.getByRole('button', { name: 'Задати пароль', exact: true }).click();
  await expect(page.getByText(`Пароль для ${member} задано`)).toBeVisible();

  await signOut(page);
  await signIn(page, member, newPassword);
  await expect(page).toHaveURL(/\/home$/);
});

test('an administrator cannot set their own password from the list', async ({ page }) => {
  const admin = await registerAdmin(page);
  await page.goto('/admin/users');
  await openRowMenu(page, admin);
  await expect(page.getByRole('menuitem', { name: 'Задати пароль' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Забрати права адміністратора' })).toBeVisible();
});

test('the profile page needs no wallet', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel("Ім'я користувача").fill(uniqueUser());
  await page.getByLabel('Як до вас звертатися').fill('Без гаманця');
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByLabel('Повторіть пароль').fill(password);
  await page.getByRole('button', { name: 'Зареєструватися' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto('/profile');
  await expect(page.getByLabel("Ім'я", { exact: true })).toHaveValue('Без гаманця');
});
