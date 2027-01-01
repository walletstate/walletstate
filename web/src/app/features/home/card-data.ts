import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import {
  AnalyticsApi,
  type ApiError,
  type AssetId,
  type CategoryTotals,
  EntriesApi,
  type EntryView,
  type IncomeExpensesSeries,
  type NetWorthSeries,
  type PlacementTotals,
  PricesApi,
  type SubjectTotals,
  UnsortedApi,
  type UnsortedSummary,
  type Valuation,
  type WalletId,
} from '../../api/generated';
import { BalancesStore } from '../../core/entries/balances-store';
import { DepositsStore } from '../../core/deposits/deposits-store';
import { EntriesStore } from '../../core/entries/entries-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import type { AmountAsset } from '../../core/format/amount';
import { HoldingsStore } from '../../core/holdings/holdings-store';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import { SubjectsStore } from '../../core/subjects/subjects-store';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { type Answer, Answers } from './card-answers';

/** A valuation asked for in an asset, or in the wallet's reporting currency, by all prices or by market ones. */
export interface ValuationKey {
  readonly currency: AssetId | 'reporting';
  readonly market: boolean;
}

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

/** The query of the entries endpoint: a ledger filter as the card saved it. */
export type EntriesQuery = NonNullable<Parameters<EntriesApi['listEntries']>[0]>;

/** The entries a card asks for: those of a filter, as many as it shows and one more to know whether there are others. */
export interface EntriesAsk {
  readonly query: EntriesQuery;
  readonly limit: number;
}

export interface EntriesAnswer {
  readonly items: readonly EntryView[];
  readonly more: boolean;
}

/** The query of the net worth series: the period and accounts, the step and the currency (`in`) as the card saved them. */
export type NetWorthQuery = NonNullable<Parameters<AnalyticsApi['getNetWorth']>[0]>;

/** The query of the income and expenses series: a ledger filter, the step and the currency (`in`). */
export type FlowsQuery = NonNullable<Parameters<AnalyticsApi['getIncomeExpenses']>[0]>;

/**
 * What a card asks the shared data for: a valuation, the totals or the newest entries of a ledger filter, the series of
 * net worth or of income and expenses, the queue's summary or the deposits and holdings.
 */
export type Need =
  | { readonly kind: 'valuation'; readonly key: ValuationKey }
  | { readonly kind: 'totals'; readonly query: TotalsQuery }
  | { readonly kind: 'netWorth'; readonly query: NetWorthQuery }
  | { readonly kind: 'flows'; readonly query: FlowsQuery }
  | { readonly kind: 'placements'; readonly query: TotalsQuery }
  | { readonly kind: 'subjectTotals'; readonly query: TotalsQuery }
  /** Only the names the filter is told with. */
  | { readonly kind: 'ledger' }
  | ({ readonly kind: 'entries' } & EntriesAsk)
  | { readonly kind: 'unsorted' }
  | { readonly kind: 'payments' };

const valuationId = (key: ValuationKey): string => `${key.currency}${key.market ? ':market' : ''}`;
const totalsKey = (query: TotalsQuery): string => JSON.stringify(query);
const entriesKey = (ask: EntriesAsk): string => JSON.stringify(ask);
const queryKey = (query: object): string => JSON.stringify(query);

const assetsOf = (point: {
  readonly unconverted: readonly { readonly asset: AssetId }[];
  readonly ownPriced?: readonly AssetId[];
}) => [...point.unconverted.map((u) => u.asset), ...(point.ownPriced ?? [])];

/** What a card reads: the data its dashboard shares. */
export type DataPart = 'assets' | 'accounts' | 'balances' | 'ledger' | 'deposits' | 'holdings';
export type DataStatus = 'loading' | 'failed' | 'ready';

/**
 * The wallet's data for the cards of «Головна»: accounts with their folders, balances and assets from their stores, one
 * valuation per currency and price source and one answer per ledger filter asked for, so ten cards do not repeat a request. The lookups
 * of the ledger filter load only once a card or the editor needs a filter. A retry reloads only what failed.
 */
