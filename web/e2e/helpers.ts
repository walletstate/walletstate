import { execFileSync } from 'node:child_process';

import { type APIRequestContext, type Locator, type Page, expect } from '@playwright/test';

export const password = 'correct horse battery';

/** A username no other test or run uses. */
export function uniqueUser(prefix = 'e2e'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Registers a fresh user and creates their first wallet; ends on Головна. */
export async function registerWithWallet(
  page: Page,
  wallet = 'Домашній',
  username = uniqueUser(),
): Promise<string> {
  await page.goto('/register');
  await page.getByLabel("Ім'я користувача").fill(username);
  await page.getByLabel('Як до вас звертатися').fill('Тест Користувач');
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByLabel('Повторіть пароль').fill(password);
  await page.getByRole('button', { name: 'Зареєструватися' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByLabel('Назва гаманця').fill(wallet);
  await page.getByRole('button', { name: 'Створити гаманець' }).click();
  await expect(page).toHaveURL(/\/home$/);
  return username;
}

export async function openUserMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Меню користувача' }).click();
}

export async function signIn(page: Page, username: string, pass = password): Promise<void> {
  await page.getByLabel("Ім'я користувача").fill(username);
  await page.getByLabel('Пароль').fill(pass);
  await page.getByRole('button', { name: 'Увійти' }).click();
}

/** Signs out from the user menu and waits until the sign-in screen is shown. */
export async function signOut(page: Page): Promise<void> {
  await openUserMenu(page);
  await page.getByRole('menuitem', { name: 'Вийти' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

/** Runs SQL in the compose database, the way the README says. Only for values the caller has validated. */
function psql(sql: string): string {
  return execFileSync(
    'docker',
    ['compose', 'exec', '-T', 'db', 'psql', '-U', 'postgres', '-d', 'walletstate', '-c', sql],
    { cwd: '..', stdio: 'pipe', encoding: 'utf8' },
  );
}

/** Makes the user an administrator, the way the README says: SQL in the compose database. Reload the page afterwards. */
export function makeAdmin(username: string): void {
  if (!/^[a-z0-9-]+$/.test(username)) throw new Error(`unexpected username ${username}`);
  psql(`UPDATE users SET role = 'Admin' WHERE username = '${username}'`);
}

/** Makes an invitation expired (its time ran out an hour ago); `code` is the 12 characters the server returned. */
export function expireInvite(code: string): void {
  if (!/^[A-HJ-NP-Z2-9]{12}$/.test(code)) throw new Error(`unexpected invitation code ${code}`);
  psql(`UPDATE wallet_invites SET valid_to = now() - interval '1 hour' WHERE code = '${code}'`);
}

/** Gives a stored card the content only a newer version knows; `dashboard` is an id the server returned. */
export function storeNewerCard(dashboard: string, card: number): void {
  if (!/^\d+$/.test(dashboard)) throw new Error(`unexpected dashboard id ${dashboard}`);
  psql(
    `UPDATE dashboards SET cards = jsonb_set(cards, '{${card},content}', '${newerContent}') WHERE id = ${dashboard}`,
  );
}

const newerContent = '{"type": "Sparkline", "series": [1, 2]}';

/** Whether the stored card at `card` still has that content, whole. */
export function hasNewerCard(dashboard: string, card: number): boolean {
  if (!/^\d+$/.test(dashboard)) throw new Error(`unexpected dashboard id ${dashboard}`);
  return psql(
    `SELECT cards->${card}->'content' = '${newerContent}'::jsonb FROM dashboards WHERE id = ${dashboard}`,
  ).includes(' t\n');
}

/** Picks the reporting currency of the current wallet through the API; its name and zone stay. */
export async function setReportingCurrency(page: Page, asset: string | null): Promise<void> {
  const current = await page.request.get('/api/wallets/current');
  expect(current.ok()).toBe(true);
  const { name, zone } = (await current.json()) as { name: string; zone: string };
  const response = await page.request.put('/api/wallets/current', {
    data: { name, zone, displayAsset: asset },
  });
  expect(response.ok()).toBe(true);
}

/** An own asset created through the API as the signed-in user of `page`; returns its id. */
export async function createAsset(
  page: Page,
  asset: {
    type: string;
    ticker: string;
    name: string;
    symbol?: string;
    scale?: number;
    identifiers?: { key: string; value: string }[];
  },
): Promise<string> {
  const response = await page.request.post('/api/assets', {
    data: { identifiers: [], ...asset },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** A folder created through the API as the signed-in user of `page`; returns its id. */
export async function createFolder(
  page: Page,
  name: string,
  parent?: string,
  kind: 'Accounts' | 'Assets' | 'Income' | 'Expense' | 'Subjects' = 'Accounts',
): Promise<string> {
  const response = await page.request.post('/api/folders', {
    data: { kind, name, parent: parent ?? null },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** A subject created through the API as the signed-in user of `page`; returns its id. */
export async function createSubject(
  page: Page,
  subject: {
    name: string;
    folder?: string;
    link?: object;
    tags?: { key: string; value: string }[];
  },
): Promise<string> {
  const response = await page.request.post('/api/subjects', {
    data: { folder: null, link: null, tags: [], ...subject },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** A subject with this name from the list endpoint, as the signed-in user of `page` sees it. */
export async function findSubject(
  page: Page,
  name: string,
): Promise<{ id: string; folder: string | null; idx: number; isActive: boolean }> {
  const response = await page.request.get('/api/subjects');
  const list = (await response.json()) as {
    id: string;
    name: string;
    folder: string | null;
    idx: number;
    isActive: boolean;
  }[];
  const found = list.find((s) => s.name === name);
  if (!found) throw new Error(`no subject named ${name}`);
  return found;
}

/** An account created through the API as the signed-in user of `page`; returns its id. */
export async function createAccount(
  page: Page,
  account: {
    name: string;
    type?: 'Asset' | 'Liability' | 'Income' | 'Expense';
    folder?: string;
    supportedAssets?: string[];
    tags?: { key: string; value: string }[];
  },
): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: { type: 'Asset', folder: null, supportedAssets: [], tags: [], ...account },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** Waits for the net worth card on «Рахунки»: it appears after the tree and moves it down, so rows measured earlier are off. */
export async function netWorthShown(page: Page): Promise<void> {
  await expect(page.locator('section.card', { hasText: 'Чиста вартість' })).toBeVisible();
}

/** The account with this name from the list endpoint, as the signed-in user of `page` sees it. */
export async function findAccount(
  page: Page,
  name: string,
): Promise<{ id: string; folder: string | null; idx: number; isActive: boolean }> {
  const response = await page.request.get('/api/accounts');
  const list = (await response.json()) as {
    id: string;
    name: string;
    folder: string | null;
    idx: number;
    isActive: boolean;
  }[];
  const found = list.find((a) => a.name === name);
  if (!found) throw new Error(`no account named ${name}`);
  return found;
}

/** A global asset created through the admin API; `page` must be signed in as an administrator. Returns its id. */
export async function createGlobalAsset(
  page: Page,
  asset: { type: string; ticker: string; name: string },
): Promise<string> {
  const response = await page.request.post('/api/admin/assets', {
    data: { identifiers: [], ...asset },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** Enables an asset in the current wallet through the API; returns the wallet asset as the server sees it. */
export async function enableAsset(page: Page, asset: string): Promise<void> {
  const response = await page.request.post('/api/wallet-assets', { data: { asset } });
  expect(response.status()).toBe(200);
}

/** The row of a folder or a leaf with this label in the tree of the page. */
export function treeRow(page: Page, name: string): Locator {
  const exact = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page.locator('.tree-item').filter({
    has: page.locator('.tree-label', { hasText: new RegExp(`^${exact}$`) }),
  });
}

/** Drags a tree row onto another one: `at` is the share of the target's height the pointer ends on. */
export async function dragRow(page: Page, from: string, to: string, at: number): Promise<void> {
  const source = await treeRow(page, from).boundingBox();
  const target = await treeRow(page, to).boundingBox();
  if (!source || !target) throw new Error(`cannot drag ${from} onto ${to}: a row is not shown`);
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2 + 12, {
    steps: 4,
  });
  await page.mouse.move(target.x + target.width / 2, target.y + target.height * at, { steps: 12 });
  await page.mouse.up();
}

/** What the entry tests need: two currencies, accounts in a folder and categories, all created through the API. */
export interface Books {
  readonly uah: string;
  readonly usd: string;
  readonly monoBlack: string;
  readonly bankUah: string;
  readonly bankUsd: string;
  readonly groceries: string;
  readonly fees: string;
  readonly salary: string;
}

/** `scale` is the decimal places of both currencies; none by default. */
export async function seedBooks(page: Page, scale?: number): Promise<Books> {
  const uah = await createAsset(page, {
    type: 'Fiat',
    ticker: 'UAH',
    name: 'Гривня',
    symbol: '₴',
    scale,
  });
  const usd = await createAsset(page, {
    type: 'Fiat',
    ticker: 'USD',
    name: 'Долар США',
    symbol: '$',
    scale,
  });
  const banks = await createFolder(page, 'Банки');
  const monoBlack = await createAccount(page, {
    name: 'Mono Black',
    folder: banks,
    supportedAssets: [uah, usd],
  });
  const bankUah = await createAccount(page, {
    name: 'Bank UAH',
    folder: banks,
    supportedAssets: [uah],
  });
  const bankUsd = await createAccount(page, {
    name: 'Bank USD',
    folder: banks,
    supportedAssets: [usd],
  });
  const groceries = await createAccount(page, { name: 'Продукти', type: 'Expense' });
  const fees = await createAccount(page, { name: 'Комісії', type: 'Expense' });
  const salary = await createAccount(page, { name: 'Зарплата', type: 'Income' });
  return { uah, usd, monoBlack, bankUah, bankUsd, groceries, fees, salary };
}

interface SimpleEntry {
  account: string;
  category: string;
  asset: string;
  amount: string;
  description?: string;
  datetime?: string;
  subject?: string;
  tags?: { key: string; value: string }[];
}

async function createSimple(
  page: Page,
  kind: 'Spending' | 'Income',
  entry: SimpleEntry,
): Promise<string> {
  const { account, category, asset, amount, description, datetime, subject, tags } = entry;
  const response = await page.request.post('/api/entries/simple', {
    data: {
      datetime: datetime ?? new Date().toISOString(),
      description: description ?? null,
      tags: tags ?? [],
      form: { kind, account, category, asset, amount, subject: subject ?? null },
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** A spending recorded through the simple API; returns the entry's id. */
export const createSpending = (page: Page, entry: SimpleEntry): Promise<string> =>
  createSimple(page, 'Spending', entry);

/** An income recorded through the simple API; returns the entry's id. */
export const createIncome = (page: Page, entry: SimpleEntry): Promise<string> =>
  createSimple(page, 'Income', entry);

/** Picks the option of a select by a part of its text (options may carry the balance after the name). */
export async function choose(select: Locator, text: string): Promise<void> {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const option = select.locator('option', { hasText: new RegExp(escaped) }).first();
  const value = await option.getAttribute('value');
  if (value === null) throw new Error(`no option «${text}»`);
  await select.selectOption(value);
}

/** What the page-layout tests need, shaped like the owner's real data: service tags, three bonds on one account, USD and EUR. */
export interface RealBooks {
  readonly uah: string;
  readonly usd: string;
  readonly monoBlack: string;
  readonly monoUsd: string;
  readonly savings: string;
  readonly subject: string;
  readonly bond: string;
}

export const monoBlackName = 'Mono Black (A)';
export const monoUsdName = 'Mono USD (B)';
export const savingsName = 'Моно накопичення (A)';
export const bondTickers = ['UA4000238968', 'UA4000238992', 'UA4000239081'];

/** Accounts of a family on real-looking tags and balances; the reporting currency is UAH, USD costs 41,5 and a bond 1000. */
export async function seedRealBooks(page: Page): Promise<RealBooks> {
  const uah = await createAsset(page, { type: 'Fiat', ticker: 'UAH', name: 'Гривня', symbol: '₴' });
  const usd = await createAsset(page, {
    type: 'Fiat',
    ticker: 'USD',
    name: 'Долар США',
    symbol: '$',
  });
  const eur = await createAsset(page, { type: 'Fiat', ticker: 'EUR', name: 'Євро', symbol: '€' });
  const bonds: string[] = [];
  for (const ticker of bondTickers)
    bonds.push(await createAsset(page, { type: 'Bond', ticker, name: `Облігація ${ticker}` }));
  const price = await page.request.post('/api/prices', {
    data: { at: new Date().toISOString(), base: usd, quote: uah, value: '41.5' },
  });
  expect(price.status()).toBe(201);
  for (const bond of bonds) {
    const bondPrice = await page.request.post('/api/prices', {
      data: { at: new Date().toISOString(), base: bond, quote: uah, value: '1000' },
    });
    expect(bondPrice.status()).toBe(201);
  }
  await setReportingCurrency(page, uah);
  const folder = await createFolder(page, '[A] MonoBank');
  const service = (owner: string) => [
    { key: 'bank', value: 'monobank' },
    { key: 'mono-account', value: 'sample-account-0001bl' },
    { key: 'owner', value: owner },
  ];
  const monoBlack = await createAccount(page, {
    name: monoBlackName,
    folder,
    supportedAssets: [uah],
    tags: service('A'),
  });
  const monoWhite = await createAccount(page, {
    name: 'Mono White (A)',
    folder,
    supportedAssets: [uah, eur],
    tags: service('A'),
  });
  const monoUsd = await createAccount(page, {
    name: monoUsdName,
    supportedAssets: [usd],
    tags: service('B'),
  });
  const savings = await createAccount(page, {
    name: savingsName,
    folder,
    supportedAssets: [uah, ...bonds],
    tags: [
      { key: 'bank', value: 'monobank' },
      { key: 'owner', value: 'A' },
    ],
  });
  const groceries = await createAccount(page, { name: 'Продукти', type: 'Expense' });
  const salary = await createAccount(page, { name: 'Зарплата', type: 'Income' });
  const subject = await createSubject(page, {
    name: 'Квартира на Подолі',
    tags: [{ key: 'place', value: 'podil' }],
  });
  const tags = (owner: string) => [{ key: 'owner', value: owner }];
  await createIncome(page, {
    account: monoBlack,
    category: salary,
    asset: uah,
    amount: '4000',
    tags: tags('A'),
  });
  await createSpending(page, {
    account: monoBlack,
    category: groceries,
    asset: uah,
    amount: '10218.35',
    description: 'Сільпо',
    tags: tags('A'),
    subject,
  });
  await createIncome(page, {
    account: monoUsd,
    category: salary,
    asset: usd,
    amount: '1240.75',
    tags: tags('B'),
  });
  await createIncome(page, { account: monoWhite, category: salary, asset: uah, amount: '1200' });
  await createIncome(page, { account: monoWhite, category: salary, asset: eur, amount: '300' });
  for (const id of bonds)
    await createIncome(page, {
      account: savings,
      category: salary,
      asset: id,
      amount: '50',
      subject,
    });
  const [bond] = bonds;
  if (!bond) throw new Error('no bond is seeded');
  return { uah, usd, monoBlack, monoUsd, savings, subject, bond };
}

/** The instant of local noon of a date in a zone. */
function localNoon(year: number, month: number, day: number, zone: string): string {
  const guess = Date.UTC(year, month - 1, day, 12);
  const wall = new Date(guess).toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T') + 'Z';
  return new Date(guess - (Date.parse(wall) - guess)).toISOString();
}

/** The first days of this month and of the month before it in the wallet's zone, which is where the server counts. */
export async function monthStarts(page: Page) {
  const current = await page.request.get('/api/wallets/current');
  const { zone } = (await current.json()) as { zone: string };
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: zone });
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const last = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    thisMonth: localNoon(year, month, 1, zone),
    lastMonth: localNoon(last.year, last.month, 1, zone),
    lastFrom: `${last.year}-${pad(last.month)}-01`,
  };
}

/** The text of a select's chosen option is as wide as the select allows: nothing is cut. */
export async function textFits(select: Locator): Promise<boolean> {
  return select.evaluate((e) => {
    const element = e as HTMLSelectElement;
    const style = getComputedStyle(element);
    const text = element.selectedOptions[0]?.textContent?.trim() ?? '';
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${style.font};letter-spacing:${style.letterSpacing}`;
    probe.textContent = text;
    document.body.append(probe);
    const wide = probe.getBoundingClientRect().width;
    probe.remove();
    const pad =
      (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
    return element.scrollWidth <= element.clientWidth && wide <= element.clientWidth - pad + 1;
  });
}

/** The names among `names` whose text is cut by their box; the test expects none. */
export async function cutNames(names: Locator): Promise<string[]> {
  return names.evaluateAll((all) =>
    all
      .filter((e) => e.scrollWidth > e.clientWidth && getComputedStyle(e).display !== 'inline')
      .map((e) => e.textContent.trim()),
  );
}

/** Whether the page fits its window: neither the page nor its content scrolls sideways. */
export async function fitsWindow(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    [document.documentElement, document.querySelector('main')].every(
      (e) => e !== null && e.scrollWidth <= e.clientWidth,
    ),
  );
}

/** The sums of `rows` with a status, a link or a button of their row drawn over them; the test expects none. */
export async function coveredSums(rows: Locator): Promise<string[]> {
  return rows.evaluateAll((all) =>
    all.flatMap((row) => {
      const others = [...row.querySelectorAll('button, a, .pill, .sched-status')].map((e) =>
        e.getBoundingClientRect(),
      );
      return [...row.querySelectorAll('.amount')]
        .filter((sum) => {
          // the drawn text, which may be wider than its column
          const text = document.createRange();
          text.selectNodeContents(sum);
          const s = text.getBoundingClientRect();
          return others.some(
            (o) =>
              Math.min(s.right, o.right) - Math.max(s.left, o.left) > 1 &&
              Math.min(s.bottom, o.bottom) - Math.max(s.top, o.top) > 1,
          );
        })
        .map((sum) => sum.textContent.trim());
    }),
  );
}

/** Registers a fresh user with a wallet and makes them an administrator. */
export async function registerAdmin(page: Page): Promise<string> {
  const username = await registerWithWallet(page);
  makeAdmin(username);
  await page.reload();
  return username;
}

/** A suffix for names no other test or run uses. */
export const uniqueSuffix = (): string =>
  Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/** A ticker no other test or run uses. */
export const uniqueTicker = (prefix: string): string =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();

export const instantAgo = (days: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
};

export const dayAgo = (days: number): string => instantAgo(days).slice(0, 10);

/** The text of an amount, whatever spaces group its digits. */
export const money = (text: string): RegExp =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'));

/** The id in the answer to a creation. */
export async function createdId(
  response: Awaited<ReturnType<Page['request']['post']>>,
): Promise<string> {
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

export async function balanceOf(page: Page, account: string, asset: string): Promise<string> {
  const response = await page.request.get('/api/balances');
  const list = (await response.json()) as { account: string; asset: string; amount: string }[];
  return list.find((b) => b.account === account && b.asset === asset)?.amount ?? '0';
}

/** The id of the seeded global hryvnia. */
export async function globalUah(page: Page): Promise<string> {
  const response = await page.request.get('/api/assets?q=UAH&type=Fiat');
  expect(response.status()).toBe(200);
  const items = (
    (await response.json()) as { items: { id: string; ticker: string; scope: string }[] }
  ).items;
  const found = items.find((a) => a.ticker === 'UAH' && a.scope === 'Global');
  if (!found) throw new Error('the global UAH is not seeded');
  return found.id;
}

export const treeLabels = (page: Page): Locator => page.locator('main .tree-item .tree-label');

/** Chooses an item in the «⋯» menu of a folder's row. */
export async function folderMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з папкою ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Chooses an item in the «⋯» menu of an asset's row. */
export async function assetMenu(page: Page, name: string, item: string): Promise<void> {
  await treeRow(page, name).hover();
  await page.getByRole('button', { name: `Дії з активом ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** A card of the analytics pages. */
export const totalsCard = (page: Page, title: string): Locator =>
  page.locator('main .totals-card').filter({ has: page.getByRole('heading', { name: title }) });

/** A card of a dashboard. */
export const dashCard = (page: Page, title: string): Locator =>
  page
    .locator('ws-dash-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

export async function createDashboard(
  page: Page,
  name: string,
  cards: readonly object[],
): Promise<string> {
  return createdId(await page.request.post('/api/dashboards', { data: { name, cards } }));
}

/** Saves the dashboard that is being edited. */
export async function saveDashboard(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Зберегти' })).toHaveCount(0);
}

/** Checks that neither the card's body nor the page scrolls sideways. */
export async function fitsCard(card: Locator): Promise<void> {
  const over = await card.evaluate((el) => {
    const body = el.querySelector('.dash-card-body') ?? el;
    const page = document.documentElement;
    return [body.scrollWidth - body.clientWidth, page.scrollWidth - page.clientWidth];
  });
  expect(Math.max(...over)).toBeLessThanOrEqual(0);
}

export const filterChips = (page: Page): Locator =>
  page.locator('main .active-filters .filter-chip');

/** The filters of a phone. */
export const filterSheet = (page: Page): Locator => page.getByRole('dialog', { name: 'Фільтри' });

/** Opens a section of the filters when it is folded. */
export async function openFilterSection(scope: Locator, name: string): Promise<void> {
  const head = scope.locator('.filter-section-head').filter({ hasText: name });
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
}

/** Ticks the row of a check list by its label. */
export async function tickFilter(scope: Locator, page: Page, label: string): Promise<void> {
  await scope
    .locator('.check-row')
    .filter({ has: page.getByText(label, { exact: true }) })
    .click();
}

export const openDialog = (page: Page): Locator => page.locator('.cdk-dialog-container');

/** The panel of the icon picker. */
export const pickerPanel = (page: Page): Locator => page.locator('.pic-panel');

/** On a phone the panel stays open after a choice: «Готово» closes it. */
export async function closePicker(page: Page): Promise<void> {
  const done = pickerPanel(page).getByRole('button', { name: 'Готово' });
  await expect
    .poll(async () => (await done.isVisible()) || (await pickerPanel(page).isHidden()))
    .toBe(true);
  if (await done.isVisible()) await done.click();
  await expect(pickerPanel(page)).toBeHidden();
}

/** A field of a mapper's extraction. */
export const mapperField = (
  name: string,
  source: string,
  type: string,
  transform: object = {},
) => ({
  name,
  source,
  type,
  transform: { decimalComma: false, scale: 0, negate: false, ...transform },
});

/** Delivers a body to a webhook. */
export async function postToHook(
  request: APIRequestContext,
  hook: string,
  body: object,
): Promise<void> {
  const response = await request.post(hook, {
    data: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status()).toBe(200);
}
