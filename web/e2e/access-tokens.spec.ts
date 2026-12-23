import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

import { createGlobalAsset, makeAdmin, registerWithWallet, seedBooks } from './helpers';

/** One JSON-RPC request to the MCP endpoint with an access token, from the test as a client would. */
async function mcp(
  request: APIRequestContext,
  secret: string,
  method: string,
  params: object = {},
  endpoint = '/api/mcp',
) {
  return request.post(endpoint, {
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: 'application/json, text/event-stream',
    },
    data: { jsonrpc: '2.0', id: 1, method, params },
  });
}

/** The «Створити токен» button of the page that is on screen (the card's head on wide screens, under the list on phones). */
const createButton = (page: Page) => page.getByRole('button', { name: 'Створити токен' }).first();

/** Creates a token in the profile's dialog; leaves the dialog open on the secret and returns the secret. */
async function createToken(page: Page, name: string, readWrite: boolean): Promise<string> {
  await page.goto('/profile');
  await createButton(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Новий токен доступу' })).toBeVisible();
  await expect(dialog.getByLabel('Гаманець')).toHaveValue(/\d+/);
  // Only an administrator is asked what the token opens.
  await expect(dialog.getByRole('radiogroup', { name: 'Призначення' })).toHaveCount(0);
  await dialog.getByLabel('Назва').fill(name);
  if (readWrite) await dialog.getByRole('radio', { name: 'Читання і зміни' }).click();
  await dialog.getByRole('button', { name: 'Створити токен' }).click();
  await expect(dialog.getByRole('heading', { name: `Токен «${name}» створено` })).toBeVisible();
  const secret = await dialog.getByLabel('Токен', { exact: true }).inputValue();
  expect(secret).toMatch(/^wsat_[A-Za-z0-9_-]{43}$/);
  return secret;
}

test('a read-only token connects an assistant, sees the wallet, cannot write and stops when revoked', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  await seedBooks(page);
  const secret = await createToken(page, 'Claude Code', false);

  const dialog = page.getByRole('dialog');
  const url = `${new URL(page.url()).origin}/api/mcp`;
  await expect(dialog.getByLabel('Адреса MCP-сервера')).toHaveValue(url);
  await expect(dialog.locator('.code-snippet')).toHaveText(
    `claude mcp add --transport http walletstate ${url} --header "Authorization: Bearer ${secret}"`,
  );
  await dialog.getByRole('tab', { name: 'Інші клієнти' }).click();
  await expect(dialog.locator('.code-snippet')).toContainText('"mcpServers"');
  expect(JSON.parse((await dialog.locator('.code-snippet').textContent()) ?? '')).toEqual({
    mcpServers: {
      walletstate: { type: 'http', url, headers: { Authorization: `Bearer ${secret}` } },
    },
  });
  await dialog.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(secret);
  const row = page.locator('.token-row').filter({ hasText: 'Claude Code' });
  await expect(row).toContainText('Лише читання');
  await expect(row).toContainText(`wsat_…${secret.slice(-4)}`);
  await expect(row).toContainText('Не використовувався');

  const initialized = await mcp(request, secret, 'initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'e2e', version: '1' },
  });
  expect(initialized.status()).toBe(200);
  const handshake = (await initialized.json()) as {
    result: { protocolVersion: string; serverInfo: { name: string } };
  };
  expect(handshake.result.protocolVersion).toBe('2025-06-18');
  expect(handshake.result.serverInfo.name).toBe('walletstate');

  const listed = await mcp(request, secret, 'tools/list');
  const tools = (
    (await listed.json()) as { result: { tools: { name: string }[] } }
  ).result.tools.map((t) => t.name);
  expect(tools).toContain('listEntries');
  expect(tools).not.toContain('createEntry');

  const accounts = await mcp(request, secret, 'tools/call', {
    name: 'listAccounts',
    arguments: {},
  });
  const accountsBody = (await accounts.json()) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  expect(accountsBody.result.isError).toBeFalsy();
  expect(accountsBody.result.content[0]?.text).toContain('Mono Black');

  const written = await mcp(request, secret, 'tools/call', { name: 'createEntry', arguments: {} });
  expect(((await written.json()) as { error: { code: number } }).error.code).toBe(-32602);

  await page.reload();
  await expect(row).not.toContainText('Не використовувався');

  await row.getByRole('button', { name: 'Відкликати' }).click();
  const confirm = page.getByRole('dialog');
  await expect(
    confirm.getByRole('heading', { name: 'Відкликати токен «Claude Code»?' }),
  ).toBeVisible();
  await confirm.getByRole('button', { name: 'Відкликати' }).click();
  await expect(page.getByText('Токен відкликано')).toBeVisible();
  await expect(page.locator('.token-row')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Підключіть AI-асистента' })).toBeVisible();

  const refused = await mcp(request, secret, 'tools/list');
  expect(refused.status()).toBe(401);
});

