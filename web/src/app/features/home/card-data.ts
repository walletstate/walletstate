import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import {
  AnalyticsApi,
  type ApiError,
  type AssetId,
  type CategoryTotals,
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
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';

/** A valuation asked for in an asset, or in the wallet's reporting currency. */
export type ValuationKey = AssetId | 'reporting';

export type ValuationEntry =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly valuation: Valuation }
  /** The wallet has no reporting currency. */
  | { readonly status: 'none' }
  | { readonly status: 'failed'; readonly failure: ApiFailure<ApiError> };

/** The query of the totals endpoint: a ledger filter with its period as the card saved it, and a comparison. */
export type TotalsQuery = Parameters<AnalyticsApi['getCategoryTotals']>[0];

export type TotalsEntry =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly totals: CategoryTotals }
  | { readonly status: 'failed'; readonly failure: ApiFailure<ApiError> };

/** What a card asks the shared data for: a valuation, or the totals of a ledger filter. */
export type Need =
  | { readonly kind: 'valuation'; readonly key: ValuationKey }
  | { readonly kind: 'totals'; readonly query: TotalsQuery };

const totalsKey = (query: TotalsQuery): string => JSON.stringify(query);

/** What a card reads: the data its dashboard shares. */
export type DataPart = 'assets' | 'accounts' | 'balances' | 'ledger';
export type DataStatus = 'loading' | 'failed' | 'ready';

/**
 * The wallet's data for the cards of «Головна»: accounts with their folders, balances and assets from their stores, one
 * valuation per currency and one answer per ledger filter asked for, so ten cards do not repeat a request. The lookups
 * of the ledger filter load only once a card or the editor needs a filter. A retry reloads only what failed.
 */
@Injectable({ providedIn: 'root' })
export class CardData {
  private readonly prices = inject(PricesApi);
  readonly lookups = inject(EntryLookups);
  readonly balances = inject(BalancesStore);
  readonly walletAssets = inject(WalletAssetsStore);
  readonly ledger = inject(LedgerLookups);
  private readonly analytics = inject(AnalyticsApi);
  private readonly written = inject(EntriesStore).written;

