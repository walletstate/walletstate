import { type Page, expect, test } from '@playwright/test';

import {
  choose,
  createAccount,
  createAsset,
  createGlobalAsset,
  createIncome,
  createSubject,
  enableAsset,
  makeAdmin,
  registerWithWallet,
  treeRow,
  uniqueUser,
} from './helpers';

const iso = (daysAgo: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString();
};
const date = (daysAgo: number): string => iso(daysAgo).slice(0, 10);

/** A ticker no other run used: global tickers are unique. */
const ticker = (prefix: string): string =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();

/** The id of the seeded global hryvnia. */
async function globalUah(page: Page): Promise<string> {
  const response = await page.request.get('/api/assets?q=UAH&type=Fiat');
  expect(response.status()).toBe(200);
  const items = (
    (await response.json()) as { items: { id: string; ticker: string; scope: string }[] }
  ).items;
  const found = items.find((a) => a.ticker === 'UAH' && a.scope === 'Global');
  if (!found) throw new Error('the global UAH is not seeded');
  return found.id;
}

async function balanceOf(page: Page, account: string, asset: string): Promise<string> {
  const response = await page.request.get('/api/balances');
  const list = (await response.json()) as { account: string; asset: string; amount: string }[];
  return list.find((b) => b.account === account && b.asset === asset)?.amount ?? '0';
}

interface Fund {
  readonly uah: string;
  readonly fund: string;
  readonly name: string;
  readonly payout: string;
  readonly broker: string;
  readonly subject: string;
}

/**
 * A wallet holding 30 units of an own fund on «Mono Savings», bought 60 days ago. The fund announced 1.10 UAH per
 * unit, record date 10 days ago and payment date yesterday, so it is due; the subject is linked to the fund and has
 * no payout settings yet. «ICU Broker» accepts the fund for reinvestment.
 */
async function ownFund(page: Page): Promise<Fund> {
  const uah = await globalUah(page);
  await enableAsset(page, uah);
  const code = ticker('FND');
  const name = `Фонд ${code}`;
  const fund = await createAsset(page, { type: 'Fund', ticker: code, name });
  await enableAsset(page, fund);
  const payout = await createAccount(page, { name: 'Mono Savings', supportedAssets: [uah, fund] });
  const broker = await createAccount(page, { name: 'ICU Broker', supportedAssets: [fund] });
  const income = await createAccount(page, { name: 'Виплати фондів', type: 'Income' });
  await createIncome(page, {
    account: payout,
    category: income,
    asset: fund,
    amount: '30',
    datetime: iso(60),
  });
  const announced = await page.request.put(`/api/assets/${fund}/distributions`, {
    data: {
      frequency: 'Monthly',
      payments: [{ recordDate: date(10), payDate: date(1), amount: '1.10', asset: uah }],
    },
  });
  expect(announced.status()).toBe(200);
  const subject = await createSubject(page, { name, link: { type: 'Asset', asset: fund } });
  return { uah, fund, name, payout, broker, subject };
}

async function setSettings(page: Page, f: Fund): Promise<void> {
  const accounts = (await (await page.request.get('/api/accounts')).json()) as {
    id: string;
    name: string;
  }[];
  const income = accounts.find((a) => a.name === 'Виплати фондів')!.id;
  const response = await page.request.put(`/api/subjects/${f.subject}/holding`, {
    data: { payouts: [], incomeAccount: income, taxes: [] },
  });
  expect(response.status()).toBe(200);
}

