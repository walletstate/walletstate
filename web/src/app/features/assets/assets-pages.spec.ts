import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import {
  type FakeState,
  account,
  asset,
  fakeState,
  folder,
  folders,
  johnAdmin,
  wallet,
  walletAsset,
  walletAssets,
} from '../../../testing/fake-api';
import { entry } from '../../../testing/fake-entries';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  root.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll<T>(s));
const text = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());
const url = () => TestBed.inject(Router).url;
const button = (label: string, root: ParentNode = document.body) =>
  all<HTMLButtonElement>('button, a', root).find((b) => b.textContent?.trim() === label)!;
const dialog = () => $('.cdk-dialog-container');
const names = () => text(all('.scroll-area .tree-item .tree-label'));
const row = (name: string) =>
  all('.scroll-area .tree-item').find((r) => r.querySelector('.tree-label')?.textContent === name)!;
const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => [m.title, m.text]);
const waitSearch = () => new Promise((resolve) => setTimeout(resolve, 300));

const uah = asset('UAH', 'Українська гривня', 'Fiat', { symbol: '₴', scale: 2 });
const usd = asset('USD', 'Долар США', 'Fiat');
const gbp = asset('GBP', 'Фунт стерлінгів', 'Fiat');
const huf = asset('HUF', 'Угорський форинт', 'Fiat');
const pln = asset('PLN', 'Польський злотий', 'Fiat', { isActive: false });
const btc = asset('BTC', 'Біткоїн', 'Crypto', { identifiers: { coingecko: 'bitcoin' } });
const flat = asset('FLAT-KYIV', 'Квартира на Подолі', 'RealEstate', { scope: 'Wallet' });

const crypto = folder('Крипта', null, { kind: 'Assets' });
const stable = folder('Стейблкоїни', crypto, { kind: 'Assets' });
const accountsFolder = folder('Банки');

function member(overrides: Partial<FakeState> = {}): FakeState {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, gbp, huf, pln, btc, flat],
    folders: folders(crypto, stable, accountsFolder),
    walletAssets: walletAssets(
      walletAsset(uah),
      walletAsset(usd, { displayName: 'Долар' }),
      walletAsset(flat),
      walletAsset(pln),
      walletAsset(gbp, { isActive: false }),
      walletAsset(btc, { folder: crypto.id }),
    ),
    ...overrides,
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

async function menuOf(name: string, item: string, what = 'активом'): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="Дії з ${what} ${name}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === item)!
    .click();
  await settle();
}

async function submitDialog(): Promise<void> {
  dialog().querySelector('form')!.dispatchEvent(new Event('submit'));
  await settle();
}

