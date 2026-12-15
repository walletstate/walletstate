import { TestBed } from '@angular/core/testing';

import {
  type FakeState,
  asset,
  fakeState,
  folder,
  folders,
  wallet,
  walletAsset,
  walletAssets,
} from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  root.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll<T>(s));
const text = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim().replace(/\s/g, ' '));
const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => [m.title, m.text]);

const uah = asset('UAH', 'Українська гривня', 'Fiat', { symbol: '₴', scale: 2 });
const usd = asset('USD', 'Долар США', 'Fiat');
const pln = asset('PLN', 'Польський злотий', 'Fiat', { isActive: false });
const btc = asset('BTC', 'Біткоїн', 'Crypto', { identifiers: { coingecko: 'bitcoin' } });
const crypto = folder('Крипта', null, { kind: 'Assets' });

function member(overrides: Partial<FakeState> = {}): FakeState {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, pln, btc],
    folders: folders(crypto),
    walletAssets: walletAssets(
      walletAsset(uah),
      walletAsset(usd, { displayName: 'Долар' }),
      walletAsset(pln),
      walletAsset(btc, { folder: crypto.id }),
    ),
    ...overrides,
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

/** `Europe/Kyiv UTC+02:00`: the zone and its offset of a button or an option. */
const zoneLabel = (el: HTMLElement) => {
  const off = el.querySelector('.zone-off')!.textContent!.trim();
  return `${el.textContent!.replace(off, '').trim()} ${off}`;
};
const saveButton = () =>
  all<HTMLButtonElement>('form button').find((b) => b.textContent?.trim() === 'Зберегти')!;
const zoneButton = () => $<HTMLButtonElement>('#settings-zone');
const submit = async () => {
  $<HTMLFormElement>('.page form').dispatchEvent(new Event('submit'));
  await settle();
};
const pick = async (zone: string) => {
  zoneButton().click();
  await settle();
  const option = all<HTMLButtonElement>('.zone-opt').find((o) =>
    zoneLabel(o).startsWith(`${zone} `),
  );
  option!.click();
  await settle();
};
const choose = async (select: HTMLSelectElement, value: string) => {
  select.value = value;
  select.dispatchEvent(new Event('input'));
  select.dispatchEvent(new Event('change'));
  select.dispatchEvent(new Event('blur'));
  await settle();
};

