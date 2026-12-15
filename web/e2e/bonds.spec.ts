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

interface Holding {
  readonly uah: string;
  readonly bond: string;
  readonly payout: string;
  readonly income: string;
  readonly subject: string;
}

/**
 * A wallet holding 30 units of an own bond on «Mono Savings», bought 60 days ago, with terms of 1 000 UAH face value.
 * `coupons` and `maturesInDays` shape the schedule; the subject is linked to the bond and has no settings yet.
 */
async function ownBond(
  page: Page,
  terms: { coupons: { date: string; amount: string }[]; maturesInDays: number },
): Promise<Holding> {
  const uah = await globalUah(page);
  await enableAsset(page, uah);
  const code = ticker('UA');
  const bond = await createAsset(page, { type: 'Bond', ticker: code, name: `ОВДП ${code}` });
  await enableAsset(page, bond);
  const payout = await createAccount(page, {
    name: 'Mono Savings',
    supportedAssets: [uah, bond],
  });
  const income = await createAccount(page, { name: 'Купони', type: 'Income' });
  const response = await page.request.put(`/api/assets/${bond}/bond`, {
    data: {
      faceValue: '1000',
      faceAsset: uah,
      issuedOn: date(400),
      maturesOn: date(-terms.maturesInDays),
      coupons: terms.coupons,
    },
  });
  expect(response.status()).toBe(200);
  await createIncome(page, {
    account: payout,
    category: income,
    asset: bond,
    amount: '30',
    datetime: iso(60),
  });
  const subject = await createSubject(page, {
    name: `ОВДП ${code}`,
    link: { type: 'Asset', asset: bond },
  });
  return { uah, bond, payout, income, subject };
}

async function balanceOf(page: Page, account: string, asset: string): Promise<string> {
  const response = await page.request.get('/api/balances');
  const list = (await response.json()) as { account: string; asset: string; amount: string }[];
  return list.find((b) => b.account === account && b.asset === asset)?.amount ?? '0';
}

async function setSettings(page: Page, h: Holding): Promise<void> {
  const response = await page.request.put(`/api/subjects/${h.subject}/holding`, {
    data: { payouts: [], incomeAccount: h.income, taxes: [] },
  });
  expect(response.status()).toBe(200);
}