describe('wallet assets page', () => {
  afterEach(cleanUp);

  it('is a destination of its own, which Settings no longer lists', async () => {
    const state = member({ displayAsset: uah.id });
    await startApp(state, '/settings');
    expect(document.body.querySelector('.scroll-area a.row')).toBeNull();
    expect($('.card-head h3').textContent).toBe('Гаманець');
    expect($<HTMLInputElement>('#settings-name').value).toBe('Домашній');
    $<HTMLAnchorElement>('.sidenav a[href="/assets"]').click();
    await settle();
    expect(url()).toBe('/assets');
    expect($('.topbar-title h1').textContent).toBe('Активи');
  });

  it('shows the assets in their folders with their marks', async () => {
    const state = member({ displayAsset: uah.id });
    await startApp(state, '/assets');
    expect(names()).toEqual([
      'Крипта',
      'Стейблкоїни',
      'Біткоїн',
      'Українська гривня',
      'Долар',
      'Квартира на Подолі',
      'Польський злотий',
    ]);
    expect(text(all('.tree-tickers', row('Долар')))).toEqual(['USD']);
    expect(text(all('.pill', row('Українська гривня')))).toEqual(['Валюта звітності']);
    expect(text(all('.pill', row('Квартира на Подолі')))).toEqual(['Свій']);
    expect(text(all('.pill', row('Польський злотий')))).toEqual(['В архіві']);
    expect(row('Долар').classList).not.toContain('is-retired');
  });

  it('shows the empty state with both ways to get the first asset', async () => {
    await startApp(member({ walletAssets: [], folders: [] }), '/assets');
    expect($('.empty h3').textContent).toBe('У гаманці ще немає активів');
    expect(text(all('.empty button'))).toEqual(['Додати з каталогу', 'Створити свій актив']);
  });

  it('hides disabled assets until asked, dims them with «Вимкнено» and enables them from the row', async () => {
    const state = member();
    await startApp(state, '/assets');
    expect(names()).not.toContain('Фунт стерлінгів');
    $<HTMLButtonElement>('button[role="switch"]').click();
    await settle();
    expect(names()).toContain('Фунт стерлінгів');
    expect(row('Фунт стерлінгів').classList).toContain('is-retired');
    expect(text(all('.pill', row('Фунт стерлінгів')))).toEqual(['Вимкнено']);
    $<HTMLButtonElement>('button[aria-label="Увімкнути Фунт стерлінгів"]').click();
    await settle();
    expect(state.walletAssets.find((w) => w.asset.id === gbp.id)?.isActive).toBe(true);
    expect(row('Фунт стерлінгів').classList).not.toContain('is-retired');
    expect(toasts()).toEqual([['Актив увімкнено', '«Фунт стерлінгів»']]);
  });

  it('keeps a disabled asset visible while an account still holds it, and a loose one hidden', async () => {
    const earn = account('Earn', 'Asset', { supportedAssets: [gbp.id, huf.id] });
    const state = member({
      accounts: [earn],
      entries: [entry([[earn, gbp.id, '24.61830275']])],
      walletAssets: walletAssets(
        walletAsset(uah),
        walletAsset(gbp, { isActive: false }),
        walletAsset(huf, { isActive: false }),
      ),
    });
    await startApp(state, '/assets');
    expect(names().filter((n) => n !== 'Крипта' && n !== 'Стейблкоїни')).toEqual([
      'Українська гривня',
      'Фунт стерлінгів',
    ]);
    expect(row('Фунт стерлінгів').classList).toContain('is-retired');
    expect(text(all('.pill', row('Фунт стерлінгів')))).toEqual(['Вимкнено']);
  });

  it('opens the asset page from the whole row', async () => {
    await startApp(member(), '/assets');
    row('Долар').click();
    await settle();
    expect(url()).toBe(`/assets/${usd.id}`);
  });

  it('disables an asset from its menu and keeps it in place', async () => {
    const state = member();
    await startApp(state, '/assets');
    await menuOf('Долар', 'Вимкнути');
    expect(names()).not.toContain('Долар');
    expect(state.walletAssets.find((w) => w.asset.id === usd.id)).toMatchObject({
      isActive: false,
      displayName: 'Долар',
    });
    expect(toasts()).toEqual([['Актив вимкнено', '«Долар»']]);
  });

  it('has no reporting currency selector any more', async () => {
    await startApp(member({ displayAsset: uah.id }), '/assets');
    expect(document.body.querySelector('#reporting-currency')).toBeNull();
  });

  it('tells to pick another reporting currency when the reporting currency is disabled', async () => {
    const state = member({ displayAsset: uah.id });
    await startApp(state, '/assets');
    await menuOf('Українська гривня', 'Вимкнути');
    expect(names()).toContain('Українська гривня');
    expect(toasts()).toEqual([
      [
        'Не вдалося вимкнути',
        'Це валюта звітності. Спершу оберіть іншу на сторінці «Налаштування» або «Не вибрано».',
      ],
    ]);
  });

  it('sets a name in the wallet and moves into a folder through the dialogs', async () => {
    const state = member();
    await startApp(state, '/assets');
    await menuOf('Долар', 'Налаштувати');
    expect(dialog().querySelector('h2')?.textContent).toBe('Налаштувати актив');
    type($<HTMLInputElement>('#wallet-asset-name'), '  Долар США (готівка) ');
    const select = $<HTMLSelectElement>('#wallet-asset-folder');
    select.value = crypto.id;
    select.dispatchEvent(new Event('input'));
    select.dispatchEvent(new Event('change'));
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(state.walletAssets.find((w) => w.asset.id === usd.id)).toMatchObject({
      displayName: 'Долар США (готівка)',
      folder: crypto.id,
      idx: 1,
    });
    expect(names()).toContain('Долар США (готівка)');

    await menuOf('Біткоїн', 'Перемістити…');
    expect(dialog().querySelector('h2')?.textContent).toBe('Перемістити актив');
    all<HTMLInputElement>('input[type="radio"]', dialog())
      .find((r) => r.value === '')!
      .click();
    await settle();
    dialog().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(state.walletAssets.find((w) => w.asset.id === btc.id)?.folder).toBeNull();
  });

  it('shows a name that is too long under its field', async () => {
    const state = member();
    await startApp(state, '/assets');
    await menuOf('Долар', 'Налаштувати');
    type($<HTMLInputElement>('#wallet-asset-name'), 'Д'.repeat(65));
    const before = state.calls.length;
    await submitDialog();
    expect(text(all('.field-error', dialog()))).toEqual(['Максимум символів: 64.']);
    expect(state.calls.slice(before)).toEqual([]);
  });

  it('closes the dialog and reloads when the asset is already gone', async () => {
    const state = member();
    await startApp(state, '/assets');
    await menuOf('Долар', 'Налаштувати');
    state.walletAssets = state.walletAssets.filter((w) => w.asset.id !== usd.id);
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()).toEqual([
      [
        'Активи вже змінилися',
        'Хтось змінив активи цього гаманця. Ми оновили список, спробуйте ще раз.',
      ],
    ]);
    expect(names()).not.toContain('Долар');
  });

  it('builds the assets tree with its own folders and refuses to delete a folder with assets', async () => {
    const state = member();
    await startApp(state, '/assets');
    button('Нова папка').click();
    await settle();
    type($<HTMLInputElement>('#folder-name'), 'ОВДП');
    await submitDialog();
    expect(names()).toContain('ОВДП');
    expect(state.folders.find((f) => f.name === 'ОВДП')?.kind).toBe('Assets');

    await menuOf('Крипта', 'Видалити', 'папкою');
    expect(dialog().querySelector('h2')?.textContent).toBe('Папку «Крипта» не можна видалити');
    expect(dialog().textContent).toContain('1 підпапка');
    expect(dialog().textContent).toContain('1 актив');
    expect(text(all('.modal-foot button', dialog()))).toEqual(['Зрозуміло']);
  });

  it('counts disabled assets in the delete explanation', async () => {
    const state = member({
      walletAssets: walletAssets(walletAsset(btc, { folder: stable.id, isActive: false })),
    });
    await startApp(state, '/assets');
    await menuOf('Стейблкоїни', 'Видалити', 'папкою');
    expect(dialog().textContent).toContain('1 актив');
    expect(dialog().textContent).toContain('вимкнено');
  });

  it('deletes an empty assets folder', async () => {
    const state = member({ walletAssets: [] });
    await startApp(state, '/assets');
    await menuOf('Стейблкоїни', 'Видалити', 'папкою');
    button('Видалити', dialog()).click();
    await settle();
    expect(state.folders.some((f) => f.name === 'Стейблкоїни')).toBe(false);
  });
});

