import { Injectable, computed, inject } from '@angular/core';

import { type AccountBalance, type AccountId, type AssetId, EntriesApi } from '../../api/generated';
import { request } from '../http/api-result';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import { WalletList } from '../wallet/wallet-data';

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
export class BalancesStore extends WalletList<AccountBalance> {
  private readonly api = inject(EntriesApi);
  private readonly walletAssets = inject(WalletAssetsStore);

  /** The balances of each account, in the wallet's asset order. */
  readonly byAccount = computed(() => balancesByAccount(this.list(), this.walletAssets.list()));

  protected fetch() {
    return request(this.api.listBalances());
  }

  /** One account's balances at an instant (now when omitted). */
  forAccount(account: AccountId, at?: string) {
    return request(this.api.listBalances({ account, ...(at ? { at } : {}) }));
  }
}
