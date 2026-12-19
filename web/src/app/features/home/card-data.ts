import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import {
  type ApiError,
  type AssetId,
  PricesApi,
  type Valuation,
  type WalletId,
} from '../../api/generated';
import { BalancesStore } from '../../core/entries/balances-store';
import { EntriesStore } from '../../core/entries/entries-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import type { AmountAsset } from '../../core/format/amount';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';

/** A valuation asked for in an asset, or in the wallet's reporting currency. */
export type ValuationKey = AssetId | 'reporting';

export type ValuationEntry =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly valuation: Valuation }
  /** The wallet has no reporting currency. */
  | { readonly status: 'none' }
  | { readonly status: 'failed'; readonly failure: ApiFailure<ApiError> };

/** What a card reads: the data its dashboard shares. */
export type DataPart = 'assets' | 'accounts' | 'balances';
export type DataStatus = 'loading' | 'failed' | 'ready';

/**
 * The wallet's data for the cards of «Головна»: accounts with their folders, balances and assets from their stores, and
 * one valuation per currency asked for, so ten cards do not repeat a request. A retry reloads only what failed.
 */
@Injectable({ providedIn: 'root' })
export class CardData {
  private readonly prices = inject(PricesApi);
  readonly lookups = inject(EntryLookups);
  readonly balances = inject(BalancesStore);
  readonly walletAssets = inject(WalletAssetsStore);
  private readonly written = inject(EntriesStore).written;

  private generation = 0;
  /** The newest request per key, so an older answer never replaces a newer one. */
  private readonly latest = new Map<ValuationKey, number>();
  private requests = 0;
  private readonly entries = signal<ReadonlyMap<ValuationKey, ValuationEntry>>(new Map());

  /** The accounts tree of the wallet. */
  readonly tree = computed(() => this.lookups.trees().Accounts);

  constructor() {
    let seen = this.written();
    effect(() => {
      const written = this.written();
      untracked(() => {
        if (written === seen) return;
        seen = written;
        // The valuations asked for are asked again; cards keep showing the old figures until the answers come.
        for (const key of this.entries().keys()) void this.fetch(key);
      });
    });
  }

  /** Starts over for `wallet`: the stores load, the valuations are asked for again when a card needs them. */
  enter(wallet: WalletId | null): void {
    this.generation++;
    this.latest.clear();
    this.entries.set(new Map());
    this.lookups.enter(wallet);
    this.balances.enter(wallet);
    this.walletAssets.enter(wallet);
  }

  valuation(key: ValuationKey): ValuationEntry | undefined {
    return this.entries().get(key);
  }

  /** Asks for the valuation unless it is asked for already. */
  ensure(key: ValuationKey): void {
    if (this.entries().has(key)) return;
    void this.fetch(key);
  }

  status(parts: readonly DataPart[]): DataStatus {
    const all = parts.map((p) =>
      p === 'assets'
        ? this.walletAssets.status()
        : p === 'accounts'
          ? this.lookups.status()
          : this.balances.status(),
    );
    return all.includes('failed') ? 'failed' : all.includes('loading') ? 'loading' : 'ready';
  }

  /** Loads again what failed. */
  retry(): void {
    if (this.walletAssets.status() === 'failed') void this.walletAssets.load();
    if (this.lookups.status() === 'failed') void this.lookups.load();
    if (this.balances.status() === 'failed') void this.balances.load();
    for (const [key, entry] of this.entries()) if (entry.status === 'failed') void this.fetch(key);
  }

  /** How an amount of an asset is written; an asset the wallet does not know shows its id. */
  assetOf(id: AssetId): AmountAsset {
    return this.lookups.assetOf(id);
  }

  /** The position of an asset in the wallet's order. */
  rankOf(id: AssetId): number {
    const i = this.walletAssets.list().findIndex((w) => w.asset.id === id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  }

  private set(key: ValuationKey, entry: ValuationEntry): void {
    this.entries.update((m) => new Map(m).set(key, entry));
  }

  private async fetch(key: ValuationKey): Promise<void> {
    const generation = this.generation;
    const requestNo = ++this.requests;
    this.latest.set(key, requestNo);
    if (this.entries().get(key)?.status !== 'ready') this.set(key, { status: 'loading' });
    const r = await request(this.prices.getValuation(key === 'reporting' ? {} : { in: key }));
    if (generation !== this.generation || this.latest.get(key) !== requestNo) return;
    if (r.ok) this.set(key, { status: 'ready', valuation: r.value });
    else if (r.failure.kind === 'api' && r.failure.body.error === 'ValuationAssetRequired')
      this.set(key, { status: 'none' });
    else this.set(key, { status: 'failed', failure: r.failure });
  }
}