test('a read-write token records an entry that the entries page shows', async ({
  page,
  request,
}) => {
  await registerWithWallet(page);
  const books = await seedBooks(page);
  const secret = await createToken(page, 'Помічник', true);
  await page.getByRole('dialog').getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('.token-row').filter({ hasText: 'Читання і зміни' })).toBeVisible();

  const tools = await mcp(request, secret, 'tools/list');
  const names = (
    (await tools.json()) as { result: { tools: { name: string }[] } }
  ).result.tools.map((t) => t.name);
  expect(names).toContain('createEntry');

  const created = await mcp(request, secret, 'tools/call', {
    name: 'createSimpleEntry',
    arguments: {
      body: {
        datetime: new Date().toISOString(),
        description: 'Кава від асистента',
        tags: [],
        form: {
          kind: 'Spending',
          account: books.monoBlack,
          category: books.groceries,
          asset: books.uah,
          amount: '95.50',
          subject: null,
        },
      },
    },
  });
  const result = ((await created.json()) as { result: { isError?: boolean } }).result;
  expect(result.isError).toBeFalsy();

  await page.goto('/entries');
  const entry = page.locator('main .row').filter({ hasText: 'Кава від асистента' });
  await expect(entry).toContainText(/−95,50\s*₴/);
});

test('at the limit of 20 tokens the dialog says so and offers only «Закрити»', async ({ page }) => {
  await registerWithWallet(page);
  const current = await page.request.get('/api/wallets/current');
  expect(current.ok()).toBe(true);
  const { id: walletId } = (await current.json()) as { id: string };
  try {
    for (let i = 1; i <= 20; i++) {
      const made = await page.request.post('/api/access-tokens', {
        data: {
          name: `Токен ${i}`,
          target: { kind: 'Wallet', walletId },
          scope: 'Read',
          expiresInDays: 30,
        },
      });
      expect(made.ok()).toBe(true);
    }

    await page.goto('/profile');
    await createButton(page).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Назва').fill('Двадцять перший');
    await dialog.getByRole('button', { name: 'Створити токен' }).click();
    await expect(dialog.getByRole('alert')).toContainText('У вас уже 20 токенів');
    await expect(dialog.getByLabel('Назва')).toHaveValue('Двадцять перший');
    await expect(dialog.getByRole('button', { name: 'Створити токен' })).toHaveCount(0);
    // The dialog's own close icon is also named «Закрити»; the footer action is the last one.
    const close = dialog.getByRole('button', { name: 'Закрити', exact: true }).last();
    await expect(close).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Скасувати' })).toHaveCount(0);
    await close.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    const listed = await page.request.get('/api/access-tokens');
    const tokens = listed.ok() ? ((await listed.json()) as { id: string }[]) : [];
    for (const token of tokens) await page.request.delete(`/api/access-tokens/${token.id}`);
  }
});

/** The result of a tool call on the admin endpoint; the call must have succeeded. */
async function adminTool(
  request: APIRequestContext,
  secret: string,
  name: string,
  args: object,
): Promise<string> {
  const response = await mcp(
    request,
    secret,
    'tools/call',
    { name, arguments: args },
    '/api/admin/mcp',
  );
  expect(response.status()).toBe(200);
  const { result } = (await response.json()) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  expect(result.isError).toBeFalsy();
  return result.content[0]?.text ?? '';
}

