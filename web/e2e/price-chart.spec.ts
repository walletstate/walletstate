import { type Page, expect, test } from '@playwright/test';

import {
  createAsset,
  fitsWindow,
  registerWithWallet,
  seedBooks,
  setReportingCurrency,
} from './helpers';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

async function createPrice(
  page: Page,
  price: { base: string; quote: string; value: string; at: string },
): Promise<void> {
  const response = await page.request.post('/api/prices', { data: price });
  expect(response.status()).toBe(201);
}

test('prices added on the asset page appear on the chart, by period, asset and source', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'wide', 'the phone has its own scenario');
  await registerWithWallet(page);
  const { uah, usd, monoBlack } = await seedBooks(page);
  const zl = await createAsset(page, { type: 'Fiat', ticker: 'ZL', name: 'Злотий' });
  await setReportingCurrency(page, uah);
  await createPrice(page, { base: usd, quote: uah, value: '39', at: daysAgo(200) });
  await createPrice(page, { base: usd, quote: uah, value: '40', at: daysAgo(100) });
  await createPrice(page, { base: usd, quote: zl, value: '3.8', at: daysAgo(60) });
  await createPrice(page, { base: usd, quote: zl, value: '3.9', at: daysAgo(40) });
  const exchange = await page.request.post('/api/entries/simple', {
    data: {
      datetime: daysAgo(3),
      description: null,
      tags: [],
      form: {
        kind: 'Exchange',
        from: { account: monoBlack, asset: uah, amount: '4150' },
        to: { account: monoBlack, asset: usd, amount: '100' },
        fee: null,
        subject: null,
      },
    },
  });
  expect(exchange.status()).toBe(201);

  await page.goto(`/assets/${usd}`);
  const chart = page.locator('main .price-chart');
  const name = chart.locator('.price-chart-name');
  const value = chart.locator('.chart-value > .amount');
  const plot = chart.locator('.chart-plot');
  await expect(name).toContainText('1 $ у ₴');
  await expect(value).toHaveText('41,50 ₴');
  await expect(chart.locator('circle.chart-mark.is-exchange')).toHaveCount(1);
  await expect(chart.locator('path.chart-mark.is-manual')).toHaveCount(2);
  await expect(chart.getByRole('button', { name: '12 місяців' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await chart.getByRole('button', { name: '30 днів' }).click();
  await expect(chart.locator('path.chart-mark.is-manual')).toHaveCount(0);
  await expect(chart.locator('.chart-value p')).toContainText('з ');
  await chart.getByRole('button', { name: '12 місяців' }).click();
  await expect(chart.locator('path.chart-mark.is-manual')).toHaveCount(2);

  await plot.focus();
  await page.keyboard.press('End');
  await expect(chart.locator('.chart-readout')).toContainText('з обміну');
  await expect(chart.locator('.chart-readout')).toContainText('41,50 ₴');

  await page.getByRole('button', { name: 'ZL', exact: true }).click();
  await expect(name).toContainText('1 $ у ZL');
  await expect(value).toContainText('3,90');
  await page.getByRole('button', { name: 'Усі', exact: true }).click();
  await expect(name).toContainText('1 $ у ₴');

  const fromExchange = page.getByRole('button', { name: 'з обміну', exact: true });
  await fromExchange.click();
  await expect(fromExchange).toHaveAttribute('aria-pressed', 'false');
  await expect(value).toHaveText('40,00 ₴');
  await expect(page.locator('main .report-table')).not.toContainText('з обміну');
  await expect(page.getByRole('button', { name: 'ручна', exact: true })).toHaveAttribute(
    'aria-disabled',
    'true',
  );

  await page.getByRole('button', { name: 'Додати ціну' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('1 $ =').fill('42');
  await dialog.getByRole('button', { name: 'Додати' }).click();
  await expect(dialog).toBeHidden();
  await expect(value).toHaveText('42,00 ₴');
  await expect(page.locator('main .report-table tbody tr').first()).toContainText('42,00 ₴');
});

test('on a phone the chart fits the width and a tap shows the price', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone layout');
  await registerWithWallet(page);
  const uah = await createAsset(page, { type: 'Fiat', ticker: 'UAH', name: 'Гривня', symbol: '₴' });
  const flat = await createAsset(page, { type: 'RealEstate', ticker: 'KV', name: 'Квартира' });
  await createPrice(page, { base: flat, quote: uah, value: '5000000', at: daysAgo(120) });
  await createPrice(page, { base: flat, quote: uah, value: '5100000', at: daysAgo(40) });

  await page.goto(`/assets/${flat}`);
  const chart = page.locator('main .price-chart');
  const plot = chart.locator('.chart-plot');
  await expect(chart.locator('.chart-value > .amount')).toHaveText('5 100 000,00 ₴');
  await expect(plot.locator('svg')).toHaveAttribute('viewBox', /^0 0 \d+ 240$/);
  expect(await fitsWindow(page)).toBe(true);

  const box = await plot.boundingBox();
  await plot.tap({ position: { x: box!.width - 4, y: box!.height / 2 } });
  await expect(chart.locator('.chart-readout .chart-when')).toHaveText(
    /^\d\d\.\d\d\.\d{4} \d\d:\d\d$/,
  );
  await expect(chart.locator('.chart-readout .amount')).toHaveText('5 100 000,00 ₴');
});
