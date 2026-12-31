import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { EntryId } from '../../api/generated';
import { localToInstant } from '../../core/entries/entry-time';
import {
  $,
  all,
  button,
  choose,
  dialog,
  fill,
  submitDialog,
  text,
  toasts,
} from '../../../testing/entries-fixture';
import { asset, fakeState, wallet, walletAsset, walletAssets } from '../../../testing/fake-api';
import { price } from '../../../testing/fake-prices';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const uah = asset('UAH', 'Гривня', 'Fiat', { symbol: '₴' });
const usd = asset('USD', 'Долар США', 'Fiat', { symbol: '$' });
const eur = asset('EUR', 'Євро', 'Fiat', { symbol: '€' });
const btc = asset('BTC', 'Біткоїн', 'Crypto');
const flat = asset('KV-PODIL', 'Квартира на Подолі', 'RealEstate', { scope: 'Wallet', scale: 0 });

const kyiv = (local: string) => localToInstant(local, 'Europe/Kyiv');

function member() {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, eur, btc, flat],
    walletAssets: walletAssets(walletAsset(uah), walletAsset(usd), walletAsset(flat)),
    displayAsset: uah.id,
    prices: [
      price(usd, uah, '41.52', kyiv('2026-11-27T09:00'), 'Market'),
      price(usd, uah, '41.60', kyiv('2026-11-26T14:32'), 'Derived', '7001' as EntryId),
      price(eur, usd, '1.0412', kyiv('2026-11-25T09:00'), 'Market'),
      price(btc, usd, '91000', kyiv('2026-11-24T09:00'), 'Market'),
      price(uah, usd, '0.025', kyiv('2026-11-20T12:00'), 'Manual'),
    ],
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

const rows = () => all('.report-table tbody tr');
const priceTexts = () => text(rows().map((r) => r.querySelector<HTMLElement>('.amount')!));

