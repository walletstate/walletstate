import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type AccountBalance,
  type ApiError,
  EntriesApi,
  PricesApi,
  type Valuation,
} from '../../../api/generated';
import { balancesByAccount } from '../../../core/entries/balances-store';
import { endOfDay } from '../../../core/entries/entry-time';
import type { ApiFailure } from '../../../core/http/api-failure';
import { request } from '../../../core/http/api-result';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';

/** `none`: the wallet has no reporting currency, so the balances come without values. */
export type DatedStatus = 'idle' | 'loading' | 'ready' | 'none' | 'failed';

/**
 * The balances and the valuation of the wallet at the end of one past day, loaded together; the page provides it.
 * The shared `BalancesStore` and `ValuationStore` stay «now», since entry forms read them. Answers that come after
 * another date was asked for are dropped, and `date` says which date the figures belong to.
 */
@Injectable()
export class DatedFigures {
  private readonly entries = inject(EntriesApi);
  private readonly prices = inject(PricesApi);
  private readonly walletAssets = inject(WalletAssetsStore);
  private zone = '';
  private turn = 0;

  /** The date the figures belong to (`2026-11-30`); null while none is asked for. */
  readonly date = signal<string | null>(null);
  readonly status = signal<DatedStatus>('idle');
  readonly list = signal<readonly AccountBalance[]>([]);
  readonly valuation = signal<Valuation | null>(null);
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  readonly byAccount = computed(() => balancesByAccount(this.list(), this.walletAssets.list()));

  /** Asks for the figures of a date: whatever was held is dropped at once, so no figure of another date shows meanwhile. */
  async show(date: string, zone: string): Promise<void> {
    this.zone = zone;
    this.date.set(date);
    this.list.set([]);
    this.valuation.set(null);
    this.failure.set(null);
    this.status.set('loading');
    await this.fetch();
  }

  /** Loads the figures of the same date again without showing a loading state (after a write). */
  async reload(): Promise<void> {
    if (this.date() === null) return;
    await this.fetch();
  }

  clear(): void {
    this.turn++;
    this.date.set(null);
    this.list.set([]);
    this.valuation.set(null);
    this.failure.set(null);
    this.status.set('idle');
  }

  private async fetch(): Promise<void> {
    const date = this.date();
    if (date === null) return;
    const turn = ++this.turn;
    const at = endOfDay(date, this.zone);
    const [balances, valuation] = await Promise.all([
      request(this.entries.listBalances({ at })),
      request(this.prices.getValuation({ at })),
    ]);
    if (turn !== this.turn) return;
    if (!balances.ok) return this.fail(balances.failure);
    if (valuation.ok) this.valuation.set(valuation.value);
    else if (
      valuation.failure.kind === 'api' &&
      valuation.failure.body.error === 'ValuationAssetRequired'
    )
      this.valuation.set(null);
    else return this.fail(valuation.failure);
    this.list.set(balances.value);
    this.failure.set(null);
    this.status.set(valuation.ok ? 'ready' : 'none');
  }

  private fail(failure: ApiFailure<ApiError>): void {
    if (this.status() === 'ready' || this.status() === 'none') return;
    this.failure.set(failure);
    this.status.set('failed');
  }
}