  private generation = 0;
  private wallet: WalletId | null | undefined;
  private ledgerFor: WalletId | null | undefined;
  /** The newest request per key, so an older answer never replaces a newer one. */
  private readonly latest = new Map<string, number>();
  private requests = 0;
  private readonly entries = signal<ReadonlyMap<ValuationKey, ValuationEntry>>(new Map());
  private readonly answers = signal<ReadonlyMap<string, TotalsEntry>>(new Map());
  private readonly queries = new Map<string, TotalsQuery>();
  /** How many cards on screen (the editor's preview among them) show each answer. */
  private readonly watchers = new Map<string, number>();
  /** The unknown categories and assets the lookups were last reloaded for: once for each set, never in a loop. */
  private reloadedFor = '';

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
        for (const key of [...this.answers().keys()]) {
          if (this.watched(key)) void this.fetchTotals(key);
          else this.drop([key]);
        }
      });
    });
    effect(() => {
      const unknown = this.unknown();
      if (unknown === '') this.reloadedFor = '';
      else if (unknown !== this.reloadedFor) {
        this.reloadedFor = unknown;
        untracked(() => {
          void this.lookups.reload();
          void this.walletAssets.reload();
          void this.ledger.reload();
        });
      }
    });
  }

  /** The categories and assets of the answers that the loaded lookups do not know, as a key; empty when all are known. */
  private readonly unknown = computed(() => {
    if (this.lookups.status() !== 'ready' || this.walletAssets.status() !== 'ready') return '';
    const accounts = this.lookups.index();
    const missing = new Set<string>();
    for (const entry of this.answers().values()) {
      if (entry.status !== 'ready') continue;
      for (const row of entry.totals.rows) {
        if (!accounts.has(row.category)) missing.add(`c${row.category}`);
        if (!this.walletAssets.of(row.asset)) missing.add(`a${row.asset}`);
      }
    }
    return [...missing].sort().join(',');
  });

  private watched(key: string): boolean {
    return (this.watchers.get(key) ?? 0) > 0;
  }

  private drop(keys: readonly string[]): void {
    for (const key of keys) {
      this.queries.delete(key);
      this.latest.delete(`t:${key}`);
    }
    this.answers.update((m) => new Map([...m].filter(([key]) => !keys.includes(key))));
  }

  /** Starts over for `wallet`: the stores load, the valuations are asked for again when a card needs them. */
  enter(wallet: WalletId | null): void {
    this.generation++;
    this.latest.clear();
    this.entries.set(new Map());
    this.answers.set(new Map());
    this.queries.clear();
    this.reloadedFor = '';
    this.wallet = wallet;
    this.ledgerFor = undefined;
    this.lookups.enter(wallet);
    this.balances.enter(wallet);
    this.walletAssets.enter(wallet);
  }

  valuation(key: ValuationKey): ValuationEntry | undefined {
    return this.entries().get(key);
  }

  totals(query: TotalsQuery): TotalsEntry | undefined {
    return this.answers().get(totalsKey(query));
  }

  /**
   * Asks for what a card needs unless it is asked for already, and returns the call that says the card no longer shows
   * it. Answers nobody shows are not asked for again after a write; they are dropped, so showing them again asks anew.
   */
  ensure(need: Need): () => void {
    if (need.kind === 'valuation') {
      if (!this.entries().has(need.key)) void this.fetch(need.key);
      return () => undefined;
    }
    this.ensureLedger();
    const key = totalsKey(need.query);
    this.watchers.set(key, (this.watchers.get(key) ?? 0) + 1);
    if (!this.answers().has(key)) {
      this.queries.set(key, need.query);
      void this.fetchTotals(key);
    }
    return () => this.watchers.set(key, Math.max(0, (this.watchers.get(key) ?? 0) - 1));
  }

  /** Enters the lookups of the ledger filter, once for the wallet. */
  ensureLedger(): void {
    if (this.ledgerFor === this.wallet) return;
    this.ledgerFor = this.wallet;
    this.ledger.enter(this.wallet ?? null);
  }

  status(parts: readonly DataPart[]): DataStatus {
    const all = parts.map((p) =>
      p === 'assets'
        ? this.walletAssets.status()
        : p === 'accounts'
          ? this.lookups.status()
          : p === 'ledger'
            ? this.ledger.status()
            : this.balances.status(),
    );
    return all.includes('failed') ? 'failed' : all.includes('loading') ? 'loading' : 'ready';
  }

  /** Loads again what failed. */
  retry(): void {
    if (this.walletAssets.status() === 'failed') void this.walletAssets.load();
    if (this.lookups.status() === 'failed') void this.lookups.load();
    if (this.balances.status() === 'failed') void this.balances.load();
    if (this.ledger.status() === 'failed') void this.ledger.reload();
    for (const [key, entry] of this.entries()) if (entry.status === 'failed') void this.fetch(key);
    for (const [key, entry] of this.answers())
      if (entry.status === 'failed' && this.watched(key)) void this.fetchTotals(key);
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
    this.latest.set(`v:${key}`, requestNo);
    if (this.entries().get(key)?.status !== 'ready') this.set(key, { status: 'loading' });
    const r = await request(this.prices.getValuation(key === 'reporting' ? {} : { in: key }));
    if (generation !== this.generation || this.latest.get(`v:${key}`) !== requestNo) return;
    if (r.ok) this.set(key, { status: 'ready', valuation: r.value });
    else if (r.failure.kind === 'api' && r.failure.body.error === 'ValuationAssetRequired')
      this.set(key, { status: 'none' });
    else this.set(key, { status: 'failed', failure: r.failure });
  }

  private setTotals(key: string, entry: TotalsEntry): void {
    this.answers.update((m) => new Map(m).set(key, entry));
  }

  private async fetchTotals(key: string): Promise<void> {
    const query = this.queries.get(key);
    if (!query) return;
    const generation = this.generation;
    const requestNo = ++this.requests;
    this.latest.set(`t:${key}`, requestNo);
    if (this.answers().get(key)?.status !== 'ready') this.setTotals(key, { status: 'loading' });
    const r = await request(this.analytics.getCategoryTotals(query));
    if (generation !== this.generation || this.latest.get(`t:${key}`) !== requestNo) return;
    if (!this.queries.has(key)) return;
    this.setTotals(
      key,
      r.ok ? { status: 'ready', totals: r.value } : { status: 'failed', failure: r.failure },
    );
  }
}