describe('catalogue dialog', () => {
  afterEach(cleanUp);

  const rows = () => all('.cdk-dialog-container .card.list .row');
  const titles = () => text(rows().map((r) => r.querySelector('.row-title')!));

  it('lists only active global assets with «Увімкнено» or «Увімкнути» and no scope or archived switch', async () => {
    await startApp(member(), '/assets');
    button('Додати з каталогу').click();
    await settle();
    expect(titles()).toEqual([
      'Українська гривня',
      'Долар США',
      'Фунт стерлінгів',
      'Угорський форинт',
      'Біткоїн',
    ]);
    expect(
      text(rows().map((r) => r.querySelector('.pill, button')!)).map((t) =>
        t?.replace(/\s+/g, ' '),
      ),
    ).toEqual(['Увімкнено', 'Увімкнено', 'Увімкнути', 'Увімкнути', 'Увімкнено']);
    expect(rows()[2]!.textContent).toContain('вимкнено в гаманці');
    expect(all('.segmented', dialog())).toHaveLength(0);
    expect(all('button[role="switch"]', dialog())).toHaveLength(0);
    expect(text(all('.pill-filter', dialog()))[0]).toBe('Усі типи');
  });

  it('enables an asset at the end of the top level and marks it enabled', async () => {
    const state = member();
    await startApp(state, '/assets');
    button('Додати з каталогу').click();
    await settle();
    all<HTMLButtonElement>('button', rows()[3])
      .find((b) => b.textContent?.includes('Увімкнути'))!
      .click();
    await settle();
    expect(text([rows()[3]!.querySelector('.pill')!])).toEqual(['Увімкнено']);
    const added = state.walletAssets.find((w) => w.asset.id === huf.id)!;
    expect(added).toMatchObject({ folder: null, isActive: true });
    button('Готово').click();
    await settle();
    expect(names().at(-1)).toBe('Угорський форинт');
  });

  it('enables a disabled asset again, keeping its place', async () => {
    const state = member();
    await startApp(state, '/assets');
    button('Додати з каталогу').click();
    await settle();
    all<HTMLButtonElement>('button', rows()[2])
      .find((b) => b.textContent?.includes('Увімкнути'))!
      .click();
    await settle();
    expect(state.walletAssets.find((w) => w.asset.id === gbp.id)?.isActive).toBe(true);
    expect(state.walletAssets).toHaveLength(6);
  });

  it('searches by text and loads the next page', async () => {
    await startApp(member({ pageSize: 2 }), '/assets');
    button('Додати з каталогу').click();
    await settle();
    expect(titles()).toHaveLength(2);
    button('Показати ще').click();
    await settle();
    expect(titles()).toHaveLength(4);
    type($<HTMLInputElement>('#asset-search'), 'bitcoin');
    await waitSearch();
    await settle();
    expect(titles()).toEqual(['Біткоїн']);
  });

  it('says so when there are no global assets and hands over to creating an own one', async () => {
    await startApp(member({ assets: [flat], walletAssets: [] }), '/assets');
    button('Додати з каталогу').click();
    await settle();
    expect(dialog().querySelector('.empty h3')?.textContent).toBe('Глобальних активів ще немає');
    button('Створити свій актив', dialog()).click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Новий актив');
  });
});