@Injectable({ providedIn: 'root' })
export class CardData {
  private readonly prices = inject(PricesApi);
  readonly lookups = inject(EntryLookups);
  readonly balances = inject(BalancesStore);
  readonly walletAssets = inject(WalletAssetsStore);
  readonly ledger = inject(LedgerLookups);
  private readonly subjects = inject(SubjectsStore);
  readonly deposits = inject(DepositsStore);
  readonly holdings = inject(HoldingsStore);
  private readonly analytics = inject(AnalyticsApi);
  private readonly entriesApi = inject(EntriesApi);
  private readonly unsortedApi = inject(UnsortedApi);
  private readonly written = inject(EntriesStore).written;
  private readonly wallets = inject(Wallets);

  private generation = 0;
  private wallet: WalletId | null | undefined;
  private ledgerFor: WalletId | null | undefined;
  private paymentsFor: WalletId | null | undefined;
  /** The newest request per key, so an older answer never replaces a newer one. */
  private readonly latest = new Map<string, number>();
  private requests = 0;
  private readonly entries = signal<ReadonlyMap<string, ValuationEntry>>(new Map());
  private readonly asked = new Map<string, ValuationKey>();
  private readonly answers = signal<ReadonlyMap<string, TotalsEntry>>(new Map());
  private readonly queries = new Map<string, TotalsQuery>();
  /** How many cards on screen (the editor's preview among them) show each answer. */
  private readonly watchers = new Map<string, number>();
  private readonly newest = new Answers<EntriesAsk, EntriesAnswer>(async (ask) => {
    const r = await request(this.entriesApi.listEntries({ ...ask.query, limit: ask.limit + 1 }));
    return r.ok
      ? {
          ok: true,
          value: {
            items: r.value.items.slice(0, ask.limit),
            more: r.value.items.length > ask.limit,
          },
        }
      : r;
  });
  private readonly queue = new Answers<null, UnsortedSummary>(() =>
    request(this.unsortedApi.getUnsortedSummary()),
  );
  /** The series of the chart cards, one answer per question; `show` is not part of a question. */
  private readonly netWorthSeries = new Answers<NetWorthQuery, NetWorthSeries>((query) =>
    request(this.analytics.getNetWorth(query)),
  );
  private readonly flowSeries = new Answers<FlowsQuery, IncomeExpensesSeries>((query) =>
    request(this.analytics.getIncomeExpenses(query)),
  );
  /** What was put into assets and on deposits, asked beside the totals of the same filter. */
  private readonly placed = new Answers<TotalsQuery, PlacementTotals>((query) =>
    request(this.analytics.getPlacementTotals(query)),
  );
  private readonly bySubject = new Answers<TotalsQuery, SubjectTotals>((query) =>
    request(this.analytics.getSubjectTotals(query)),
  );
  /** The unknown categories, assets and subjects the lookups were last reloaded for: once for each set, never in a loop. */
  private reloadedFor = '';

  /** The zone the wallet's dates are shown in. */
  readonly zone = this.wallets.zone;

