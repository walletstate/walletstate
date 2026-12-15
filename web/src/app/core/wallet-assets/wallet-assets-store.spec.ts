import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import type { WalletId } from '../../api/generated';
import {
  asset,
  fakeApi,
  fakeState,
  folder,
  folders,
  john,
  wallet,
  walletAsset,
  walletAssets,
} from '../../../testing/fake-api';
import { settle } from '../../../testing/test-app';
import { apiInterceptor } from '../http/api-interceptor';
import { WalletAssetsStore } from './wallet-assets-store';

const uah = asset('UAH', 'Гривня');
const usd = asset('USD', 'Долар');
const btc = asset('BTC', 'Біткоїн', 'Crypto');
const huf = asset('HUF', 'Форинт');
const crypto = folder('Крипта', null, { kind: 'Assets' });

function setup() {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, btc, huf],
    folders: folders(crypto),
    walletAssets: walletAssets(
      walletAsset(uah),
      walletAsset(usd),
      walletAsset(btc, { folder: crypto.id }),
    ),
  });
  state.session = { user: john, walletId: '10' as WalletId, expiresAt: '2026-11-23T18:00:00Z' };
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([apiInterceptor, fakeApi(state)]))],
  });
  const store = TestBed.inject(WalletAssetsStore);
  return { state, store };
}

const order = (store: WalletAssetsStore) =>
  store
    .list()
    .map((w) => `${w.asset.ticker}@${w.folder ?? '-'}#${w.idx}`)
    .sort();

describe('wallet assets store', () => {
  it('loads the wallet assets once per wallet and keeps the active ones in order', async () => {
    const { state, store } = setup();
    store.enter('10' as WalletId);
    await settle();
    expect(store.status()).toBe('ready');
    expect(store.active().map((w) => w.asset.ticker)).toEqual(['UAH', 'USD', 'BTC']);
    state.walletAssets = state.walletAssets.map((w) =>
      w.asset.id === usd.id ? { ...w, isActive: false } : w,
    );
    store.enter('10' as WalletId);
    await settle();
    expect(store.active().map((w) => w.asset.ticker)).toEqual(['UAH', 'BTC']);
    expect(store.of(usd.id)?.isActive).toBe(false);
  });

  it('enables a new asset at the end of the top level and a disabled one in place', async () => {
    const { state, store } = setup();
    store.enter('10' as WalletId);
    await settle();
    expect((await store.enable(huf.id)).ok).toBe(true);
    expect(store.of(huf.id)).toMatchObject({ folder: null, idx: 2, isActive: true });
    await store.disable(btc.id);
    expect(store.of(btc.id)?.isActive).toBe(false);
    await store.enable(btc.id);
    expect(store.of(btc.id)).toMatchObject({ isActive: true, folder: crypto.id });
    expect(state.walletAssets).toHaveLength(4);
  });

  it('shows a move at once and puts it back when the server refuses', async () => {
    const { state, store } = setup();
    store.enter('10' as WalletId);
    await settle();
    const moving = store.move(uah.id, crypto.id, 0);
    expect(order(store)).toEqual([`BTC@${crypto.id}#1`, `UAH@${crypto.id}#0`, 'USD@-#0']);
    expect((await moving).ok).toBe(true);

    state.folders = [];
    const refused = await store.move(usd.id, crypto.id, 0);
    expect(refused.ok).toBe(false);
    await settle();
    expect(store.of(usd.id)?.folder).toBeNull();
  });

  it('keeps the list and does not reload after the reporting currency refused to be disabled', async () => {
    const { state, store } = setup();
    state.displayAsset = uah.id;
    store.enter('10' as WalletId);
    await settle();
    const before = state.calls.length;
    const r = await store.disable(uah.id);
    expect(r.ok).toBe(false);
    expect(state.calls.slice(before)).toEqual([`POST /api/wallet-assets/${uah.id}/disable`]);
    expect(store.of(uah.id)?.isActive).toBe(true);
  });

  it('loads the list again after a stale answer', async () => {
    const { state, store } = setup();
    store.enter('10' as WalletId);
    await settle();
    state.walletAssets = state.walletAssets.filter((w) => w.asset.id !== usd.id);
    const r = await store.update(usd.id, { displayName: 'Баксі' });
    expect(r.ok).toBe(false);
    expect(store.of(usd.id)).toBeUndefined();
  });
});