test('administrator announces a distribution on a global fund and a member sees it', async ({
  page,
  browser,
}) => {
  const admin = uniqueUser('adm');
  await registerWithWallet(page, 'Домашній', admin);
  makeAdmin(admin);
  await page.reload();
  const code = ticker('FND');
  const fund = await createGlobalAsset(page, { type: 'Fund', ticker: code, name: `Фонд ${code}` });

  await page.goto(`/admin/assets/${fund}`);
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Виплати' }) });
  await expect(card).toContainText('Виплат ще не задано');
  await page.getByRole('button', { name: 'Виплати…' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Виплати' })).toBeVisible();
  await choose(dialog.getByLabel('Частота'), 'Щомісяця');
  await dialog.getByRole('button', { name: 'Нова виплата' }).click();
  await dialog.getByLabel('Виплата 1: дата реєстру').fill('2026-05-31');
  await dialog.getByLabel('Виплата 1: дата виплати').fill('2026-06-20');
  await dialog.getByLabel('Виплата 1: на одиницю').fill('1,10');
  await dialog.getByRole('button', { name: 'Нова виплата' }).click();
  await expect(dialog.getByLabel('Виплата 1: дата виплати')).toHaveValue('2026-07-20');
  await expect(dialog.getByLabel('Виплата 1: на одиницю')).toHaveValue('1,10');
  await dialog.getByLabel('Виплата 1: на одиницю').fill('1,15');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText('Виплати збережено')).toBeVisible();
  await expect(card.locator('tbody tr')).toHaveCount(2);
  await expect(card.locator('tbody tr').first()).toContainText('20 лип 2026');
  await expect(card.locator('tbody tr').first()).toContainText('1,15');

  const context = await browser.newContext();
  const member = await context.newPage();
  await registerWithWallet(member, 'Мій гаманець');
  await member.goto(`/assets/${fund}`);
  const memberCard = member.locator('section', {
    has: member.getByRole('heading', { name: 'Виплати' }),
  });
  await expect(memberCard.locator('tbody tr')).toHaveCount(2);
  await expect(memberCard.locator('tbody tr').first()).toContainText('20 лип 2026');
  await expect(memberCard.locator('tbody tr').nth(1)).toContainText('31 тра 2026');
  await expect(memberCard).toContainText('Щомісяця');
  await expect(memberCard).toContainText('Однакові для всіх власників');
  await expect(member.getByRole('button', { name: 'Виплати…' })).toHaveCount(0);
  await context.close();
});

test('member sets payout settings on a fund and records the due distribution from «Інструменти»', async ({
  page,
}) => {
  await registerWithWallet(page);
  const f = await ownFund(page);

  await page.goto('/subjects');
  await expect(treeRow(page, f.name)).toContainText('без налаштувань виплат');
  await treeRow(page, f.name).hover();
  await page.getByRole('button', { name: `Дії з об'єктом ${f.name}` }).click();
  await page.getByRole('menuitem', { name: 'Налаштування виплат…' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Налаштування виплат' })).toBeVisible();
  await expect(dialog.locator('.payout-row select option:checked')).toHaveText('той самий рахунок');
  await choose(dialog.getByLabel('Категорія доходу від виплат'), 'Виплати фондів');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText('Налаштування виплат збережено')).toBeVisible();
  await expect(treeRow(page, f.name)).toContainText('30 шт.');

  await page.getByRole('tab', { name: /Інструменти/ }).click();
  await expect(page).toHaveURL(/\/subjects\/instruments$/);
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('1');
  const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
  await expect(due).toContainText(f.name);
  await expect(due).toContainText(/виплата/i);
  await expect(due).toContainText('33,00');
  await expect(
    page.locator('section', { has: page.getByRole('heading', { name: 'Фонди й акції' }) }),
  ).toContainText('Щомісяця');

  await due.getByRole('button', { name: 'Записати' }).click();
  const record = page.getByRole('dialog');
  await expect(record.getByRole('heading', { name: 'Записати виплату' })).toBeVisible();
  await expect(record.getByLabel('Виплата', { exact: true })).toHaveValue('33,00');
  await record.getByRole('button', { name: 'Записати' }).click();

  await expect(page.getByText('Виплату записано')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'До запису' })).toHaveCount(0);
  expect(Number(await balanceOf(page, f.payout, f.uah))).toBe(33);

  await page.goto(`/subjects/${f.subject}`);
  await expect(page.getByRole('link', { name: /записано/ }).first()).toBeVisible();
  await expect(page.getByText('прогноз').first()).toBeVisible();
});