describe('own assets', () => {
  afterEach(cleanUp);

  function fill(id: string, value: string): void {
    type($<HTMLInputElement>(`#${id}`), value);
  }

  it('creates an own asset already enabled, last at the top level, marked «Свій»', async () => {
    const state = member({ walletAssets: walletAssets(walletAsset(uah)) });
    await startApp(state, '/assets');
    button('Створити свій актив').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Новий актив');
    const select = $<HTMLSelectElement>('#asset-type');
    select.value = 'RealEstate';
    select.dispatchEvent(new Event('input'));
    select.dispatchEvent(new Event('change'));
    fill('asset-ticker', 'FLAT');
    fill('asset-name', 'Квартира');
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts().map((m) => m[0])).toContain('Актив «Квартира» додано');
    expect(names()).toEqual(['Крипта', 'Стейблкоїни', 'Українська гривня', 'Квартира']);
    expect(text(all('.pill', row('Квартира')))).toEqual(['Свій']);
  });

  it('closes the dialog with the error toast when the wallet is full', async () => {
    const state = member({ walletAssetLimit: 6 });
    await startApp(state, '/assets');
    button('Створити свій актив').click();
    await settle();
    fill('asset-ticker', 'FLAT');
    fill('asset-name', 'Квартира');
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()).toEqual([['Забагато активів', 'У гаманці може бути до 500 активів.']]);
  });

  it('shows blank name and precision 19 under their fields without sending anything', async () => {
    const state = member();
    await startApp(state, '/assets');
    button('Створити свій актив').click();
    await settle();
    fill('asset-ticker', 'wstETH');
    fill('asset-scale', '19');
    const before = state.calls.length;
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Вкажіть назву.',
      'Від 0 до 18 знаків.',
    ]);
    expect(state.calls.slice(before)).toEqual([]);
  });
});

