import { $, all, button, dialog, fill, submitDialog, text } from '../../../testing/entries-fixture';
import { asset, fakeState, wallet, walletAsset, walletAssets } from '../../../testing/fake-api';
import { price } from '../../../testing/fake-prices';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import type { EntryId, PriceView } from '../../api/generated';
import { localToInstant } from '../../core/entries/entry-time';

const uah = asset('UAH', 'Гривня', 'Fiat', { symbol: '₴' });
const usd = asset('USD', 'Долар США', 'Fiat', { symbol: '$' });
const fund = asset('DUBHAI', 'Фонд «Дубовий гай»', 'Fund', { scale: 0 });
const btc = asset('BTC', 'Біткоїн', 'Crypto');
const flat = asset('KV-PODIL', 'Квартира на Подолі', 'RealEstate', { scope: 'Wallet', scale: 0 });

const kyiv = (local: string) => localToInstant(local, 'Europe/Kyiv');

const day = (iso: string, add: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
};

/** Market prices of the fund at midnight of every day from `from` to `to`, ending at `last`. */
function daily(from: string, to: string, last = '104.5'): PriceView[] {
  const prices: PriceView[] = [];
  for (let d = from; d <= to; d = day(d, 1))
    prices.push(price(fund, uah, d === to ? last : '102', kyiv(`${d}T00:00`), 'Market'));
  return prices;
}

const exchange = (value: string, local: string) =>
  price(fund, uah, value, kyiv(local), 'Derived', '7001' as EntryId);

function member(prices: PriceView[]) {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, fund, btc, flat],
    walletAssets: walletAssets(
      walletAsset(uah),
      walletAsset(usd),
      walletAsset(fund),
      walletAsset(btc),
      walletAsset(flat),
    ),
    displayAsset: uah.id,
    prices,
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

const yearOfFund = () => [
  price(fund, uah, '100', kyiv('2025-12-20T00:00'), 'Market'),
  ...daily('2026-06-01', '2026-12-31'),
];

const chart = () => $('.price-chart');
const plot = () => $('.price-chart .chart-plot');
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const headName = () => clean($('.price-chart-name').textContent);
const headValue = () => clean($('.price-chart .chart-value > .amount').textContent);
const headChange = () => clean($('.price-chart .chart-value p').textContent);
const readout = () => clean($('.price-chart-bar .chart-readout').textContent);
const message = () => clean(document.querySelector('.price-chart .chart-message')?.textContent);
const period = (label: string) =>
  all('.price-chart .segmented button').find((b) => b.textContent?.trim() === label)!;
const switchOf = (label: string) =>
  all('.pill-switch').find((b) => b.textContent?.trim() === label)!;
const pill = (label: string) =>
  all('.pill-filter:not(.pill-switch)').find((b) => b.textContent?.trim() === label)!;
const priceTexts = () => text(all('.report-table tbody tr .amount'));

async function choose(element: HTMLElement): Promise<void> {
  element.click();
  await settle();
}

async function key(name: string): Promise<void> {
  plot().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  await settle();
}

