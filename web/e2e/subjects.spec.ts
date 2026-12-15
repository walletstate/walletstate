import { type Page, expect, test } from '@playwright/test';

import {
  choose,
  createFolder,
  createIncome,
  createSpending,
  createSubject,
  findSubject,
  registerWithWallet,
  seedBooks,
  treeRow,
} from './helpers';

const labels = (page: Page) => page.locator('main .tree-item .tree-label');

async function folderMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з папкою ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function subjectMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з об'єктом ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** A pattern for amounts as the page shows them: thousands are separated by a non-breaking space. */
const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

test("an empty «Об'єкти» offers a subject and a folder, and survives a reload", async ({
  page,
}) => {
  await registerWithWallet(page);
  await page.goto('/subjects');
  await expect(page.getByRole('heading', { name: "Об'єктів ще немає" })).toBeVisible();
  await expect(page.getByRole('button', { name: "Новий об'єкт" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Нова папка' })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/subjects$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Об'єкти");
  await expect(page.getByRole('tab')).toHaveText(["Об'єкти", 'Інструменти']);
});

test('member creates a folder and a subject in it, linked to an account', async ({ page }) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await page.goto('/subjects');
  await page.getByRole('button', { name: 'Нова папка' }).first().click();
  await page.getByLabel('Назва').fill('Нерухомість');
  await page.getByRole('button', { name: 'Створити' }).click();
  await expect(labels(page)).toHaveText(['Нерухомість']);

  await folderMenu(page, 'Нерухомість', "Новий об'єкт тут");
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('У папці «Нерухомість»');
  await dialog.getByLabel('Назва').fill('Квартира');
  await dialog.getByRole('radio', { name: 'Рахунком' }).click();
  await choose(dialog.getByLabel('Рахунок', { exact: true }), 'Mono Black');
  await dialog.getByRole('button', { name: 'Створити' }).click();
  await expect(page.getByText("Об'єкт створено")).toBeVisible();
  await expect(labels(page)).toHaveText(['Нерухомість', 'Квартира']);
  await expect(treeRow(page, 'Квартира').locator('.tree-tickers')).toHaveText('Mono Black');

  await page.getByRole('button', { name: "Новий об'єкт" }).first().click();
  await page.getByRole('dialog').getByLabel('Назва').fill('квартира');
  await page.getByRole('dialog').getByRole('button', { name: 'Створити' }).click();
  await expect(page.getByRole('dialog').getByText("Об'єкт з такою назвою вже є.")).toBeVisible();
});

test('member moves a subject into a folder and the move survives a reload', async ({ page }) => {
  await registerWithWallet(page);
  const folder = await createFolder(page, 'Депозити', undefined, 'Subjects');
  await createSubject(page, { name: 'Депозит Mono' });
  await createSubject(page, { name: 'Квартира' });
  await page.goto('/subjects');
  await expect(labels(page)).toHaveText(['Депозити', 'Депозит Mono', 'Квартира']);

  await subjectMenu(page, 'Квартира', 'Перемістити…');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Депозити' }).check();
  await dialog.getByRole('button', { name: 'Перемістити', exact: true }).click();
  await expect(labels(page)).toHaveText(['Депозити', 'Квартира', 'Депозит Mono']);
  await expect.poll(async () => (await findSubject(page, 'Квартира')).folder).toBe(folder);

  await page.reload();
  await expect(labels(page)).toHaveText(['Депозити', 'Квартира', 'Депозит Mono']);
});

test('a spending with a subject shows the subject on the entry page', async ({ page }) => {
  await registerWithWallet(page);
  await seedBooks(page);
  const flat = await createSubject(page, { name: 'Квартира' });
  await page.goto('/entries');
  await page.locator('.new-entry, .fab').filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog');
  await choose(dialog.getByLabel('З рахунку'), 'Mono Black');
  await choose(dialog.getByLabel('Категорія'), 'Продукти');
  await dialog.getByLabel('Сума', { exact: true }).fill('300');
  await choose(dialog.getByLabel("Об'єкт"), 'Квартира');
  await dialog.getByLabel('Опис').fill('Комуналка');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.locator('main .row').filter({ hasText: 'Комуналка' }).click();
  await expect(page).toHaveURL(/\/entries\/\d+$/);
  const posting = page.locator('main .card .row').filter({ hasText: 'Продукти' });
  const link = posting.getByRole('link', { name: 'Квартира' });
  await expect(link).toHaveAttribute('href', `/subjects/${flat}`);
  await expect(page.locator('main .card .row').filter({ hasText: 'Mono Black' })).not.toContainText(
    'Квартира',
  );
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/subjects/${flat}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Квартира');
});

test('the subject page shows income, expenses and the result', async ({ page, isMobile }) => {
  await registerWithWallet(page);
  const books = await seedBooks(page);
  const flat = await createSubject(page, { name: 'Квартира' });
  const now = new Date().toISOString();
  await createIncome(page, {
    account: books.bankUah,
    category: books.salary,
    asset: books.uah,
    amount: '1000',
    subject: flat,
    datetime: now,
  });
  await createSpending(page, {
    account: books.monoBlack,
    category: books.groceries,
    asset: books.uah,
    amount: '300',
    subject: flat,
    datetime: now,
  });
  await page.goto(`/subjects/${flat}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Квартира');
  const figures = page.locator('.report-figure');
  await expect(figures).toHaveText([money('1 000,00 ₴'), money('300,00 ₴'), money('+700,00 ₴')]);
  await expect(page.getByRole('heading', { name: 'За місяцями' })).toBeVisible();
  // On a phone the period table is a list.
  const total = isMobile
    ? page.locator('main .card .list .row').filter({ hasText: 'Разом' })
    : page.locator('.report-table').first().locator('tfoot tr');
  await expect(total).toContainText('Разом');
  await expect(total).toContainText(money('+700,00 ₴'));
  await page.getByRole('radio', { name: 'Увесь час' }).click();
  await expect(page.getByRole('heading', { name: 'За роками' })).toBeVisible();
  await expect(figures.last()).toContainText(money('+700,00 ₴'));
});

test('a retired subject disappears from the tab and from the entry dialog', async ({ page }) => {
  await registerWithWallet(page);
  await seedBooks(page);
  await createSubject(page, { name: 'Авто' });
  await page.goto('/subjects');
  await expect(labels(page)).toHaveText(['Авто']);
  await subjectMenu(page, 'Авто', 'Архівувати');
  await expect(page.getByText('Архівовано', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Тут усе в архіві' })).toBeVisible();

  await page.getByRole('switch', { name: 'Показати архівні' }).click();
  await expect(treeRow(page, 'Авто')).toContainText('В архіві');

  await page.locator('.new-entry, .fab').filter({ visible: true }).first().click();
  const subject = page.getByRole('dialog').getByLabel("Об'єкт");
  await expect(subject.locator('option')).toHaveText(["Без об'єкта"]);
});

test("a subject opens from «Об'єкти» and back returns there", async ({ page }) => {
  await registerWithWallet(page);
  await createSubject(page, { name: 'Квартира' });
  await page.goto('/subjects');
  await page.getByRole('link', { name: 'Квартира' }).click();
  await expect(page).toHaveURL(/\/subjects\/\d+$/);
  await page.locator('.topbar a.icon-btn, .topbar a.topbar-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/subjects$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Об'єкти");
});
