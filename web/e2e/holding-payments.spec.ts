import { type Locator, type Page, expect, test } from '@playwright/test';

import {
  choose,
  coveredSums,
  createAccount,
  createAsset,
  createIncome,
  createSubject,
  cutNames,
  enableAsset,
  fitsWindow,
  registerWithWallet,
  treeRow,
} from './helpers';

const iso = (daysAgo: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString();
};
const date = (daysAgo: number): string => iso(daysAgo).slice(0, 10);

const ticker = (prefix: string): string =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();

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

interface Books {
  readonly uah: string;
  readonly bond: string;
  readonly name: string;
  readonly savings: string;
  readonly income: string;
  readonly subject: string;
}

/**
 * An own bond with a coupon of 82.85 per unit that was due yesterday. «Mono Savings» accepts hryvnias, so it can
 * receive the payments; the accounts holding the bond are made by the scenario.
 */
async function bondWithDueCoupon(page: Page): Promise<Books> {
  const uah = await globalUah(page);
  await enableAsset(page, uah);
  const code = ticker('UA');
  const name = `ОВДП ${code}`;
  const bond = await createAsset(page, { type: 'Bond', ticker: code, name });
  await enableAsset(page, bond);
  const savings = await createAccount(page, { name: 'Mono Savings', supportedAssets: [uah] });
  const income = await createAccount(page, { name: 'Купони', type: 'Income' });
  const terms = await page.request.put(`/api/assets/${bond}/bond`, {
    data: {
      faceValue: '1000',
      faceAsset: uah,
      issuedOn: date(400),
      maturesOn: date(-170),
      coupons: [
        { date: date(1), amount: '82.85' },
        { date: date(-170), amount: '82.85' },
      ],
    },
  });
  expect(terms.status()).toBe(200);
  return { uah, bond, name, savings, income, subject: '' };
}

/** A broker account that supports only the bond, holding `units` of it since 60 days ago. */
async function broker(page: Page, b: Books, name: string, units: string): Promise<string> {
  const account = await createAccount(page, { name, supportedAssets: [b.bond] });
  await createIncome(page, {
    account,
    category: b.income,
    asset: b.bond,
    amount: units,
    datetime: iso(60),
  });
  return account;
}

async function linkSubject(page: Page, b: Books): Promise<Books> {
  const subject = await createSubject(page, {
    name: b.name,
    link: { type: 'Asset', asset: b.bond },
  });
  return { ...b, subject };
}

async function setSettings(
  page: Page,
  b: Books,
  payouts: { account: string; payoutAccount: string }[],
): Promise<void> {
  const response = await page.request.put(`/api/subjects/${b.subject}/holding`, {
    data: { payouts, incomeAccount: b.income, taxes: [] },
  });
  expect(response.status()).toBe(200);
}

async function balanceOf(page: Page, account: string, asset: string): Promise<number> {
  const response = await page.request.get('/api/balances');
  const list = (await response.json()) as { account: string; asset: string; amount: string }[];
  return Number(list.find((x) => x.account === account && x.asset === asset)?.amount ?? '0');
}

/** The row of an account within the payment on the holding page. */
const partRow = (page: Page, account: string): Locator =>
  page.locator('.pay-part, .pay-card-part').filter({ hasText: account });

test('member sets a payout rule for a bond held on an account that supports only the bond and records the coupon to the card', async ({
  page,
}) => {
  await registerWithWallet(page);
  const base = await bondWithDueCoupon(page);
  const icu = await broker(page, base, 'ICU Broker', '30');
  const b = await linkSubject(page, base);

  await page.goto('/subjects');
  await treeRow(page, b.name).hover();
  await page.getByRole('button', { name: `Дії з об'єктом ${b.name}` }).click();
  await page.getByRole('menuitem', { name: 'Налаштування виплат…' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Налаштування виплат' })).toBeVisible();
  const row = dialog.locator('.payout-row', { hasText: 'ICU Broker' });
  await expect(row).toContainText('30 шт.');
  await expect(row).toContainText('потрібен рахунок виплати');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(dialog).toContainText('Цей рахунок не може приймати виплати');
  await choose(dialog.getByLabel('Рахунок виплати для ICU Broker'), 'Mono Savings');
  await choose(dialog.getByLabel('Категорія доходу купонів'), 'Купони');
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByText('Налаштування виплат збережено')).toBeVisible();

  await page.goto('/subjects/instruments');
  const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
  await expect(due).toContainText(b.name);
  await expect(due).toContainText('2 485,50');
  await expect(due).toContainText('Mono Savings');
  await due.getByRole('button', { name: 'Записати' }).click();
  const record = page.getByRole('dialog');
  await expect(record.getByRole('heading', { name: 'Записати купон' })).toBeVisible();
  await expect(record).toContainText('ICU Broker');
  await record.getByRole('button', { name: 'Записати' }).click();
  await expect(page.getByText('Купон записано')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'До запису' })).toHaveCount(0);
  expect(await balanceOf(page, b.savings, b.uah)).toBe(2485.5);
  expect(await balanceOf(page, icu, b.uah)).toBe(0);
});

