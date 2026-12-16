import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { $, all, button, fill, submitDialog, text } from '../../../testing/entries-fixture';
import { asset, fakeState, johnAdmin, wallet } from '../../../testing/fake-api';
import { price } from '../../../testing/fake-prices';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import { browserZone, localToInstant } from '../../core/entries/entry-time';

const usd = asset('USD', 'Долар США', 'Fiat', { symbol: '$' });
const btc = asset('BTC', 'Bitcoin', 'Crypto', { scale: 8, identifiers: { coingecko: 'bitcoin' } });
const flat = asset('KV', 'Квартира', 'RealEstate', { scope: 'Wallet' });

function admin() {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [usd, btc, flat],
    prices: [
      price(btc, usd, '92140', localToInstant('2026-11-27T09:00', browserZone()), 'Market'),
      price(btc, usd, '91000', localToInstant('2026-11-24T09:00', browserZone()), 'Market'),
      price(btc, usd, '90000', localToInstant('2026-11-23T09:00', browserZone()), 'Manual'),
    ],
  });
  state.session = { ...state.session!, user: johnAdmin, walletId: wallet('10', '').id };
  return state;
}

const rows = () => all('.report-table tbody tr');

describe('market prices on the administration page of a global asset', () => {
  afterEach(cleanUp);

  it('opens from a row of the list and shows the fields and the market prices only', async () => {
    await startApp(admin(), '/admin/assets');
    $<HTMLAnchorElement>('a.row-title[href$="/' + btc.id + '"]').click();
    await settle();
    expect(TestBed.inject(Router).url).toBe(`/admin/assets/${btc.id}`);
    expect($('.card-head-main b').textContent).toBe('Bitcoin');
    expect(text(all('.tag'))).toEqual(['coingecko=bitcoin']);
    expect(text(rows().map((r) => r.querySelector<HTMLElement>('.amount')!))).toEqual([
      '1 BTC = 92 140,00 $',
      '1 BTC = 91 000,00 $',
    ]);
    expect(text(all('.report-table th[scope="col"]'))).toEqual(['Дата', 'Актив', 'Ціна', 'Дії']);
  });

  it('adds a market price against another global asset', async () => {
    const state = admin();
    await startApp(state, `/admin/assets/${btc.id}`);
    button('Додати ціну').click();
    await settle();
    // The asset is the page's own: there is no «Актив» step.
    expect(document.querySelector('#price-asset')).toBeNull();
    expect(text(all('.cdk-dialog-container option'))).toEqual(['USD · Долар США']);
    await fill('#price-at', '2026-11-28T09:00');
    await fill('#price-value', '93 000');
    await submitDialog();
    expect(
      state.prices.find((p) => p.at === localToInstant('2026-11-28T09:00', browserZone())),
    ).toMatchObject({ base: btc.id, quote: usd.id, value: '93000', source: 'Market' });
    expect(text(rows().map((r) => r.querySelector<HTMLElement>('.amount')!))[0]).toBe(
      '1 BTC = 93 000,00 $',
    );
  });

  it('deletes a market price', async () => {
    const state = admin();
    await startApp(state, `/admin/assets/${btc.id}`);
    $<HTMLButtonElement>('.report-table button[aria-haspopup="menu"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Видалити')!
      .click();
    await settle();
    $('.cdk-dialog-container .btn-danger').click();
    await settle();
    expect(state.prices.filter((p) => p.source === 'Market')).toHaveLength(1);
    expect(rows()).toHaveLength(1);
  });
});