describe('prices on the asset page', () => {
  afterEach(cleanUp);

  it('lists the prices of all three sources newest first, each in the direction with a value of at least one', async () => {
    await startApp(member(), `/assets/${usd.id}`);
    expect(priceTexts()).toEqual([
      '1 $ = 41,52 ₴',
      '1 $ = 41,60 ₴',
      '1 € = 1,0412 $',
      '1 BTC = 91 000,00 $',
      '1 $ = 40,00 ₴',
    ]);
    const badges = rows().map((r) =>
      r.querySelectorAll('td')[2]!.querySelector<HTMLElement>('.pill')!,
    );
    expect(text(badges)).toEqual(['ринкова', 'з обміну ›', 'ринкова', 'ринкова', 'ручна']);
    expect(badges.map((b) => b.classList.contains('pill-pos'))).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(badges[1]!.classList.contains('pill-accent')).toBe(true);
    expect(badges[1]!.getAttribute('href')).toBe('/entries/7001');
    expect(text(rows().map((r) => r.querySelector<HTMLElement>('td.mono')!))).toEqual([
      'UAH',
      'UAH',
      'EUR',
      'BTC',
      'UAH',
    ]);
  });

  it('lets only manual rows be changed', async () => {
    await startApp(member(), `/assets/${usd.id}`);
    expect(all('.report-table tbody button[aria-haspopup="menu"]')).toHaveLength(1);
    const badge = $('.report-table tbody tr:nth-child(2) a.pill-link');
    badge.click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/entries/7001');
  });

  it('narrows the list to one other asset', async () => {
    await startApp(member(), `/assets/${usd.id}`);
    expect(text(all('.pill-filter:not(.pill-switch)'))).toEqual(['Усі', 'UAH', 'EUR', 'BTC']);
    all('.pill-filter:not(.pill-switch)')[2]!.click();
    await settle();
    expect(priceTexts()).toEqual(['1 € = 1,0412 $']);
    expect(all('.pill-filter:not(.pill-switch)')[2]!.getAttribute('aria-pressed')).toBe('true');
    expect(text(all('.pill-filter:not(.pill-switch)'))).toEqual(['Усі', 'UAH', 'EUR', 'BTC']);
  });

  it('loads more on demand', async () => {
    const state = member();
    state.pageSize = 3;
    await startApp(state, `/assets/${usd.id}`);
    expect(rows()).toHaveLength(3);
    button('Показати ще').click();
    await settle();
    expect(rows()).toHaveLength(5);
    expect(all('button').some((b) => b.textContent?.trim() === 'Показати ще')).toBe(false);
  });

  it('shows the price of a custom asset with no price a hint and a way to add one', async () => {
    await startApp(member(), `/assets/${flat.id}`);
    expect($('.empty h3').textContent).toBe('Ціни ще немає');
    expect($('.empty p').textContent).toContain('не враховано');
    $('.empty button').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Нова ціна');
  });

  it('adds a manual price: the direction decides which asset is the base', async () => {
    const state = member();
    await startApp(state, `/assets/${usd.id}`);
    button('Додати ціну').click();
    await settle();
    expect(text(all('.cdk-dialog-container [role="radio"]'))).toEqual(['1 $ = … ₴', '1 ₴ = … $']);
    expect(text(all('.cdk-dialog-container option'))).toEqual([
      'UAH · Гривня',
      'KV-PODIL · Квартира на Подолі',
    ]);
    await fill('#price-at', '2026-11-27T12:00');
    await fill('#price-value', '41,20');
    await submitDialog();
    const created = state.prices.find((p) => p.at === kyiv('2026-11-27T12:00'))!;
    expect(created).toMatchObject({
      base: usd.id,
      quote: uah.id,
      value: '41.20',
      source: 'Manual',
    });
    expect(toasts()).toEqual([['Ціну додано', undefined]]);
    expect(priceTexts()[0]).toBe('1 $ = 41,20 ₴');
    expect(created.id).toBeTruthy();
  });

  it('writes the price the other way round when the toggle says so, and shows it the right way up', async () => {
    const state = member();
    await startApp(state, `/assets/${usd.id}`);
    button('Додати ціну').click();
    await settle();
    all('.cdk-dialog-container [role="radio"]')[1]!.click();
    await settle();
    expect($('.cdk-dialog-container label[for="price-value"]').textContent).toBe('1 ₴ =');
    await fill('#price-at', '2026-11-28T12:00');
    await fill('#price-value', '0,025');
    await submitDialog();
    expect(state.prices.find((p) => p.at === kyiv('2026-11-28T12:00'))).toMatchObject({
      base: uah.id,
      quote: usd.id,
      value: '0.025',
    });
    expect(priceTexts()[0]).toBe('1 $ = 40,00 ₴');
  });

  it('shows a price that already exists on the date field and keeps the dialog open', async () => {
    const state = member();
    await startApp(state, `/assets/${usd.id}`);
    state.prices.push(price(usd, uah, '41.00', kyiv('2026-11-21T12:00')));
    button('Додати ціну').click();
    await settle();
    await fill('#price-at', '2026-11-21T12:00');
    await fill('#price-value', '41,20');
    await submitDialog();
    expect($('.cdk-dialog-container').querySelector('.field-error')?.textContent).toBe(
      'На цей момент ціна для цієї пари вже є.',
    );
    expect(dialog().querySelector('#price-at')?.classList.contains('is-error')).toBe(true);
  });

  it('shows the rules of the value on its field', async () => {
    await startApp(member(), `/assets/${usd.id}`);
    button('Додати ціну').click();
    await settle();
    await fill('#price-value', '0');
    await submitDialog();
    expect(dialog().querySelector('.field-error')?.textContent).toBe('Має бути більше нуля.');
  });

  it('edits a manual price in the dialog it was added in', async () => {
    const state = member();
    await startApp(state, `/assets/${usd.id}`);
    $<HTMLButtonElement>('.report-table button[aria-haspopup="menu"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Змінити')!
      .click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Змінити ціну');
    expect($<HTMLInputElement>('#price-value').value).toBe('0,025');
    expect(all('.cdk-dialog-container [role="radio"]')[1]!.getAttribute('aria-checked')).toBe(
      'true',
    );
    await fill('#price-value', '0,0244');
    await submitDialog();
    expect(state.prices.find((p) => p.source === 'Manual')!.value).toBe('0.0244');
  });

  it('deletes a manual price after a confirmation', async () => {
    const state = member();
    await startApp(state, `/assets/${usd.id}`);
    $<HTMLButtonElement>('.report-table button[aria-haspopup="menu"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Видалити')!
      .click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Видалити ціну?');
    dialog().querySelector<HTMLButtonElement>('.btn-danger')!.click();
    await settle();
    expect(state.prices.some((p) => p.source === 'Manual')).toBe(false);
    expect(priceTexts()).toHaveLength(4);
    expect(toasts()).toEqual([['Ціну видалено', undefined]]);
  });

  it('offers only the enabled assets of the wallet as the other side', async () => {
    await startApp(member(), `/assets/${uah.id}`);
    button('Додати ціну').click();
    await settle();
    const options = all('.cdk-dialog-container option');
    expect(text(options)).toEqual(['USD · Долар США', 'KV-PODIL · Квартира на Подолі']);
    await choose($<HTMLSelectElement>('#price-counter'), 'KV-PODIL');
  });
});