describe('settings page', () => {
  afterEach(cleanUp);

  it('shows the wallet’s name, zone and reporting currency, and saves nothing until changed', async () => {
    await startApp(member({ displayAsset: usd.id, zone: 'Europe/Lisbon' }), '/settings');
    expect($('.card-head h3').textContent).toBe('Гаманець');
    expect($<HTMLInputElement>('#settings-name').value).toBe('Домашній');
    expect([zoneLabel(zoneButton())]).toEqual(['Europe/Lisbon UTC+00:00']);
    expect($<HTMLSelectElement>('#settings-reporting').value).toBe(usd.id);
    expect(saveButton().disabled).toBe(true);
  });

  it('offers the enabled assets by folder, keeps a retired saved currency and not selected', async () => {
    await startApp(member({ displayAsset: pln.id }), '/settings');
    const select = $<HTMLSelectElement>('#settings-reporting');
    expect(text(all('option', select))).toEqual([
      'Не вибрано',
      'BTC · Біткоїн',
      'UAH · Українська гривня',
      'USD · Долар',
      'PLN · Польський злотий',
    ]);
    expect(all('optgroup', select).map((g) => g.getAttribute('label'))).toEqual([
      'Крипта',
      'Верхній рівень',
    ]);
    expect(select.value).toBe(pln.id);
  });

  it('saves the name and the reporting currency together, then updates the switcher', async () => {
    const state = member();
    await startApp(state, '/settings');
    type($<HTMLInputElement>('#settings-name'), '  Сімейний ');
    await settle();
    expect(saveButton().disabled).toBe(false);
    await choose($<HTMLSelectElement>('#settings-reporting'), uah.id);
    await submit();
    expect(state.calls).toContain('PUT /api/wallets/current');
    expect(state.displayAsset).toBe(uah.id);
    expect(state.wallets[0]!.name).toBe('Сімейний');
    expect(toasts()).toEqual([['Налаштування збережено', '«Сімейний»']]);
    expect($('.sidenav .wallet-switch-label').textContent).toContain('Сімейний');
    expect(saveButton().disabled).toBe(true);
  });

  it('clears the reporting currency with «Не вибрано»', async () => {
    const state = member({ displayAsset: usd.id });
    await startApp(state, '/settings');
    await choose($<HTMLSelectElement>('#settings-reporting'), '');
    await submit();
    expect(state.displayAsset).toBeNull();
  });

  it('does not send a blank name', async () => {
    const state = member();
    await startApp(state, '/settings');
    type($<HTMLInputElement>('#settings-name'), '');
    await settle();
    const calls = state.calls.length;
    await submit();
    expect(state.calls.slice(calls)).not.toContain('PUT /api/wallets/current');
    expect($('.page .field-error').textContent).toBe('Вкажіть назву гаманця.');
  });

  it('labels the name field «Назва»', async () => {
    await startApp(member(), '/settings');
    expect($('label[for="settings-name"]').textContent).toBe('Назва');
  });

  it('keeps «Зберегти» disabled for a change of whitespace only', async () => {
    await startApp(member(), '/settings');
    type($<HTMLInputElement>('#settings-name'), '  Домашній ');
    await settle();
    expect(saveButton().disabled).toBe(true);
  });

  it('shows the error state with a retry when the zones cannot be loaded', async () => {
    const state = member();
    state.failing = ['GET /api/zones'];
    await startApp(state, '/settings');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити налаштування');
    expect(document.querySelector('#settings-name')).toBeNull();
    state.failing = [];
    all<HTMLButtonElement>('.error-state button')[0]!.click();
    await settle();
    expect($<HTMLInputElement>('#settings-name').value).toBe('Домашній');
  });

  describe('time zone', () => {
    it('is named by its label and the chosen zone, and shows a refused zone as invalid', async () => {
      const state = member();
      await startApp(state, '/settings');
      const labelId = $('label[for="settings-zone"]').id;
      expect(zoneButton().getAttribute('aria-labelledby')).toBe(`${labelId} settings-zone`);
      expect(zoneButton().getAttribute('aria-invalid')).toBeNull();
      await pick('Europe/Lisbon');
      state.zoneList = {
        ...state.zoneList,
        zones: state.zoneList.zones.filter((z) => z !== 'Europe/Lisbon'),
      };
      await submit();
      all<HTMLButtonElement>('.cdk-dialog-container .modal-foot button')[1]!.click();
      await settle();
      expect(zoneButton().getAttribute('aria-invalid')).toBe('true');
      expect(zoneButton().classList).toContain('is-error');
      const error = $('.page .field-error');
      expect(zoneButton().getAttribute('aria-describedby')).toBe(error.id);
    });

    it('opens a list with offsets, filters it by the typed text and picks with the pointer', async () => {
      await startApp(member(), '/settings');
      expect([zoneLabel(zoneButton())]).toEqual(['Europe/Kyiv UTC+02:00']);
      zoneButton().click();
      await settle();
      expect(zoneButton().getAttribute('aria-expanded')).toBe('true');
      expect(all('.zone-opt').length).toBe(8);
      const selected = all('.zone-opt').filter((o) => o.getAttribute('aria-selected') === 'true');
      expect(selected.map(zoneLabel)).toEqual(['Europe/Kyiv UTC+02:00']);
      type($<HTMLInputElement>('.zone-pop input'), 'euro');
      await settle();
      expect(all('.zone-opt').map((o) => zoneLabel(o).split(' UTC')[0])).toEqual([
        'Europe/Kyiv',
        'Europe/Lisbon',
        'Europe/London',
        'Europe/Warsaw',
      ]);
      type($<HTMLInputElement>('.zone-pop input'), 'nothing');
      await settle();
      expect($('.zone-empty').textContent).toBe('Жоден пояс не підходить.');
    });

    it('is operated from the keyboard', async () => {
      await startApp(member(), '/settings');
      zoneButton().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      await settle();
      const search = $<HTMLInputElement>('.zone-pop input');
      expect(document.activeElement).toBe(search);
      type(search, 'lisb');
      await settle();
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await settle();
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      expect(document.querySelector('.zone-pop')).toBeNull();
      expect([zoneLabel(zoneButton())]).toEqual(['Europe/Lisbon UTC+00:00']);
      expect(document.activeElement).toBe(zoneButton());

      zoneButton().click();
      await settle();
      $<HTMLInputElement>('.zone-pop input').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await settle();
      expect(document.querySelector('.zone-pop')).toBeNull();
      expect([zoneLabel(zoneButton())]).toEqual(['Europe/Lisbon UTC+00:00']);
    });

    it('asks to confirm a different zone and changes nothing when cancelled', async () => {
      const state = member();
      await startApp(state, '/settings');
      await pick('Europe/Lisbon');
      expect(saveButton().disabled).toBe(false);
      await submit();
      const dialog = $('.cdk-dialog-container');
      expect($('h2', dialog).textContent).toBe('Змінити часовий пояс на Europe/Lisbon?');
      expect(text(all('.form-note', dialog))[0]).toBe(
        'Дати в списках, звітах, депозитах і виплатах рахуватимуться в Europe/Lisbon (UTC+00:00) замість Europe/Kyiv (UTC+02:00).',
      );
      expect(text(all('.modal-foot button', dialog))).toEqual(['Скасувати', 'Змінити пояс']);
      all<HTMLButtonElement>('.modal-foot button', dialog)[0]!.click();
      await settle();
      expect(state.calls).not.toContain('PUT /api/wallets/current');
      expect(state.zone).toBe('Europe/Kyiv');
      expect([zoneLabel(zoneButton())]).toEqual(['Europe/Lisbon UTC+00:00']);
    });

    it('saves the zone after the confirmation and shows it after a reload', async () => {
      const state = member();
      await startApp(state, '/settings');
      await pick('Europe/Lisbon');
      await submit();
      all<HTMLButtonElement>('.cdk-dialog-container .modal-foot button')[1]!.click();
      await settle();
      expect(state.zone).toBe('Europe/Lisbon');
      expect(toasts()).toEqual([['Налаштування збережено', '«Домашній»']]);
      expect(saveButton().disabled).toBe(true);
      cleanUp();
      TestBed.resetTestingModule();
      await startApp(state, '/settings');
      expect([zoneLabel(zoneButton())]).toEqual(['Europe/Lisbon UTC+00:00']);
    });

    it('does not ask when only the name changes', async () => {
      const state = member();
      await startApp(state, '/settings');
      type($<HTMLInputElement>('#settings-name'), 'Нове');
      await settle();
      await submit();
      expect(document.querySelector('.cdk-dialog-container')).toBeNull();
      expect(state.wallets[0]!.name).toBe('Нове');
    });
  });

  describe('server errors', () => {
    it('shows a refused zone under the zone field', async () => {
      const state = member();
      await startApp(state, '/settings');
      await pick('Europe/Lisbon');
      state.zoneList = {
        ...state.zoneList,
        zones: state.zoneList.zones.filter((z) => z !== 'Europe/Lisbon'),
      };
      await submit();
      all<HTMLButtonElement>('.cdk-dialog-container .modal-foot button')[1]!.click();
      await settle();
      expect($('.page .field-error').textContent).toBe('Оберіть пояс зі списку.');
      expect(state.zone).toBe('Europe/Kyiv');
      expect(toasts()).toEqual([]);
    });

    it('shows a currency that is not enabled under its field', async () => {
      const state = member();
      await startApp(state, '/settings');
      await choose($<HTMLSelectElement>('#settings-reporting'), usd.id);
      state.walletAssets = state.walletAssets.filter((w) => w.asset.id !== usd.id);
      await submit();
      expect($('.page .field-error').textContent).toBe(
        'Цей актив не увімкнено в гаманці. Спершу увімкніть його.',
      );
      expect(state.displayAsset).toBeNull();
    });
  });
});