  /** The wallet's reporting currency, when it has one. */
  readonly reporting = this.wallets.displayAsset;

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
        for (const key of this.asked.values()) void this.fetch(key);
        for (const key of [...this.answers().keys()]) {
          if (this.watched(key)) void this.fetchTotals(key);
          else this.drop([key]);
        }
        this.newest.refresh();
        this.queue.refresh();
        this.netWorthSeries.refresh();
        this.flowSeries.refresh();
        this.placed.refresh();
        this.bySubject.refresh();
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
          // The ledger lookups load their folders, not the subjects.
          if (/(^|,)s/.test(unknown)) void this.subjects.reload();
        });
      }
    });
  }

  /** The categories, assets and subjects of the answers that the loaded lookups do not know, as a key; empty when all are known. */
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
    for (const answer of this.placed.values())
      for (const r of answer.rows) {
        if (r.deposit && !accounts.has(r.deposit)) missing.add(`c${r.deposit}`);
        for (const asset of [r.asset, ...(r.placed ? [r.placed] : [])])
          if (!this.walletAssets.of(asset)) missing.add(`a${asset}`);
      }
    // The server expands subject folders as they are now, so a subject not loaded here would be counted wrongly.
    const subjects = this.ledger.status() === 'ready' ? this.subjects.index() : null;
    for (const answer of this.bySubject.values())
      for (const r of answer.rows) {
        if (!this.walletAssets.of(r.asset)) missing.add(`a${r.asset}`);
        if (r.subject && subjects && !subjects.has(r.subject)) missing.add(`s${r.subject}`);
      }
    for (const answer of this.newest.values())
      for (const e of answer.items)
        for (const p of e.postings) {
          if (!accounts.has(p.account)) missing.add(`c${p.account}`);
          if (!this.walletAssets.of(p.asset)) missing.add(`a${p.asset}`);
        }
    for (const summary of this.queue.values())
      for (const b of summary.balances)
        if (!this.walletAssets.of(b.asset)) missing.add(`a${b.asset}`);
    const valuations = [...this.entries().values()].flatMap((e) =>
      e.status === 'ready' ? [e.valuation, ...e.valuation.accounts] : [],
    );
    const lacking = [
      ...valuations.flatMap(assetsOf),
      ...valuations.flatMap((v) => ('assets' in v ? v.assets.map((a) => a.asset) : [])),
      ...this.netWorthSeries.values().flatMap((s) => [s.asset, ...s.points.flatMap(assetsOf)]),
      ...this.flowSeries.values().flatMap((s) => [s.asset, ...s.points.flatMap(assetsOf)]),
    ];
    for (const asset of lacking) if (!this.walletAssets.of(asset)) missing.add(`a${asset}`);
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
    this.asked.clear();
    this.answers.set(new Map());
    this.queries.clear();
    this.newest.clear();
    this.queue.clear();
    this.netWorthSeries.clear();
    this.flowSeries.clear();
    this.placed.clear();
    this.bySubject.clear();
    this.reloadedFor = '';
    this.wallet = wallet;
    this.ledgerFor = undefined;
    this.paymentsFor = undefined;
    this.lookups.enter(wallet);
    this.balances.enter(wallet);
    this.walletAssets.enter(wallet);
  }

  valuation(key: ValuationKey): ValuationEntry | undefined {
    return this.entries().get(valuationId(key));
  }

  totals(query: TotalsQuery): TotalsEntry | undefined {
    return this.answers().get(totalsKey(query));
  }

  placements(query: TotalsQuery): Answer<PlacementTotals> | undefined {
    return this.placed.get(totalsKey(query));
  }

  subjectTotals(query: TotalsQuery): Answer<SubjectTotals> | undefined {
    return this.bySubject.get(totalsKey(query));
  }

  newestEntries(ask: EntriesAsk): Answer<EntriesAnswer> | undefined {
    return this.newest.get(entriesKey(ask));
  }

  /** The net worth series asked for, or undefined while nobody has asked. */
  netWorthOf(query: NetWorthQuery): Answer<NetWorthSeries> | undefined {
    return this.netWorthSeries.get(queryKey(query));
  }

  flowsOf(query: FlowsQuery): Answer<IncomeExpensesSeries> | undefined {
    return this.flowSeries.get(queryKey(query));
  }

  /** The summary of the unsorted queue. */
  unsorted(): Answer<UnsortedSummary> | undefined {
    return this.queue.get('summary');
  }

  /**
   * Asks for what a card needs unless it is asked for already, and returns the call that says the card no longer shows
   * it. Answers nobody shows are not asked for again after a write; they are dropped, so showing them again asks anew.
   */
  ensure(need: Need): () => void {
    if (need.kind === 'valuation') {
      if (!this.entries().has(valuationId(need.key))) void this.fetch(need.key);
      return () => undefined;
    }
    if (need.kind === 'entries') {
      this.ensureLedger();
      const ask: EntriesAsk = { query: need.query, limit: need.limit };
      return this.newest.watch(entriesKey(ask), ask);
    }
    if (need.kind === 'unsorted') return this.queue.watch('summary', null);
    if (need.kind === 'netWorth') {
      this.ensureLedger();
      return this.netWorthSeries.watch(queryKey(need.query), need.query);
    }
    if (need.kind === 'flows') {
      this.ensureLedger();
      return this.flowSeries.watch(queryKey(need.query), need.query);
    }
    if (need.kind === 'ledger') {
      this.ensureLedger();
      return () => undefined;
    }
    if (need.kind === 'placements') {
      this.ensureLedger();
      return this.placed.watch(totalsKey(need.query), need.query);
    }
    if (need.kind === 'subjectTotals') {
      this.ensureLedger();
      return this.bySubject.watch(totalsKey(need.query), need.query);
    }
    if (need.kind === 'payments') {
      this.ensureLedger();
      this.ensurePayments();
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
    // Subjects kept from another screen may have moved since: they load again, as in the entry dialog.
    if (untracked(this.subjects.status) === 'ready') void this.subjects.reload();
  }

  /** Enters the deposits and the holdings, once for the wallet; they load again after every write. */
  private ensurePayments(): void {
    if (this.paymentsFor === this.wallet) return;
    this.paymentsFor = this.wallet;
    this.deposits.enter(this.wallet ?? null);
    this.holdings.enter(this.wallet ?? null);
  }

  status(parts: readonly DataPart[]): DataStatus {
    const all = parts.map((p) =>
      p === 'assets'
        ? this.walletAssets.status()
        : p === 'accounts'
          ? this.lookups.status()
          : p === 'ledger'
            ? this.ledger.status()
            : p === 'deposits'
              ? this.deposits.status()
              : p === 'holdings'
                ? this.holdings.status()
                : this.balances.status(),
    );
    return all.includes('failed') ? 'failed' : all.includes('loading') ? 'loading' : 'ready';
  }

  /** Loads again what failed. */
  retry(): void {
    if (this.walletAssets.status() === 'failed') void this.walletAssets.load();
    if (this.lookups.status() === 'failed') void this.lookups.load();
    if (this.balances.status() === 'failed') void this.balances.load();
    if (this.ledger.status() === 'failed') void this.ledger.retry();
    if (this.paymentsFor !== undefined) {
      if (this.deposits.failure()) void this.deposits.load();
      if (this.holdings.failure()) void this.holdings.load();
    }
    this.newest.retry();
    this.queue.retry();
    this.netWorthSeries.retry();
    this.flowSeries.retry();
    this.placed.retry();
    this.bySubject.retry();
    for (const key of this.asked.values())
      if (this.valuation(key)?.status === 'failed') void this.fetch(key);
    for (const [key, entry] of this.answers())
      if (entry.status === 'failed' && this.watched(key)) void this.fetchTotals(key);
  }

  /** How an amount of an asset is written; an asset the wallet does not know shows its id. */
  assetOf(id: AssetId): AmountAsset {
    return this.lookups.assetOf(id);
  }

  /** What an asset is called in the wallet; one the wallet does not know shows its id. */
  nameOf(id: AssetId): string {
    const known = this.walletAssets.of(id);
    return known ? (known.displayName ?? known.asset.name) : id;
  }

  /** The position of an asset in the wallet's order. */
  rankOf(id: AssetId): number {
    const i = this.walletAssets.list().findIndex((w) => w.asset.id === id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  }

  private set(key: string, entry: ValuationEntry): void {
    this.entries.update((m) => new Map(m).set(key, entry));
  }

  private async fetch(key: ValuationKey): Promise<void> {
    const id = valuationId(key);
    this.asked.set(id, key);
    const generation = this.generation;
    const requestNo = ++this.requests;
    this.latest.set(`v:${id}`, requestNo);
    if (this.entries().get(id)?.status !== 'ready') this.set(id, { status: 'loading' });
    const r = await request(
      this.prices.getValuation({
        ...(key.currency === 'reporting' ? {} : { in: key.currency }),
        ...(key.market ? { prices: 'market' } : {}),
      }),
    );
    if (generation !== this.generation || this.latest.get(`v:${id}`) !== requestNo) return;
    if (r.ok) this.set(id, { status: 'ready', valuation: r.value });
    else if (r.failure.kind === 'api' && r.failure.body.error === 'ValuationAssetRequired')
      this.set(id, { status: 'none' });
    else this.set(id, { status: 'failed', failure: r.failure });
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
