import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { type FakeState, fakeApi, fakeState, wallet } from '../../../testing/fake-api';
import { icon } from '../../../testing/fake-icons';
import type { WalletId } from '../../api/generated';
import { apiInterceptor } from '../http/api-interceptor';
import { fileBase64, iconFailureText, IconsStore } from './icons-store';
import { fitsIcon, groupIcons, iconType, matchesSearch } from './icon-text';

const global = icon(['біткоїн'], { scope: 'Global', purposes: ['Assets'] });
const bank = icon(['монобанк', 'Картка'], { purposes: ['Accounts'] });
const bare = icon([], { purposes: ['Accounts', 'Categories'] });

async function start(overrides: Partial<FakeState> = {}) {
  const state = fakeState({ wallets: [wallet('10', 'Домашній')], ...overrides });
  state.session = { ...state.session!, walletId: '10' as WalletId };
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([apiInterceptor, fakeApi(state)]))],
  });
  const store = TestBed.inject(IconsStore);
  store.enter('10' as WalletId);
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { state, store };
}

describe('IconsStore', () => {
  it('loads the library again when the same wallet is entered after a failed load', async () => {
    const { state, store } = await start({ icons: [global] });
    store.status.set('failed');
    store.enter('10' as WalletId);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(store.status()).toBe('ready');
    expect(state.calls.filter((c) => c === 'GET /api/icons')).toHaveLength(2);
  });

  it('names a file error and a keyword error apart', () => {
    const failure = (field: string) =>
      ({
        kind: 'api',
        status: 400,
        body: {
          error: 'ValidationFailed',
          message: '',
          details: { fields: [{ field, rule: 'MaxLength', limit: 32 }] },
        },
      }) as never;
    expect(iconFailureText(failure('content'))).toContain('Файл не підходить');
    expect(iconFailureText(failure('keywords[1]'))).toContain('Ключові слова');
  });

  it('takes the type from the extension when the browser reports none', () => {
    expect(iconType({ type: '', name: 'coin.AVIF' })).toBe('image/avif');
    expect(fitsIcon({ type: '', name: 'logo.svg', size: 10 })).toBe(true);
    expect(fitsIcon({ type: '', name: 'notes.txt', size: 10 })).toBe(false);
  });

  it('loads the library once per wallet', async () => {
    const { state, store } = await start({ icons: [global, bank] });
    expect(store.status()).toBe('ready');
    expect(store.list().map((i) => i.id)).toEqual([global.id, bank.id]);
    store.enter('10' as WalletId);
    expect(state.calls.filter((c) => c === 'GET /api/icons')).toHaveLength(1);
    store.enter('11' as WalletId);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(state.calls.filter((c) => c === 'GET /api/icons')).toHaveLength(2);
  });

  it('splits the icons by purpose, keeping the library order', async () => {
    const { store } = await start({ icons: [global, bank, bare] });
    expect(store.byPurpose('Accounts').map((i) => i.id)).toEqual([bank.id, bare.id]);
    expect(store.others('Accounts').map((i) => i.id)).toEqual([global.id]);
    expect(store.byPurpose('Accounts', 'карт').map((i) => i.id)).toEqual([bank.id]);
  });

  it('adds an uploaded icon once, and a repeated picture only returns the existing icon', async () => {
    const { store } = await start({ icons: [global] });
    const body = {
      contentType: 'image/png',
      content: 'AAAA',
      purposes: ['Accounts'],
      keywords: [],
    };
    const first = await store.upload(body);
    expect(first.ok && first.value.scope).toBe('Wallet');
    const again = await store.upload({ ...body, purposes: ['Assets'] });
    expect(again.ok && again.value.purposes).toEqual(['Accounts']);
    expect(store.list()).toHaveLength(2);
  });

  it('applies an edit to the list', async () => {
    const { store } = await start({ icons: [global, bank] });
    const r = await store.edit(bank.id, ['Accounts', 'Assets'], ['кешбек']);
    expect(r.ok).toBe(true);
    expect(store.of(bank.id)).toMatchObject({
      purposes: ['Accounts', 'Assets'],
      keywords: ['кешбек'],
    });
  });

  it('answers a global icon edit through the wallet route with a failure text', async () => {
    const { store } = await start({ icons: [global] });
    expect(await store.actions.edit(global.id, [], [])).toBe('Такої іконки немає. Оберіть іншу.');
  });

  it('turns upload failures into the picker texts', async () => {
    const { state, store } = await start({ icons: [], iconLimit: 0 });
    const file = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' });
    expect(await store.actions.upload({ file, purpose: 'Accounts', keywords: [] })).toEqual({
      ok: false,
      message: 'У гаманці вже 500 іконок.',
    });
    state.iconLimit = 500;
    const wrong = new File([new Uint8Array([1])], 'a.gif', { type: 'image/gif' });
    expect(await store.actions.upload({ file: wrong, purpose: 'Accounts', keywords: [] })).toEqual({
      ok: false,
      message: 'Файл не підходить: PNG, JPEG, WebP, AVIF або SVG до 100 КБ.',
    });
  });
});

describe('icon search', () => {
  it('matches a part of any keyword, ignoring case', () => {
    expect(matchesSearch(bank, 'МОНО')).toBe(true);
    expect(matchesSearch(bank, 'ртк')).toBe(true);
    expect(matchesSearch(bank, 'приват')).toBe(false);
    expect(matchesSearch(bare, '')).toBe(true);
    expect(matchesSearch(bare, 'а')).toBe(false);
  });

  it('groups the matches by the purpose of the form', () => {
    const groups = groupIcons([global, bank, bare], 'Assets', '');
    expect(groups.matching).toEqual([global]);
    expect(groups.others).toEqual([bank, bare]);
  });
});

describe('fileBase64', () => {
  it('encodes the bytes of a file', async () => {
    expect(await fileBase64(new Blob([new Uint8Array([72, 105])]))).toBe('SGk=');
  });
});
