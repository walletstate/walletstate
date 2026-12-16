import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { $, all, button, fill, must, submitDialog, text } from '../../../testing/entries-fixture';
import { asset, fakeState, johnAdmin, wallet } from '../../../testing/fake-api';
import { price } from '../../../testing/fake-prices';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const uah = asset('UAH', 'Гривня', 'Fiat', { symbol: '₴' });
const usd = asset('USD', 'Долар США', 'Fiat', { symbol: '$' });
const eur = asset('EUR', 'Євро', 'Fiat', { symbol: '€' });
const btc = asset('BTC', 'Bitcoin', 'Crypto', { scale: 8 });
const pln = asset('PLN', 'Злотий', 'Fiat', { symbol: 'zł', isActive: false });
const flat = asset('KV', 'Квартира', 'RealEstate', { scope: 'Wallet' });

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T12:00:00Z`;

/** An administrator, global assets and market prices on 1, 2, 5 and 6 December (newest first: 6, 5, 2, 1). */
function admin(prices = true, overrides: Parameters<typeof fakeState>[0] = {}) {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, eur, btc, pln, flat],
    prices: prices
      ? [
          price(usd, uah, '41.6402', day(1), 'Market'),
          price(eur, uah, '48.5120', day(2), 'Market'),
          price(btc, usd, '98412.5', day(5), 'Market'),
          price(usd, uah, '41.8215', day(6), 'Market'),
          price(usd, uah, '40', day(6), 'Manual'),
        ]
      : [],
    ...overrides,
  });
  state.session = { ...state.session!, user: johnAdmin, walletId: wallet('10', '').id };
  return state;
}

const url = () => TestBed.inject(Router).url;
const rows = () => all('.report-table tbody tr');
const values = () => text(rows().map((r) => r.querySelector<HTMLElement>('.amount')!));
const pairs = () =>
  rows().map((r) =>
    Array.from(r.querySelectorAll('a.asset-cell > span'))
      .map((a) => a.textContent)
      .join(' → '),
  );
const chips = () =>
  all('.active-filters .filter-chip').map((c) =>
    c.firstElementChild?.textContent?.replace(/\s+/g, ' ').trim(),
  );

/** Ticks the checkbox of the row with this label in the open filter sheet, in the section with this heading. */
async function tick(section: string, label: string): Promise<void> {
  const body = must(
    all('.cdk-dialog-container .filter-section').find(
      (s) => s.querySelector('.filter-section-head')?.firstElementChild?.textContent === section,
    ),
    `section ${section}`,
  );
  if (body.querySelector('.filter-section-head')?.getAttribute('aria-expanded') === 'false') {
    body.querySelector<HTMLElement>('.filter-section-head')!.click();
    await settle();
  }
  must(
    Array.from(body.querySelectorAll<HTMLElement>('.check-row')).find((r) =>
      r.textContent?.trim().startsWith(label),
    ),
    `row ${label}`,
  )
    .querySelector('input')!
    .click();
  await settle();
}

/** Opens the asset picker of the price dialog, narrows it by the ticker and picks the asset. */
async function pickAsset(ticker: string): Promise<void> {
  if (!document.querySelector('.zone-opt')) {
    $<HTMLButtonElement>('#price-asset').click();
    await settle();
  }
  await fill('.cdk-overlay-container input[type="search"]', ticker);
  await settle();
  must(all<HTMLElement>('.zone-opt')[0]).click();
  await settle();
}

async function openMenu(row: number, item: string): Promise<void> {
  must(rows()[row]).querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
  await settle();
  must(
    all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === item),
  ).click();
  await settle();
}

describe('the administration page «Ринкові ціни»', () => {
  afterEach(cleanUp);

  it('is opened from the side bar and lists the market prices of all assets, newest first', async () => {
    await startApp(admin(), '/admin/assets');
    $<HTMLAnchorElement>('.sidenav a[href="/admin/prices"]').click();
    await settle();
    expect(url()).toBe('/admin/prices');
    expect($('.topbar-title h1').textContent).toBe('Ринкові ціни');
    expect(text(all('.report-table th[scope="col"]'))).toEqual(['Дата', 'Пара', 'Ціна', 'Дії']);
    expect(pairs()).toEqual(['USD → UAH', 'BTC → USD', 'EUR → UAH', 'USD → UAH']);
    expect(values()).toEqual([
      '1 $ = 41,8215 ₴',
      '1 BTC = 98 412,50 $',
      '1 € = 48,512 ₴',
      '1 $ = 41,6402 ₴',
    ]);
    expect(rows()[0]!.querySelector('th')!.textContent).toContain('06.12.2026');
    expect(rows()[0]!.querySelector('.cell-sub')!.textContent).toBe('Долар США → Гривня');
  });

  it('links each side of a pair to its global asset page', async () => {
    await startApp(admin(), '/admin/prices');
    expect(
      all<HTMLAnchorElement>('.report-table tbody tr:first-child a').map((a) =>
        a.getAttribute('href'),
      ),
    ).toEqual([`/admin/assets/${usd.id}`, `/admin/assets/${uah.id}`]);
  });

  it('does not list a wallet’s manual price', async () => {
    await startApp(admin(), '/admin/prices');
    expect(rows()).toHaveLength(4);
  });

  it('reads the filters from the address: assets on each side and the dates', async () => {
    await startApp(
      admin(),
      `/admin/prices?base=${usd.id}&base=${eur.id}&quote=${uah.id}&from=2026-12-02&to=2026-12-06`,
    );
    expect(values()).toEqual(['1 $ = 41,8215 ₴', '1 € = 48,512 ₴']);
    expect(chips()).toEqual([
      'Дата: 02.12.2026 – 06.12.2026',
      'З активів: USD',
      'З активів: EUR',
      'В активи: UAH',
    ]);
    expect($('.filters-btn .filters-badge').textContent).toBe('4');
  });

  it('writes the filters picked in the panel into the address, and they survive a reload', async () => {
    const state = admin();
    await startApp(state, '/admin/prices');
    button('Фільтри').click();
    await settle();
    await tick('З активів', 'USD');
    await tick('З активів', 'EUR');
    await tick('В активи', 'UAH');
    expect(url()).toBe(`/admin/prices?base=${usd.id}&base=${eur.id}&quote=${uah.id}`);
    for (const [selector, value] of [
      ['input[type="date"]', '2026-12-01'],
      ['.period-dates .field:nth-child(2) input', '2026-12-02'],
    ] as const) {
      const input = $<HTMLInputElement>(`.cdk-dialog-container ${selector}`);
      input.value = value;
      input.dispatchEvent(new Event('change'));
      await settle();
    }
    expect(url()).toContain('from=2026-12-01');
    expect(url()).toContain('to=2026-12-02');
    expect(values()).toEqual(['1 € = 48,512 ₴', '1 $ = 41,6402 ₴']);
    const address = url();
    cleanUp();
    TestBed.resetTestingModule();

    await startApp(admin(), address);
    expect(values()).toEqual(['1 € = 48,512 ₴', '1 $ = 41,6402 ₴']);
    expect(chips()).toContain('Дата: 01.12.2026 – 02.12.2026');
  });

  it('shows the global assets by type in the pickers, archived ones last and marked, and no wallet’s own', async () => {
    await startApp(admin(), '/admin/prices');
    button('Фільтри').click();
    await settle();
    const section = all('.cdk-dialog-container .filter-section')[1]!;
    expect(
      text(Array.from(section.querySelectorAll<HTMLElement>('.check-group, .check-row'))),
    ).toEqual([
      'Фіатна валюта',
      'UAH · Гривня',
      'USD · Долар США',
      'EUR · Євро',
      'PLN · Злотийархів',
      'Криптовалюта',
      'BTC · Bitcoin',
    ]);
  });

  it('says nothing matches, and «Скинути фільтри» brings the full list back', async () => {
    await startApp(admin(), `/admin/prices?base=${btc.id}&quote=${uah.id}`);
    expect($('.empty h3').textContent).toBe('Немає цін за цими фільтрами');
    button('Скинути фільтри').click();
    await settle();
    expect(url()).toBe('/admin/prices');
    expect(rows()).toHaveLength(4);
  });

  it('removes one filter with its chip', async () => {
    await startApp(admin(), `/admin/prices?base=${usd.id}&quote=${uah.id}`);
    expect(rows()).toHaveLength(2);
    $<HTMLButtonElement>('.active-filters .filter-chip button').click();
    await settle();
    expect(url()).toBe(`/admin/prices?quote=${uah.id}`);
    expect(rows()).toHaveLength(3);
  });

  it('drops a filter that is no valid value from the address', async () => {
    await startApp(admin(), '/admin/prices?base=abc&from=2026-12-02');
    expect(url()).toBe('/admin/prices?from=2026-12-02');
    expect(rows()).toHaveLength(3);
  });

  it('shows «Ринкових цін ще немає» with «Додати ціну» while there are no market prices', async () => {
    await startApp(admin(false), '/admin/prices');
    expect($('.empty h3').textContent).toBe('Ринкових цін ще немає');
    expect(all('.empty button').map((b) => b.textContent?.trim())).toEqual(['Додати ціну']);
    expect(all('.active-filters')).toHaveLength(0);
  });

  it('shows the next page with «Показати ще»', async () => {
    const state = admin(true, { pageSize: 3 });
    await startApp(state, '/admin/prices');
    expect(rows()).toHaveLength(3);
    button('Показати ще').click();
    await settle();
    expect(rows()).toHaveLength(4);
    expect(all('button').some((b) => b.textContent?.trim() === 'Показати ще')).toBe(false);
  });

  it('shows each price as a row on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    await startApp(admin(), '/admin/prices');
    expect(all('.report-table')).toHaveLength(0);
    const first = all('.list .row')[0]!;
    expect(first.querySelector('.row-title')!.textContent).toBe('USD → UAH');
    expect(first.querySelector('.row-sub')!.textContent).toContain('06.12.2026');
    expect(text([first.querySelector<HTMLElement>('.amount')!])).toEqual(['41,8215 ₴']);
    expect(text(all('.toolbar-actions button'))).toEqual(['Додати']);
  });

  it('shows an error with a retry when the prices cannot be loaded', async () => {
    const state = admin();
    state.failing = ['GET /api/admin/prices'];
    await startApp(state, '/admin/prices');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити ціни');
    expect(all('.toolbar')).toHaveLength(0);
    state.failing = [];
    $<HTMLButtonElement>('.error-state button').click();
    await settle();
    expect(rows()).toHaveLength(4);
  });

  describe('changing prices', () => {
    it('corrects a price: the row shows the new value', async () => {
      const state = admin();
      await startApp(state, '/admin/prices');
      await openMenu(1, 'Змінити');
      expect($('.cdk-dialog-container h2').textContent).toBe('Змінити ціну');
      expect(document.querySelector('#price-asset')).toBeNull();
      await fill('#price-value', '99 000');
      await submitDialog();
      expect(state.prices.find((p) => p.base === btc.id)).toMatchObject({ value: '99000' });
      expect(values()[1]).toBe('1 BTC = 99 000,00 $');
    });

    it('adds a price after asking which asset it is for', async () => {
      const state = admin();
      await startApp(state, '/admin/prices');
      button('Додати ціну').click();
      await settle();
      const dialog = $('.cdk-dialog-container');
      expect(dialog.querySelector('h2')!.textContent).toBe('Нова ринкова ціна');
      const picker = $<HTMLButtonElement>('#price-asset');
      expect(picker.getAttribute('aria-haspopup')).toBe('dialog');
      picker.click();
      await settle();
      expect(text(all('.zone-opt'))).toEqual([
        'UAHUAH · Гривня',
        'USDUSD · Долар США',
        'EUREUR · Євро',
        'BTCBTC · Bitcoin',
      ]);
      await pickAsset('EUR');
      expect(picker.textContent).toContain('EUR · Євро');
      expect(text(all('#price-counter option'))).toEqual([
        'USD · Долар США',
        'UAH · Гривня',
        'BTC · Bitcoin',
      ]);
      expect(text(all('.cdk-dialog-container .segmented button'))).toEqual([
        '1 € = … $',
        '1 $ = … €',
      ]);
      await fill('#price-value', '1,0815');
      await submitDialog();
      expect(state.prices.find((p) => p.base === eur.id && p.quote === usd.id)).toMatchObject({
        value: '1.0815',
        source: 'Market',
      });
      expect(rows()).toHaveLength(5);
      expect(values()).toContain('1 € = 1,0815 $');
    });

    it('keeps the other side different when the asset picked is the one it started on', async () => {
      await startApp(admin(), '/admin/prices');
      button('Додати ціну').click();
      await settle();
      await pickAsset('USD');
      expect($<HTMLSelectElement>('#price-counter').value).not.toBe(usd.id);
      expect(text(all('#price-counter option'))).not.toContain('USD · Долар США');
    });

    it('deletes a price after the confirmation', async () => {
      const state = admin();
      await startApp(state, '/admin/prices');
      await openMenu(2, 'Видалити');
      expect($('.cdk-dialog-container').textContent?.replace(/\s/g, ' ')).toContain(
        '1 € = 48,512 ₴',
      );
      $('.cdk-dialog-container .btn-danger').click();
      await settle();
      expect(state.prices.some((p) => p.base === eur.id)).toBe(false);
      expect(rows()).toHaveLength(3);
    });

    it('keeps the filters after a change', async () => {
      const state = admin();
      await startApp(state, `/admin/prices?quote=${uah.id}`);
      expect(rows()).toHaveLength(3);
      await openMenu(0, 'Видалити');
      $('.cdk-dialog-container .btn-danger').click();
      await settle();
      expect(url()).toBe(`/admin/prices?quote=${uah.id}`);
      expect(rows()).toHaveLength(2);
    });
  });

  it('sends a member who opens it to the home page', async () => {
    const state = admin();
    state.session = { ...state.session!, user: { ...johnAdmin, role: 'User' } };
    await startApp(state, '/admin/prices');
    expect(url()).toBe('/home');
  });
});
