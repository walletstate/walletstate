import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type AccountId,
  type AccountValuation,
  type ApiError,
  PricesApi,
  type Valuation,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { request } from '../http/api-result';

/** `none`: the wallet has no reporting currency, so there is nothing to value in. */
export type ValuationStatus = 'loading' | 'ready' | 'none' | 'failed';

/** The net worth of the wallet's Asset and Liability accounts in its reporting currency, now. Writes refresh it. */
@Injectable({ providedIn: 'root' })
export class ValuationStore {
  private readonly api = inject(PricesApi);
  private wallet: WalletId | null | undefined;

  readonly valuation = signal<Valuation | null>(null);
  readonly status = signal<ValuationStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  readonly byAccount = computed(
    () =>
      new Map<AccountId, AccountValuation>(
        (this.valuation()?.accounts ?? []).map((a) => [a.account, a] as const),
      ),
  );

  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.valuation.set(null);
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads the valuation again without showing a loading state; nothing happens before a page entered. */
  async reload(): Promise<void> {
    if (this.wallet === undefined) return;
    const wallet = this.wallet;
    const r = await request(this.api.getValuation());
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.valuation.set(r.value);
      this.status.set('ready');
    } else if (r.failure.kind === 'api' && r.failure.body.error === 'ValuationAssetRequired') {
      this.valuation.set(null);
      this.status.set('none');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }
}