describe('the price chart on the asset page', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('Year of a fund: twelve months, dashed until June, with the latest price and its change', async () => {
    const state = member(yearOfFund());
    await startApp(state, `/assets/${fund.id}`);
    expect(state.priceSeriesQueries?.at(-1)).toContain('from=2026-01-01');
    expect(period('12 місяців').getAttribute('aria-pressed')).toBe('true');
    expect(headName()).toBe('1 DUBHAI у ₴ · 31.12.2026');
    expect(headValue()).toBe('104,50 ₴');
    expect(headChange()).toBe('+4,50 ₴ · +4,5 % з 20.12.2025');
    expect(chart().querySelector('.chart-gap')?.getAttribute('d')).toMatch(/^M58\.0 [\d.]+H/);
    expect(chart().querySelectorAll('.chart-gap')).toHaveLength(1);
    expect(plot().getAttribute('aria-label')).toMatch(/^1 DUBHAI у ₴, /);
    expect(clean($('.price-chart-bar .chart-readout').textContent)).toBe('нової ціни немає');
    expect(plot().querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 640 320');
  });

  it('asks for the periods by the wallet days and keeps every price in the table', async () => {
    const state = member(yearOfFund());
    state.pageSize = 500;
    await startApp(state, `/assets/${fund.id}`);
    const rows = priceTexts().length;
    for (const [label, from] of [
      ['30 днів', 'from=2026-12-02'],
      ['6 місяців', 'from=2026-07-01'],
    ] as const) {
      await choose(period(label));
      expect(state.priceSeriesQueries?.at(-1)).toContain(from);
    }
    await choose(period('Увесь час'));
    expect(state.priceSeriesQueries?.at(-1)).not.toContain('from=');
    expect(priceTexts()).toHaveLength(rows);
  });

  it('Own purchase on the line: marked with its shape, and its time, price and source are read out', async () => {
    const state = member([...yearOfFund(), exchange('105', '2026-12-15T14:20')]);
    await startApp(state, `/assets/${fund.id}`);
    expect(chart().querySelectorAll('circle.chart-mark.is-exchange')).toHaveLength(1);
    expect(readout()).toBe('з обмінунової ціни немає');
    await choose(period('30 днів'));
    plot().focus();
    await key('Home');
    for (let i = 0; i < 40 && !readout().startsWith('15.12.2026'); i++) await key('ArrowRight');
    expect(readout()).toBe('15.12.2026 14:20з обміну105,00 ₴');
    expect($('.price-chart-bar .chart-readout').getAttribute('aria-live')).toBe('polite');
    expect(chart().querySelector('circle.chart-mark.is-marked')?.getAttribute('r')).toBe('6');
  });

  it('has a legend of the marks that are present, and dots the lone market price', async () => {
    const state = member([
      price(fund, uah, '100', kyiv('2026-02-10T00:00'), 'Market'),
      price(fund, uah, '101', kyiv('2026-05-10T00:00')),
      price(fund, uah, '102', kyiv('2026-08-10T00:00'), 'Market'),
    ]);
    await startApp(state, `/assets/${fund.id}`);
    expect(readout()).toBe('ручнанової ціни немає');
    expect(chart().querySelectorAll('path.chart-mark.is-manual')).toHaveLength(1);
    expect(chart().querySelectorAll('.chart-point')).toHaveLength(1);
    expect(chart().querySelectorAll('.chart-dot')).toHaveLength(1);
  });

  it('lists the same figures as a table, newest first', async () => {
    const state = member([
      price(fund, uah, '100', kyiv('2026-12-01T00:00'), 'Market'),
      exchange('101.123456789', '2026-12-10T12:30'),
    ]);
    await startApp(state, `/assets/${fund.id}`);
    await choose($('.price-chart-bar button[aria-label="Показати таблицею"]'));
    expect(text(all('.price-chart .chart-table thead th'))).toEqual(['Дата', 'Джерело', 'Ціна']);
    expect(all('.price-chart .chart-table tbody tr').map((r) => clean(r.textContent))).toEqual([
      '10.12.2026 12:30 з обміну101,12345679 ₴',
      '01.12.2026 00:00 ринкова100,00 ₴',
    ]);
    expect(chart().querySelector('.chart-plot')).toBeNull();
    expect(chart().querySelector('button[aria-label="Показати графіком"]')).not.toBeNull();
  });

  it('No price for weeks: says there are not enough prices and names the last one', async () => {
    await startApp(
      member([
        price(fund, uah, '1000', kyiv('2026-11-01T00:00'), 'Market'),
        price(fund, uah, '1046.5', kyiv('2026-12-01T00:00'), 'Market'),
      ]),
      `/assets/${fund.id}`,
    );
    await choose(period('30 днів'));
    expect(headName()).toBe('1 DUBHAI у ₴ · 01.12.2026');
    expect(headValue()).toBe('1 046,50 ₴');
    expect(document.querySelector('.price-chart .chart-value p')).toBeNull();
    expect(message()).toContain('За цей період замало цін для графіка');
    expect(message()).toContain('Остання відома ціна від 01.12.2026. Виберіть довший період.');
    expect(chart().querySelector('.chart-plot')).toBeNull();
  });

  it('keeps no choice of the period when the pair has no more prices', async () => {
    await startApp(
      member([price(fund, uah, '100', kyiv('2026-12-01T00:00'), 'Market')]),
      `/assets/${fund.id}`,
    );
    expect(chart().querySelector('.segmented')).toBeNull();
    expect(message()).not.toContain('Виберіть довший');
  });

  it('Two currencies: the chart names the pair and follows the choice of the asset', async () => {
    const state = member([
      price(btc, usd, '80000', kyiv('2026-12-01T00:00'), 'Market'),
      price(btc, usd, '82000', kyiv('2026-12-30T00:00'), 'Market'),
      price(btc, uah, '3300000', kyiv('2026-12-02T00:00'), 'Derived', '7001' as EntryId),
      price(btc, uah, '3400000', kyiv('2026-12-20T00:00'), 'Derived', '7001' as EntryId),
    ]);
    await startApp(state, `/assets/${btc.id}`);
    expect(priceTexts()).toHaveLength(4);
    expect(headName()).toBe('1 BTC у ₴ · 20.12.2026');
    expect(state.priceSeriesQueries?.at(-1)).not.toContain('counter=');
    await choose(pill('USD'));
    expect(headName()).toBe('1 BTC у $ · 30.12.2026');
    expect(priceTexts()).toEqual(['1 BTC = 82 000,00 $', '1 BTC = 80 000,00 $']);
  });

  it('Counter-asset beyond the first page: the filter offers it before older prices are loaded', async () => {
    const state = member([
      price(btc, usd, '80000', kyiv('2026-12-29T00:00'), 'Market'),
      price(btc, usd, '82000', kyiv('2026-12-30T00:00'), 'Market'),
      price(btc, uah, '3300000', kyiv('2025-06-01T00:00'), 'Market'),
    ]);
    state.pageSize = 2;
    await startApp(state, `/assets/${btc.id}`);
    expect(text(all('.pill-filter:not(.pill-switch)'))).toEqual(['Усі', 'USD', 'UAH']);
  });

  it('Hryvnia page: the whole line is turned over, as the table does', async () => {
    const state = member([
      price(uah, usd, '0.025', kyiv('2026-12-01T00:00'), 'Market'),
      price(uah, usd, '0.024', kyiv('2026-12-30T00:00'), 'Market'),
    ]);
    await startApp(state, `/assets/${uah.id}`);
    await choose(pill('USD'));
    expect(headName()).toBe('1 $ у ₴ · 30.12.2026');
    expect(headValue()).toBe('41,66666667 ₴');
    expect(headChange()).toBe('+1,66666667 ₴ · +4,2 % з 01.12.2026');
    expect(priceTexts()[0]).toBe('1 $ = 41,66666667 ₴');
  });

  it('Price added: the table and the chart both show it without reloading the page', async () => {
    const state = member([
      price(flat, uah, '100', kyiv('2026-12-01T00:00')),
      price(flat, uah, '110', kyiv('2026-12-02T00:00')),
    ]);
    await startApp(state, `/assets/${flat.id}`);
    expect(headValue()).toBe('110,00 ₴');
    button('Додати ціну').click();
    await settle();
    await fill('#price-at', '2026-12-31T09:00');
    await fill('#price-value', '130');
    await submitDialog();
    expect(headValue()).toBe('130,00 ₴');
    expect(priceTexts()[0]).toBe('1 KV-PODIL = 130,00 ₴');
  });

  it('Chart fails: the table is shown, with the failure and a retry in place of the chart', async () => {
    const state = member(yearOfFund());
    state.priceSeriesFails = true;
    await startApp(state, `/assets/${fund.id}`);
    expect(priceTexts().length).toBeGreaterThan(0);
    expect(chart().querySelector('[role="alert"] h3')?.textContent).toBe(
      'Не вдалося завантажити графік',
    );
    state.priceSeriesFails = false;
    await choose(chart().querySelector<HTMLElement>('.chart-message button')!);
    expect(headValue()).toBe('104,50 ₴');
  });

  it('has no chart for an asset without prices', async () => {
    await startApp(member([]), `/assets/${fund.id}`);
    expect(document.querySelector('ws-price-chart')).toBeNull();
    expect(clean(document.body.textContent)).toContain('Для цього активу цін ще немає.');
  });

  it('has no chart and no switches on the administration page', async () => {
    const state = member([...yearOfFund()]);
    state.session = { ...state.session!, user: { ...state.session!.user, role: 'Admin' } };
    await startApp(state, `/admin/assets/${fund.id}`);
    expect(document.querySelector('ws-price-card')).not.toBeNull();
    expect(document.querySelector('ws-price-chart')).toBeNull();
    expect(all('.pill-switch')).toHaveLength(0);
    expect(state.priceSeriesQueries).toBeUndefined();
  });

  it('Market prices alone: the line, the latest price, the change and the table are of market prices', async () => {
    const state = member([...yearOfFund(), exchange('110', '2026-12-31T12:00')]);
    vi.setSystemTime(new Date('2026-12-31T20:00:00Z'));
    await startApp(state, `/assets/${fund.id}`);
    expect(headValue()).toBe('110,00 ₴');
    expect(text(all('.pill-switch'))).toEqual(['ринкова', 'з обміну']);
    await choose(switchOf('з обміну'));
    expect(headValue()).toBe('104,50 ₴');
    expect(headChange()).toBe('+4,50 ₴ · +4,5 % з 20.12.2025');
    expect(state.priceSeriesQueries?.at(-1)).toContain('source=Market');
    expect(all('.report-table tbody .pill').map((p) => p.textContent?.trim())).not.toContain(
      'з обміну ›',
    );
    expect(switchOf('з обміну').getAttribute('aria-pressed')).toBe('false');
  });

  it('Last source stays on: it cannot be turned off and says so', async () => {
    const state = member([...yearOfFund(), exchange('110', '2026-12-15T12:00')]);
    await startApp(state, `/assets/${fund.id}`);
    await choose(switchOf('з обміну'));
    const market = switchOf('ринкова');
    expect(market.getAttribute('aria-disabled')).toBe('true');
    expect(market.hasAttribute('disabled')).toBe(false);
    const calls = state.priceSeriesQueries!.length;
    await choose(market);
    expect(switchOf('ринкова').getAttribute('aria-pressed')).toBe('true');
    expect(state.priceSeriesQueries).toHaveLength(calls);
  });

  it('One source: there is no choice of sources', async () => {
    await startApp(member(yearOfFund()), `/assets/${fund.id}`);
    expect(all('.pill-switch')).toHaveLength(0);
  });

  it('Nothing from the chosen sources: the chart and the table say so and both filters stay', async () => {
    const state = member([
      price(btc, usd, '80000', kyiv('2026-12-01T00:00'), 'Market'),
      price(btc, usd, '82000', kyiv('2026-12-30T00:00'), 'Market'),
      price(btc, uah, '3300000', kyiv('2026-12-02T00:00'), 'Derived', '7001' as EntryId),
    ]);
    await startApp(state, `/assets/${btc.id}`);
    await choose(pill('USD'));
    await choose(switchOf('ринкова'));
    expect(headName()).toBe('1 BTC у $');
    expect(message()).toContain('Немає цін із вибраних джерел');
    expect(message()).toContain('Увімкніть інше джерело або виберіть інший актив.');
    expect(clean($('.report-empty').textContent)).toBe('Немає цін із вибраних джерел.');
    expect(all('.pill-switch')).toHaveLength(2);
    expect(pill('USD').getAttribute('aria-pressed')).toBe('true');
    expect(chart().querySelector('.segmented')).not.toBeNull();
  });

  it('Manual price while manual ones are off: turns them on, and a new source is on', async () => {
    const state = member([
      price(flat, uah, '100', kyiv('2026-12-01T00:00'), 'Market'),
      price(flat, uah, '105', kyiv('2026-12-02T00:00'), 'Derived', '7001' as EntryId),
    ]);
    await startApp(state, `/assets/${flat.id}`);
    state.prices.push(price(flat, uah, '101', kyiv('2026-12-03T00:00')));
    await choose(switchOf('з обміну'));
    expect(switchOf('ручна').getAttribute('aria-pressed')).toBe('true');
    await choose(switchOf('ручна'));
    button('Додати ціну').click();
    await settle();
    await fill('#price-at', '2026-12-04T09:00');
    await fill('#price-value', '130');
    await submitDialog();
    expect(switchOf('ручна').getAttribute('aria-pressed')).toBe('true');
    expect(priceTexts()[0]).toBe('1 KV-PODIL = 130,00 ₴');
    expect(headValue()).toBe('130,00 ₴');
  });

  it('First manual price: it is shown though another source is off', async () => {
    const state = member([
      price(flat, uah, '100', kyiv('2026-12-01T00:00'), 'Market'),
      price(flat, uah, '105', kyiv('2026-12-02T00:00'), 'Derived', '7001' as EntryId),
    ]);
    await startApp(state, `/assets/${flat.id}`);
    await choose(switchOf('з обміну'));
    button('Додати ціну').click();
    await settle();
    await fill('#price-at', '2026-12-04T09:00');
    await fill('#price-value', '130');
    await submitDialog();
    await settle();
    expect(priceTexts()).toEqual(['1 KV-PODIL = 130,00 ₴', '1 KV-PODIL = 100,00 ₴']);
    expect(headValue()).toBe('130,00 ₴');
    expect(switchOf('з обміну').getAttribute('aria-pressed')).toBe('false');
  });

  it('forgets a pinned point when the period changes', async () => {
    await startApp(member(yearOfFund()), `/assets/${fund.id}`);
    await choose(period('30 днів'));
    plot().dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await settle();
    expect(readout()).toContain('02.12.2026');
    await choose(period('Увесь час'));
    plot().dispatchEvent(new PointerEvent('pointerleave'));
    await settle();
    expect(readout()).not.toMatch(/\d{2}\.\d{2}\.\d{4}/);
  });

  it('drops an answer that a later period has overtaken', async () => {
    const state = member(yearOfFund());
    await startApp(state, `/assets/${fund.id}`);
    state.priceSeriesDelay = (query) => (query.includes('from=') ? 60 : 0);
    period('30 днів').click();
    await choose(period('Увесь час'));
    expect(headChange()).toContain('з 20.12.2025');
    await new Promise((done) => setTimeout(done, 120));
    await settle();
    expect(headChange()).toContain('з 20.12.2025');
  });

  it('names no pair when the series of another choice fails', async () => {
    const state = member([
      price(btc, usd, '80000', kyiv('2026-12-01T00:00'), 'Market'),
      price(btc, usd, '82000', kyiv('2026-12-30T00:00'), 'Market'),
      price(btc, uah, '3300000', kyiv('2026-12-02T00:00'), 'Market'),
    ]);
    await startApp(state, `/assets/${btc.id}`);
    await choose(pill('USD'));
    state.priceSeriesFails = true;
    await choose(pill('Усі'));
    expect(headName()).toBe('');
  });

  it('says that one price is not enough, without a choice of period', async () => {
    await startApp(
      member([price(flat, uah, '100', kyiv('2026-12-01T00:00'))]),
      `/assets/${flat.id}`,
    );
    expect(message()).toContain('Для графіка потрібні щонайменше дві ціни');
    expect(chart().querySelector('.segmented')).toBeNull();
  });

  it('The only source left on loses its last price: every price is shown again', async () => {
    const state = member([
      price(flat, uah, '100', kyiv('2026-12-01T00:00'), 'Market'),
      price(flat, uah, '105', kyiv('2026-12-02T00:00')),
    ]);
    await startApp(state, `/assets/${flat.id}`);
    await choose(switchOf('ринкова'));
    await choose($<HTMLButtonElement>('.report-table button[aria-haspopup="menu"]'));
    await choose(all('.menu .menu-item').find((b) => b.textContent?.trim() === 'Видалити')!);
    await choose(dialog().querySelector<HTMLElement>('.btn-danger')!);
    expect(all('.pill-switch')).toHaveLength(0);
    expect(priceTexts()).toEqual(['1 KV-PODIL = 100,00 ₴']);
    expect(state.priceSeriesQueries?.at(-1)).not.toContain('source=');
  });
});
