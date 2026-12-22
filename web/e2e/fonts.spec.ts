import { type Page, expect, test } from '@playwright/test';

import { createSpending, registerWithWallet, seedBooks } from './helpers';

/** The fonts the browser really draws the text of the elements with; `own` is false for a font of the system. */
async function drawnFonts(page: Page, selector: string): Promise<{ name: string; own: boolean }[]> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
  const fonts = new Map<string, boolean>();
  for (const nodeId of nodeIds) {
    const used = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const font of used.fonts) fonts.set(font.familyName, font.isCustomFont);
  }
  await cdp.detach();
  return [...fonts].map(([name, own]) => ({ name, own }));
}

test('a clean load and the main screens make no request to another host', async ({
  page,
  baseURL,
}) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/^(https?|wss?):$/.test(url.protocol) && url.origin !== new URL(baseURL!).origin)
      outside.push(request.url());
  });
  await registerWithWallet(page);
  await seedBooks(page);
  for (const path of ['/entries', '/accounts', '/categories', '/analytics', '/settings']) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  expect(outside).toEqual([]);
});

test("Ukrainian text, figures and signs are drawn in the app's own fonts", async ({ page }) => {
  await registerWithWallet(page);
  const books = await seedBooks(page);
  await createSpending(page, {
    account: books.monoBlack,
    category: books.groceries,
    asset: books.uah,
    amount: '1234.5',
    description: "Її ґанок, Єлизавето: об'єднання й здоровʼя, 50 ₴ ≈ 1 €",
  });
  await page.goto('/entries');
  const row = page.locator('main .row').filter({ hasText: 'Її ґанок' });
  await expect(row).toBeVisible();

  // A file names its weight in its own way («IBM Plex Sans SmBld»); only the family matters here.
  const inRow = async () => {
    const fonts = await drawnFonts(page, 'main .row, main .row *');
    const family = (f: { name: string; own: boolean }) =>
      f.own ? f.name.replace(/^(IBM Plex (?:Sans|Mono)) .*/, '$1') : `${f.name} (system)`;
    return [...new Set(fonts.map(family))].sort();
  };
  await expect.poll(inRow).toEqual(['IBM Plex Mono', 'IBM Plex Sans']);
});

test('the font files are cached for good, and a missing one is not the page', async ({
  page,
  request,
}) => {
  await page.goto('/sign-in');
  await page.evaluate(() => document.fonts.load('400 16px "IBM Plex Sans"', 'Увійти'));
  const files = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => name.endsWith('.woff2')),
  );
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const response = await request.get(file);
    expect(response.headers()['content-type']).toBe('font/woff2');
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  }
  expect((await request.get('/media/no-such-font.woff2')).status()).toBe(404);
});