test('administrator sets terms on a global bond and a member sees them on the asset page', async ({
  page,
  browser,
}) => {
  const admin = uniqueUser('adm');
  await registerWithWallet(page, 'Домашній', admin);
  makeAdmin(admin);
  await page.reload();
  const code = ticker('UA');
  const bond = await createGlobalAsset(page, {
    type: 'Bond',
    ticker: code,
    name: `ОВДП ${code}`,
  });

  await page.goto(`/admin/assets/${bond}`);
  await expect(page.getByRole('heading', { name: 'Умови облігації' })).toBeVisible();
  await page.getByRole('button', { name: 'Умови облігації…' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Умови облігації' })).toBeVisible();
  await dialog.getByLabel('Номінал', { exact: true }).fill('1000');
  await choose(dialog.getByLabel('Валюта номіналу'), 'UAH');
  await dialog.getByLabel('Випуск', { exact: true }).fill('2024-01-10');
  await dialog.getByLabel('Погашення', { exact: true }).fill('2026-12-09');
  await dialog.getByLabel('Ставка, % річних').fill('16,57');
  await dialog.getByRole('button', { name: 'Згенерувати', exact: true }).click();
  await expect(dialog.locator('input[type="date"]')).toHaveCount(2 + 6);
  await expect(dialog.getByLabel('Купон 6: на одиницю')).toHaveValue('82,85');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText('Умови облігації збережено')).toBeVisible();
  const terms = page.locator('section', {
    has: page.getByRole('heading', { name: 'Умови облігації' }),
  });
  await expect(terms.locator('tbody tr')).toHaveCount(7);
  await expect(terms.locator('tbody tr').last()).toContainText('Погашення');
  await expect(terms.locator('tbody tr').last()).toContainText('1 000,00');

  const context = await browser.newContext();
  const member = await context.newPage();
  await registerWithWallet(member, 'Мій гаманець');
  await member.goto(`/assets/${bond}`);
  const memberTerms = member.locator('section', {
    has: member.getByRole('heading', { name: 'Умови облігації' }),
  });
  await expect(memberTerms.locator('tbody tr')).toHaveCount(7);
  await expect(memberTerms).toContainText('9 гру 2026');
  await expect(memberTerms).toContainText('82,85');
  await expect(memberTerms).toContainText('Однакові для всіх власників');
  await expect(member.getByRole('button', { name: 'Умови облігації…' })).toHaveCount(0);
  await context.close();
});

test('member sets payout settings on a bond and records a due coupon from «Інструменти»', async ({
  page,
}) => {
  await registerWithWallet(page);
  const h = await ownBond(page, {
    coupons: [
      { date: date(10), amount: '82.85' },
      { date: date(-170), amount: '82.85' },
    ],
    maturesInDays: 170,
  });

  await page.goto('/subjects');
  const name = (await (await page.request.get('/api/subjects')).json()).find(
    (s: { id: string }) => s.id === h.subject,
  ).name as string;
  await expect(treeRow(page, name)).toContainText('без налаштувань виплат');
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з об'єктом ${name}` }).click();
  await expect(page.getByRole('menuitem', { name: 'Умови депозиту…' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Налаштування виплат…' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Налаштування виплат' })).toBeVisible();
  await expect(dialog.locator('.payout-row select option:checked')).toHaveText('той самий рахунок');
  await choose(dialog.getByLabel('Категорія доходу купонів'), 'Купони');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText('Налаштування виплат збережено')).toBeVisible();
  await expect(treeRow(page, name)).toContainText('30 шт.');
  await expect(treeRow(page, name)).toContainText('купон');

  await page.getByRole('tab', { name: /Інструменти/ }).click();
  await expect(page).toHaveURL(/\/subjects\/instruments$/);
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('1');
  const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
  await expect(due).toContainText(name);
  await expect(due).toContainText('2 485,50');

  await due.getByRole('button', { name: 'Записати' }).click();
  const record = page.getByRole('dialog');
  await expect(record.getByRole('heading', { name: 'Записати купон' })).toBeVisible();
  await expect(record.getByLabel('Купон', { exact: true })).toHaveValue('2485,50');
  await record.getByRole('button', { name: 'Записати' }).click();

  await expect(page.getByText('Купон записано')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'До запису' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Інструменти/ })).not.toContainText('1');
  expect(Number(await balanceOf(page, h.payout, h.uah))).toBe(2485.5);
  await page.reload();
  await expect(page).toHaveURL(/\/subjects\/instruments$/);
  await expect(page.getByRole('heading', { name: 'До запису' })).toHaveCount(0);
});

test('member records the redemption and the units are gone', async ({ page }) => {
  await registerWithWallet(page);
  const h = await ownBond(page, { coupons: [], maturesInDays: -5 });
  await setSettings(page, h);

  await page.goto('/subjects/instruments');
  await expect(page.getByRole('tab', { name: /Інструменти/ })).toContainText('1');
  const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
  await expect(due).toContainText(/погашення/i);
  await expect(due).toContainText('30 000,00');
  await due.getByRole('button', { name: 'Записати' }).click();
  const record = page.getByRole('dialog');
  await expect(record.getByRole('heading', { name: 'Записати погашення' })).toBeVisible();
  await expect(record.getByLabel('Сума погашення')).toHaveValue('30000,00');
  await expect(record.getByLabel(/ПДФО/)).toHaveCount(0);
  await record.getByRole('button', { name: 'Записати' }).click();

  await expect(page.getByText('Погашення записано')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'До запису' })).toHaveCount(0);
  expect(Number(await balanceOf(page, h.payout, h.bond))).toBe(0);
  expect(Number(await balanceOf(page, h.payout, h.uah))).toBe(30000);

  await page.goto(`/subjects/${h.subject}`);
  await expect(page.getByText('0 шт.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /записано/ })).toBeVisible();
});