test('member records one part of a bond held on two accounts, skips the other and returns it', async ({
  page,
}) => {
  await registerWithWallet(page);
  const base = await bondWithDueCoupon(page);
  const icu = await broker(page, base, 'ICU Broker', '30');
  const bcs = await broker(page, base, 'BCS Broker', '20');
  const b = await linkSubject(page, base);
  await setSettings(page, b, [
    { account: icu, payoutAccount: b.savings },
    { account: bcs, payoutAccount: b.savings },
  ]);

  await page.goto(`/subjects/${b.subject}`);
  await expect(page.getByRole('main')).toContainText('до запису 2 з 2');
  const first = partRow(page, 'ICU Broker');
  const second = partRow(page, 'BCS Broker');
  await expect(first).toContainText('2 485,50');
  await expect(second).toContainText('1 657,00');
  await expect(second.getByRole('button', { name: 'Записати' })).toBeVisible();
  await expect(second.getByRole('button', { name: "Прив'язати" })).toBeVisible();

  await first.getByRole('button', { name: 'Записати' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Записати' }).click();
  await expect(page.getByText('Купон записано')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('до запису 1 з 2');
  await expect(partRow(page, 'ICU Broker').getByRole('link', { name: /записано/ })).toBeVisible();
  await expect(partRow(page, 'ICU Broker').getByRole('button', { name: 'Повернути' })).toHaveCount(
    0,
  );

  await partRow(page, 'BCS Broker').getByRole('button', { name: 'Пропустити' }).click();
  await expect(page.getByText('Виплату пропущено')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('закрито');
  expect(await balanceOf(page, b.savings, b.uah)).toBe(2485.5);

  const folded = page
    .locator('.pay-row', { hasText: 'закрито' })
    .locator('.pay-disc[aria-expanded="false"]');
  if (await folded.count()) await folded.click();
  await expect(partRow(page, 'BCS Broker')).toContainText('пропущено');
  await partRow(page, 'BCS Broker').getByRole('button', { name: 'Повернути' }).click();
  await expect(page.getByText('Виплату повернуто до запису')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('до запису 1 з 2');
  await expect(partRow(page, 'BCS Broker').getByRole('button', { name: 'Записати' })).toBeVisible();
});

test('the actions of a due part stay inside its card on a phone', async ({ page }) => {
  await registerWithWallet(page);
  const base = await bondWithDueCoupon(page);
  const icu = await broker(page, base, 'ICU Broker', '30');
  const b = await linkSubject(page, base);
  await setSettings(page, b, [{ account: icu, payoutAccount: b.savings }]);
  for (const width of [390, 360])
    for (const path of ['/subjects/instruments', `/subjects/${b.subject}`]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(path);
      const part = page.locator('.pay-card-part').first();
      const skip = part.getByRole('button', { name: 'Пропустити' });
      await expect(skip).toBeVisible();
      const card = (await part.boundingBox())!;
      const button = (await skip.boundingBox())!;
      expect(button.x + button.width).toBeLessThanOrEqual(card.x + card.width);
    }
});

test('the payments to record keep their names and actions readable at every width', async ({
  page,
  browserName: _browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
  await registerWithWallet(page);
  const one = await bondWithDueCoupon(page);
  const reserve = 'Резервний рахунок у цінних паперах';
  const accounts = [
    await broker(page, one, 'Брокер «Приклад»', '30'),
    await broker(page, one, reserve, '20'),
  ];
  const b = await linkSubject(page, one);
  await setSettings(
    page,
    b,
    accounts.map((account) => ({ account, payoutAccount: b.savings })),
  );
  for (const width of [1440, 1100, 900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/subjects/instruments');
    const due = page.locator('section', { has: page.getByRole('heading', { name: 'До запису' }) });
    const part = due.locator('.pay-part, .pay-card-part').filter({ hasText: reserve });
    await expect(part).toBeVisible();
    await expect(due).toContainText(b.name);
    // measured until the page has settled at its new width
    await expect(async () => {
      expect(await cutNames(due.locator('.row-title, .pay-part-name')), `at ${width}`).toEqual([]);
      expect(await fitsWindow(page), `at ${width}`).toBe(true);
      if (width === 390) return;
      // the name has a column of its own, and the three actions stay on one line beside or under the sum
      const name = (await part.locator('.pay-part-name').boundingBox())!;
      expect(name.width, `at ${width}`).toBeGreaterThan(200);
      const actions = part.locator('.pay-acts').locator('button');
      await expect(actions).toHaveCount(3);
      const boxes = await actions.evaluateAll((all) => all.map((e) => e.getBoundingClientRect()));
      expect(Math.max(...boxes.map((x) => x.top))).toBeLessThan(
        Math.min(...boxes.map((x) => x.bottom)),
      );
      expect(Math.min(...boxes.map((x) => x.left))).toBeGreaterThanOrEqual(name.x + name.width);
    }).toPass({ timeout: 5000 });
  }
});

test('the schedule of a bond keeps its sums clear of the statuses and actions at every width', async ({
  page,
  browserName: _browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'wide', 'sets its own viewports');
  await registerWithWallet(page);
  const one = await bondWithDueCoupon(page);
  const accounts = [
    await broker(page, one, 'Брокер «Приклад»', '30'),
    await broker(page, one, 'Резервний рахунок у цінних паперах', '1250'),
  ];
  // the last part has no payout account, so it offers «Налаштувати виплату»
  await broker(page, one, 'Брокер без виплат', '5');
  const b = await linkSubject(page, one);
  await setSettings(
    page,
    b,
    accounts.map((account) => ({ account, payoutAccount: b.savings })),
  );
  // both layouts of the page in both widths of the side bar, and the phone
  for (const width of [1440, 1280, 1200, 1100, 1024, 1000, 940, 900, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/subjects/${b.subject}`);
    await expect(page.getByRole('main')).toContainText('до запису 3 з 3');
    await expect(partRow(page, 'Брокер без виплат')).toContainText('Налаштувати виплату');
    const rows = page.locator('.pay-row, .pay-card-part, .row');
    expect(await coveredSums(rows), `at ${width}`).toEqual([]);
    expect(await cutNames(page.locator('.pay-grid .row-title')), `at ${width}`).toEqual([]);
    expect(await fitsWindow(page), `at ${width}`).toBe(true);
  }
});

test('member links an existing inflow entry to a due part, sees it rewritten, and unlinks it', async ({
  page,
}) => {
  await registerWithWallet(page);
  const base = await bondWithDueCoupon(page);
  const icu = await broker(page, base, 'ICU Broker', '30');
  const bcs = await broker(page, base, 'BCS Broker', '20');
  const other = await createAccount(page, { name: 'Інші доходи', type: 'Income' });
  const b = await linkSubject(page, base);
  await setSettings(page, b, [
    { account: icu, payoutAccount: b.savings },
    { account: bcs, payoutAccount: b.savings },
  ]);
  const entry = await createIncome(page, {
    account: b.savings,
    category: other,
    asset: b.uah,
    amount: '2480',
    description: 'Купон від брокера',
    datetime: iso(1),
  });

  await page.goto(`/subjects/${b.subject}`);
  await partRow(page, 'ICU Broker').getByRole('button', { name: "Прив'язати" }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: "Прив'язати операцію" })).toBeVisible();
  const submit = dialog.getByRole('button', { name: "Прив'язати", exact: true });
  await expect(submit).toBeDisabled();
  await dialog.locator('.cand-row', { hasText: 'Купон від брокера' }).click();
  await expect(dialog).toContainText('−5,50');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText("Операцію прив'язано до виплати")).toBeVisible();
  await expect(partRow(page, 'ICU Broker').getByRole('link', { name: /прив'язано/ })).toBeVisible();

  const linked = (await (await page.request.get(`/api/entries/${entry}`)).json()) as {
    version: number;
    postings: { account: string; amount: string; subject: string | null }[];
  };
  expect(linked.version).toBe(2);
  expect(linked.postings.some((p) => p.account === b.income && p.subject === b.subject)).toBe(true);
  expect(linked.postings.some((p) => p.account === other)).toBe(false);

  await partRow(page, 'ICU Broker').getByRole('button', { name: 'Повернути' }).click();
  await expect(page.getByText('Виплату повернуто до запису')).toBeVisible();
  const restored = (await (await page.request.get(`/api/entries/${entry}`)).json()) as {
    postings: { account: string; amount: string }[];
  };
  expect(restored.postings.some((p) => p.account === other && p.amount === '-2480')).toBe(true);
  expect(restored.postings.some((p) => p.account === b.income)).toBe(false);
  await expect(partRow(page, 'ICU Broker').getByRole('button', { name: 'Записати' })).toBeVisible();
});
