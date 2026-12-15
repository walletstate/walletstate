import { type Page, expect, test } from '@playwright/test';

import { registerWithWallet, seedBooks } from './helpers';

const sample = JSON.stringify({
  account: 'abc',
  items: [
    { id: 'a1', time: 1733822400, amount: -81074, mcc: '5411', description: 'Сільпо' },
    { id: 'a2', time: 1733826000, amount: -5000, mcc: '9999', description: 'Невідомо' },
  ],
});

const saveButton = (page: Page) =>
  page.getByRole('button', { name: 'Зберегти', exact: true }).first();

async function addLookup(
  page: Page,
  name: string,
  record: { kind: 'Exact' | 'Range'; value: string; to?: string; target: string },
): Promise<void> {
  await page.goto('/imports/lookups');
  await page.getByRole('link', { name: 'Новий довідник' }).first().click();
  await page.getByLabel('Назва', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Додати запис' }).click();
  if (record.kind === 'Range') {
    await page.getByLabel('Як порівнювати, запис 1').selectOption({ label: 'Діапазон' });
    await page.getByLabel('Від, запис 1').fill(record.value);
    await page.getByLabel('До, запис 1').fill(record.to ?? record.value);
  } else {
    await page.getByLabel('Значення, запис 1').fill(record.value);
  }
  await page.getByLabel('Рахунок або категорія, запис 1').selectOption({ label: record.target });
  await saveButton(page).click();
  await expect(page).toHaveURL(/\/imports\/lookups$/);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
}

async function showPane(page: Page, name: 'Мапер' | 'Перевірка'): Promise<void> {
  const tab = page.getByRole('tab', { name, exact: true });
  if (await tab.isVisible()) await tab.click();
}

test('member sets up lookups and a Monobank mapper, tries it on a webhook body and cannot delete a lookup in use', async ({
  page,
}) => {
  await registerWithWallet(page);
  await seedBooks(page);

  await page.goto('/imports/mappers');
  await expect(page.getByText('Маперів ще немає')).toBeVisible();

  await addLookup(page, 'Картки Mono', {
    kind: 'Exact',
    value: 'abc',
    target: 'Mono Black',
  });
  await addLookup(page, 'MCC', { kind: 'Range', value: '5411', target: 'Продукти' });

  await page.goto('/imports/mappers/new');
  await page.getByLabel('Назва', { exact: true }).first().fill('Monobank — вебхук');
  await page.getByLabel('Шлях до рядків').fill('items');

  const fields: [string, string, string][] = [
    ['card', '$.account', 'Текст'],
    ['id', 'id', 'Текст'],
    ['time', 'time', 'Дата й час'],
    ['amount', 'amount', 'Число'],
    ['mcc', 'mcc', 'Текст'],
    ['description', 'description', 'Текст'],
  ];
  for (const [i, [name, source, type]] of fields.entries()) {
    if (i > 0) await page.getByRole('button', { name: 'Додати поле', exact: true }).click();
    const n = i + 1;
    await page.getByLabel(`Назва поля, рядок ${n}`).fill(name);
    await page.getByLabel(`Звідки, поле ${n}`).fill(source);
    await page.getByLabel(`Тип, поле ${n}`).selectOption({ label: type });
    if (type === 'Дата й час') await page.getByLabel(`Формат дати, поле ${n}`).fill('EpochSeconds');
    if (type === 'Число') await page.getByLabel(`Дріб, поле ${n}`).fill('2');
  }

  await page.getByLabel('Довідник рахунків').selectOption({ label: 'Картки Mono' });
  await page.getByLabel('Поле з рахунком').selectOption('card');
  await page.getByLabel('Поле суми').selectOption('amount');
  await page.getByLabel('Поле дати').selectOption('time');
  await page.getByLabel('Поле опису').selectOption('description');
  await page.getByLabel('Довідник контрагента').selectOption({ label: 'MCC' });
  await page.getByLabel('Додати поле', { exact: true }).selectOption('mcc');

  await showPane(page, 'Перевірка');
  await page.getByLabel('Зразок даних').fill(sample);
  const rows = page.locator('.pv-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Сільпо');
  await expect(rows.first()).toContainText('Продукти');
  await expect(rows.first()).toContainText('Mono Black');
  await expect(rows.nth(1)).toContainText('Нерозібране');

  await saveButton(page).click();
  await expect(page).toHaveURL(/\/imports\/mappers$/);
  await expect(page.locator('.row-title', { hasText: 'Monobank — вебхук' })).toBeVisible();

  await page.goto('/imports/lookups');
  await page.getByRole('link', { name: /^MCC/ }).click();
  await page.getByRole('button', { name: 'Видалити довідник' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити', exact: true }).click();
  await expect(page.getByText(/Довідник використовують мапери «Monobank — вебхук»/)).toBeVisible();
  await expect(page).toHaveURL(/\/imports\/lookups\/\d+$/);
});