test('an administrator connects an assistant to administration, which corrects a market price until revoked', async ({
  page,
  request,
}) => {
  makeAdmin(await registerWithWallet(page));
  await page.reload();
  // Assets and a price of this test's own: global data is shared with the other tests.
  const u = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const base = await createGlobalAsset(page, {
    type: 'Crypto',
    ticker: `BTC-${u}`,
    name: `Біткоїн ${u}`,
  });
  const quote = await createGlobalAsset(page, {
    type: 'Fiat',
    ticker: `USD-${u}`,
    name: `Долар ${u}`,
  });
  const price = { base, quote, at: '2026-11-24T12:00:00Z' };
  const made = await page.request.post('/api/admin/prices', {
    data: { ...price, value: '91000' },
  });
  expect(made.status()).toBe(201);

  await page.goto('/profile');
  await createButton(page).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Назва').fill('Довідник цін');
  await expect(dialog.getByRole('combobox', { name: 'Гаманець' })).toBeVisible();
  await dialog.getByRole('radio', { name: 'Адміністрування' }).click();
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await dialog.getByRole('radio', { name: 'Читання і зміни' }).click();
  await expect(dialog).toContainText('Зміни побачать усі гаманці.');
  await dialog.getByRole('button', { name: 'Створити токен' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'Токен «Довідник цін» створено' }),
  ).toBeVisible();
  const secret = await dialog.getByLabel('Токен', { exact: true }).inputValue();
  const url = `${new URL(page.url()).origin}/api/admin/mcp`;
  await expect(dialog.getByRole('note')).toContainText('той діє в адмініструванні');
  await expect(dialog.getByLabel('Адреса MCP-сервера')).toHaveValue(url);
  await expect(dialog.locator('.code-snippet')).toHaveText(
    `claude mcp add --transport http walletstate-admin ${url} --header "Authorization: Bearer ${secret}"`,
  );
  await dialog.getByRole('button', { name: 'Готово' }).click();
  const row = page.locator('.token-row').filter({ hasText: 'Довідник цін' });
  await expect(row).toContainText(`Адміністрування · wsat_…${secret.slice(-4)}`);

  const initialized = await mcp(
    request,
    secret,
    'initialize',
    { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } },
    '/api/admin/mcp',
  );
  expect(initialized.status()).toBe(200);
  const handshake = (await initialized.json()) as { result: { serverInfo: { name: string } } };
  expect(handshake.result.serverInfo.name).toBe('walletstate-admin');

  const listed = await mcp(request, secret, 'tools/list', {}, '/api/admin/mcp');
  const tools = (
    (await listed.json()) as { result: { tools: { name: string }[] } }
  ).result.tools.map((t) => t.name);
  expect(tools).toContain('updateMarketPrice');
  expect(tools).not.toContain('createEntry');

  const found = JSON.parse(
    await adminTool(request, secret, 'listMarketPrices', { base: [base], quote: [quote] }),
  ) as { items: { id: string }[] };
  expect(found.items).toHaveLength(1);
  await adminTool(request, secret, 'updateMarketPrice', {
    priceId: found.items[0]!.id,
    body: { ...price, value: '92500' },
  });

  await page.goto(`/admin/prices?base=${base}&quote=${quote}`);
  await expect(page.locator('main .report-table tbody tr, main .list .row').first()).toContainText(
    `92 500,00 USD-${u}`,
  );

  await page.goto('/profile');
  await row.getByRole('button', { name: 'Відкликати' }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('втратять доступ до адміністрування');
  await confirm.getByRole('button', { name: 'Відкликати' }).click();
  await expect(page.locator('.token-row')).toHaveCount(0);

  const refused = await mcp(request, secret, 'tools/list', {}, '/api/admin/mcp');
  expect(refused.status()).toBe(401);
});