test('member records a distribution with reinvestment and the units grow', async ({ page }) => {
  await registerWithWallet(page);
  const f = await ownFund(page);
  await setSettings(page, f);

  await page.goto('/subjects/instruments');
  const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
  await due.getByRole('button', { name: 'Записати' }).click();
  const record = page.getByRole('dialog');
  await expect(record.getByRole('heading', { name: 'Записати виплату' })).toBeVisible();
  await record.getByRole('switch', { name: 'Реінвестувати' }).click();
  await record.getByLabel('Куплено одиниць').fill('3');
  await record.getByLabel('Вартість', { exact: true }).fill('30');
  await choose(record.getByLabel('На рахунок', { exact: true }), 'ICU Broker');
  await expect(record).toContainText('Ціна 10,00');
  await expect(record).toContainText('лишиться 3,00');
  await record.getByRole('button', { name: 'Записати' }).click();

  await expect(page.getByText('Виплату записано')).toBeVisible();
  expect(Number(await balanceOf(page, f.broker, f.fund))).toBe(3);
  expect(Number(await balanceOf(page, f.payout, f.uah))).toBe(3);

  await page.goto(`/subjects/${f.subject}`);
  await expect(page.getByText('33 шт.', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('реінвестовано 3').first()).toBeVisible();
});

test('administrator saves a rate finer than the currency and a holding schedule rounds the gross', async ({
  page,
}) => {
  const admin = uniqueUser('adm');
  await registerWithWallet(page, 'Домашній', admin);
  makeAdmin(admin);
  await page.reload();
  const uah = await globalUah(page);
  const code = ticker('REIT');
  const name = `Фонд ${code}`;
  const fund = await createGlobalAsset(page, { type: 'Fund', ticker: code, name });

  await page.goto(`/admin/assets/${fund}`);
  await page.getByRole('button', { name: 'Виплати…' }).click();
  const dialog = page.getByRole('dialog');
  await choose(dialog.getByLabel('Частота'), 'Щомісяця');
  await dialog.getByRole('button', { name: 'Нова виплата' }).click();
  await dialog.getByLabel('Виплата 1: дата реєстру').fill(date(10));
  await dialog.getByLabel('Виплата 1: дата виплати').fill(date(1));
  await dialog.getByLabel('Виплата 1: на одиницю').fill('0,0835');
  await dialog.getByLabel('Виплата 1: валюта').selectOption(uah);
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText('Виплати збережено')).toBeVisible();
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Виплати' }) });
  await expect(card).toContainText('0,0835 ₴');

  await enableAsset(page, uah);
  await enableAsset(page, fund);
  const payout = await createAccount(page, { name: 'Mono Savings', supportedAssets: [uah, fund] });
  const income = await createAccount(page, { name: 'Виплати фондів', type: 'Income' });
  const personalTax = await createAccount(page, { name: 'ПДФО', type: 'Expense' });
  const militaryTax = await createAccount(page, { name: 'Військовий збір', type: 'Expense' });
  await createIncome(page, {
    account: payout,
    category: income,
    asset: fund,
    amount: '100000',
    datetime: iso(60),
  });
  const subject = await createSubject(page, { name, link: { type: 'Asset', asset: fund } });
  const settings = await page.request.put(`/api/subjects/${subject}/holding`, {
    data: {
      payouts: [],
      incomeAccount: income,
      taxes: [
        { name: 'ПДФО', rate: '9', account: personalTax },
        { name: 'Військовий збір', rate: '5', account: militaryTax },
      ],
    },
  });
  expect(settings.status()).toBe(200);

  await page.goto(`/assets/${fund}`);
  const walletCard = page.locator('section', {
    has: page.getByRole('heading', { name: 'Виплати' }),
  });
  await expect(walletCard).toContainText('0,0835 ₴');

  await page.goto(`/subjects/${subject}`);
  await expect(page.getByRole('main')).toContainText('100 000');
  await expect(page.getByRole('main')).toContainText('+7 181,00 ₴');
});
