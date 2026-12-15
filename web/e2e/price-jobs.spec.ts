import { type Page, expect, test } from '@playwright/test';

import { createGlobalAsset, makeAdmin, registerWithWallet, uniqueUser } from './helpers';

/** Today in the server's market-data zone, as the jobs list tells it: the host's zone does not matter. */
async function serverToday(page: Page): Promise<string> {
  const response = await page.request.get('/api/admin/price-jobs');
  expect(response.status()).toBe(200);
  return ((await response.json()) as { today: string }).today;
}

/** The date `daysAgo` days before `base` (`2026-12-15`); negative values are in the future. */
function before(base: string, daysAgo: number): string {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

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

/** Takes every asset out of the job's mapping, so a run counts only what the test mapped (the database outlives a run). */
async function emptyMapping(page: Page, job: string): Promise<void> {
  const list = await page.request.get(`/api/admin/price-jobs/${job}/assets`);
  expect(list.status()).toBe(200);
  for (const { asset } of (await list.json()) as { asset: string }[]) {
    const removed = await page.request.delete(`/api/admin/price-jobs/${job}/assets/${asset}`);
    expect(removed.status()).toBe(204);
  }
}

test('an administrator maps a bond, runs the accrual for three days and sees the prices', async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'wide',
    'the job and its mapping are shared by every project, so one run is enough',
  );
  const admin = uniqueUser('adm');
  await registerWithWallet(page, 'Домашній', admin);
  makeAdmin(admin);
  await page.reload();
  await emptyMapping(page, 'BondAccrual');

  const today = await serverToday(page);
  const date = (daysAgo: number): string => before(today, daysAgo);
  const uah = await globalUah(page);
  const code = ticker('UA');
  const bond = await createGlobalAsset(page, { type: 'Bond', ticker: code, name: `ОВДП ${code}` });
  const terms = await page.request.put(`/api/admin/assets/${bond}/bond`, {
    data: {
      faceValue: '1000',
      faceAsset: uah,
      issuedOn: date(400),
      maturesOn: date(-300),
      coupons: [
        { date: date(-100), amount: '81' },
        { date: date(-300), amount: '81' },
      ],
    },
  });
  expect(terms.status()).toBe(200);

  await page.goto('/admin/price-jobs');
  await expect(page.getByRole('link', { name: 'ОВДП: накопичений купон' })).toBeVisible();
  await page.getByRole('link', { name: 'ОВДП: накопичений купон' }).click();
  await expect(page).toHaveURL(/\/admin\/price-jobs\/BondAccrual$/);
  await expect(page.getByRole('heading', { name: 'ОВДП: накопичений купон' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Активів ще немає' })).toBeVisible();

  await page.getByRole('button', { name: 'Додати актив' }).click();
  const mapping = page.getByRole('dialog');
  await expect(
    mapping.getByRole('heading', { name: 'Додати актив до «ОВДП: накопичений купон»' }),
  ).toBeVisible();
  await expect(mapping.getByLabel('Ключ у джерелі')).toHaveCount(0);
  await mapping
    .getByLabel('Актив', { exact: true })
    .selectOption({ label: `${code} · ОВДП ${code}` });
  await mapping.getByRole('button', { name: 'Додати' }).click();
  await expect(mapping).toBeHidden();
  await expect(page.getByRole('row', { name: new RegExp(code) })).toBeVisible();

  await page.getByRole('button', { name: 'Запустити' }).click();
  const run = page.getByRole('dialog');
  await expect(
    run.getByRole('heading', { name: 'Запустити «ОВДП: накопичений купон»' }),
  ).toBeVisible();
  await run.getByRole('radio', { name: 'Проміжок' }).click();
  await run.getByLabel('Від').fill(date(2));
  await run.getByLabel('До').fill(date(0));
  await run.getByRole('button', { name: 'Запустити' }).click();
  await expect(run).toBeHidden();

  const row = page.locator('.runs tbody tr').first();
  await expect(row).toContainText('Успішно', { timeout: 30_000 });
  await expect(row.locator('td').nth(5)).toHaveText('3');

  await page.goto(`/admin/assets/${bond}`);
  const prices = page.locator('.report-table tbody tr').filter({ hasText: '=' });
  await expect(prices).toHaveCount(3);
  await expect(prices.first()).toContainText(`1 ${code} = `);
  await expect(prices.first()).toContainText(/= 1\s0\d\d,\d\d/);
});
