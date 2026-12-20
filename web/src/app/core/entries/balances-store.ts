import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type AccountBalance,
  type AccountId,
  type ApiError,
  type AssetId,
  EntriesApi,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { request } from '../http/api-result';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';

export type BalancesStatus = 'loading' | 'ready' | 'failed';

/** The balances of each account, in the wallet's asset order. */
export function balancesByAccount(
  list: readonly AccountBalance[],
  walletAssets: readonly { readonly asset: { readonly id: AssetId } }[],
): ReadonlyMap<AccountId, readonly AccountBalance[]> {
  const order = new Map(walletAssets.map((w, i) => [w.asset.id, i] as const));
  const rank = (b: AccountBalance) => order.get(b.asset) ?? Number.MAX_SAFE_INTEGER;
  const out = new Map<AccountId, AccountBalance[]>();
  for (const b of [...list].sort((x, y) => rank(x) - rank(y)))
    out.set(b.account, [...(out.get(b.account) ?? []), b]);
  return out;
}

/** The current balances of the wallet's accounts (non-zero, per asset); entry writes refresh them. */
@Injectable({ providedIn: 'root' })
export class BalancesStore {
  private readonly api = inject(EntriesApi);
  private readonly walletAssets = inject(WalletAssetsStore);
  private wallet: WalletId | null | undefined;

  readonly list = signal<readonly AccountBalance[]>([]);
  readonly status = signal<BalancesStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  /** The balances of each account, in the wallet's asset order. */
  readonly byAccount = computed(() => balancesByAccount(this.list(), this.walletAssets.list()));

  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.list.set([]);
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads the balances again without showing a loading state. */
  async reload(): Promise<void> {
    const wallet = this.wallet;
    const r = await request(this.api.listBalances());
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** One account's balances at an instant (now when omitted). */
  forAccount(account: AccountId, at?: string) {
    return request(this.api.listBalances({ account, ...(at ? { at } : {}) }));
  }
}