describe('asset page', () => {
  afterEach(cleanUp);

  it('shows the wallet card of an enabled asset with its name and folder', async () => {
    await startApp(member(), `/assets/${btc.id}`);
    const card = $('.card');
    expect(card.querySelector('b')?.textContent).toBe('У гаманці');
    expect(card.textContent).toContain('Увімкнено');
    expect(card.textContent).toContain('Крипта');
    expect(text(all('button', card))).toEqual(['Налаштувати', 'Перемістити…', 'Вимкнути']);
    expect($('.topbar-title h1').textContent).toBe('Біткоїн');
  });

  it('disables and enables the asset from its card, and sets its name', async () => {
    const state = member();
    await startApp(state, `/assets/${usd.id}`);
    expect($('.card').textContent).toContain('Долар');
    button('Вимкнути').click();
    await settle();
    expect(state.walletAssets.find((w) => w.asset.id === usd.id)?.isActive).toBe(false);
    expect($('.card').textContent).toContain('Вимкнено');
    button('Увімкнути').click();
    await settle();
    expect(state.walletAssets.find((w) => w.asset.id === usd.id)?.isActive).toBe(true);

    button('Налаштувати').click();
    await settle();
    type($<HTMLInputElement>('#wallet-asset-name'), 'Баксі');
    await submitDialog();
    expect($('.card').textContent).toContain('Баксі');
  });

  it('moves the asset from its card', async () => {
    const state = member();
    await startApp(state, `/assets/${usd.id}`);
    button('Перемістити…').click();
    await settle();
    all<HTMLInputElement>('input[type="radio"]', dialog())
      .find((r) => r.value === crypto.id)!
      .click();
    await settle();
    dialog().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(state.walletAssets.find((w) => w.asset.id === usd.id)?.folder).toBe(crypto.id);
    expect($('.card').textContent).toContain('Крипта');
  });

  it('offers only «Увімкнути» for an asset the wallet has not enabled', async () => {
    const state = member();
    await startApp(state, `/assets/${huf.id}`);
    expect($('.card').textContent).toContain('не увімкнено в цьому гаманці');
    expect(text(all('button', $('.card')))).toEqual(['Увімкнути']);
    button('Увімкнути').click();
    await settle();
    expect(state.walletAssets.some((w) => w.asset.id === huf.id)).toBe(true);
    expect(text(all('button', $('.card')))).toEqual(['Налаштувати', 'Перемістити…', 'Вимкнути']);
  });

  it('shows a global asset read-only, and only an admin gets a link to administration', async () => {
    const state = member();
    await startApp(state, `/assets/${uah.id}`);
    expect($('.topbar-title h1').textContent).toBe('Українська гривня');
    expect(all('.detail-grid').at(-1)!.textContent).toContain('Фіатна валюта');
    expect(document.body.textContent).toContain('2 знаки після коми');
    expect(all('.card-head button').map((b) => b.textContent?.trim())).not.toContain('Редагувати');
    expect(document.body.textContent).not.toContain('Керувати в адмініструванні');
  });

  it('gives an admin a link to the asset on the admin page', async () => {
    const state = member();
    state.session = { ...state.session!, user: johnAdmin };
    await startApp(state, `/assets/${uah.id}`);
    expect(button('Керувати в адмініструванні').getAttribute('href')).toBe('/admin/assets?q=UAH');
  });

  it('edits, archives and restores an own asset from its page, keeping it enabled', async () => {
    const state = member();
    await startApp(state, `/assets/${flat.id}`);
    expect(document.body.textContent).toContain('Свій актив гаманця «Домашній»');

    button('Редагувати').click();
    await settle();
    expect($('.cdk-dialog-container h2').textContent).toBe('Редагування активу');
    expect($<HTMLSelectElement>('#asset-type').disabled).toBe(false);
    expect(document.body.textContent).not.toContain('Тип глобального активу');
    type($<HTMLInputElement>('#asset-name'), 'Квартира на Оболоні');
    await submitDialog();
    expect($('.topbar-title h1').textContent).toBe('Квартира на Оболоні');
    expect(toasts().map((t) => t[0])).toContain('Актив «Квартира на Оболоні» збережено');

    button('Архівувати').click();
    await settle();
    expect(state.assets.find((a) => a.id === flat.id)!.isActive).toBe(false);
    expect(state.walletAssets.find((w) => w.asset.id === flat.id)?.isActive).toBe(true);
    button('Відновити').click();
    await settle();
    expect(state.assets.find((a) => a.id === flat.id)!.isActive).toBe(true);
  });

  it('opens an asset at /assets/{id}, whose back link returns to «Активи»', async () => {
    await startApp(member(), '/assets');
    await menuOf('Долар', 'Відкрити в каталозі');
    expect(url()).toBe(`/assets/${usd.id}`);
    expect($<HTMLAnchorElement>('.topbar-back').getAttribute('href')).toBe('/assets');
    $<HTMLAnchorElement>('.topbar-back').click();
    await settle();
    expect(url()).toBe('/assets');
  });

  it('marks a retired asset «В архіві» on the wallet assets page after archiving it', async () => {
    const state = member();
    await startApp(state, `/assets/${flat.id}`);
    button('Архівувати').click();
    await settle();
    $<HTMLAnchorElement>('.topbar-back').click();
    await settle();
    expect(url()).toBe('/assets');
    expect(text(all('.pill', row('Квартира на Подолі')))).toEqual(['Свій', 'В архіві']);
  });

  it('says so with a retry when the wallet assets fail to load', async () => {
    const state = member({ failing: ['GET /api/wallet-assets'] });
    await startApp(state, `/assets/${btc.id}`);
    expect($('.error-state').textContent).toContain('Не вдалося завантажити активи гаманця');
    expect(document.body.textContent).not.toContain('Налаштувати');
    state.failing = [];
    button('Спробувати ще раз').click();
    await settle();
    expect(document.querySelector('.error-state')).toBeNull();
    expect($('.card').textContent).toContain('У гаманці');
  });

  it('says so when the asset is not in this wallet', async () => {
    await startApp(member(), '/assets/999');
    expect($('.error-state').textContent).toContain('Актив не знайдено');
  });
});
