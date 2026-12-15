import { Injectable, inject, signal } from '@angular/core';

import {
  AnalyticsApi,
  type ApiError,
  type CategoryTotals,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';

export type AnalyticsStatus = 'loading' | 'ready' | 'failed';

/** The query of the totals endpoint: the ledger filter with the period resolved, and the comparison. */
export type TotalsQuery = Parameters<AnalyticsApi['getCategoryTotals']>[0];

/**
 * The totals by category of the screen that is open. `enter` says the wallet and the query the screen wants: the same
 * ones are only refreshed (nothing is shown as loading), others load from scratch. An answer to a question that was
 * asked before a later one never replaces it.
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsStore {
  private readonly api = inject(AnalyticsApi);
  private wallet: WalletId | null | undefined;
  private key = '';
  private query: TotalsQuery = {};
  /** Counts the requests: only the answer to the latest one is used. */
  private turn = 0;

  readonly totals = signal<CategoryTotals | null>(null);
  readonly status = signal<AnalyticsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  enter(wallet: WalletId | null, query: TotalsQuery): void {
    const key = JSON.stringify(query);
    if (wallet === this.wallet && key === this.key) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.key = key;
    this.query = query;
    this.totals.set(null);
    this.failure.set(null);
    this.status.set('loading');
    void this.reload();
  }

  /** Asks again after a failure, with a loading state. */
  async retry(): Promise<void> {
    this.failure.set(null);
    this.status.set('loading');
    await this.reload();
  }

  /** Loads the totals again without showing a loading state. */
  async reload(): Promise<void> {
    const turn = ++this.turn;
    const r = await request(this.api.getCategoryTotals(this.query));
    if (turn !== this.turn) return;
    if (r.ok) {
      this.totals.set(r.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }
}
