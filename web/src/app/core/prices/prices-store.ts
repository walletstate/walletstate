import { Injectable, computed, inject, signal } from '@angular/core';

import {
  AdminApi,
  type ApiCall,
  type ApiError,
  type AssetId,
  type AssetView,
  AssetsApi,
  type CreateMarketPriceError,
  type CreatePriceError,
  type DeleteMarketPriceError,
  type DeletePriceError,
  PricesApi,
  type PriceBody,
  type PriceId,
  type PriceSource,
  type PriceView,
  type UpdateMarketPriceError,
  type UpdatePriceError,
} from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { type ApiResult, request } from '../http/api-result';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import type { ChartPeriod } from './price-chart-view';
import type { PriceAsset } from './price-line';
import { PriceSeriesStore } from './price-series-store';
import { ValuationStore } from './valuation-store';

/** Whose prices a card shows and writes: the wallet's manual ones, or the market ones (administrators). */
export type PricesScope = 'wallet' | 'market';

export type PricesStatus = 'loading' | 'ready' | 'failed';

export const PricesPageSize = 20;

const SourceOrder: readonly PriceSource[] = ['Market', 'Manual', 'Derived'];

const asPriceAsset = (a: AssetView): PriceAsset => ({
  id: a.id,
  type: a.type,
  ticker: a.ticker,
  symbol: a.symbol ?? null,
  scale: a.scale ?? null,
});

/**
 * The prices of one asset, newest first and page by page, with a filter by the other asset and by source, and the
 * writes. In a wallet the filters govern the chart's series too, and a write loads both again and refreshes the
 * valuation. One store per card (`providers: [PriceSeriesStore, PricesStore]`).
 */
@Injectable()
export class PricesStore {
  private readonly scope = signal<PricesScope>('wallet');
  private readonly wallet = inject(PricesApi);
  private readonly admin = inject(AdminApi);
  private readonly catalogue = inject(AssetsApi);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly valuation = inject(ValuationStore);
  private readonly series = inject(PriceSeriesStore);
  private generation = 0;
  private asked = new Set<AssetId>();

  readonly asset = signal<AssetId | null>(null);
  /** The other asset the list is narrowed to. */
  readonly counter = signal<AssetId | null>(null);
  readonly items = signal<readonly PriceView[]>([]);
  readonly next = signal<string | null>(null);
  readonly status = signal<PricesStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMore = signal(false);
  private readonly seen = signal<readonly AssetId[]>([]);
  /**
   * The filter's choices. In a wallet the series answer names every one; the rows seen stand in for it in
   * administration and while the series cannot be read.
   */
  readonly counters = computed<readonly AssetId[]>(() => {
    const answer = this.series.answer();
    const known = answer
      ? answer.counters
      : this.scope() === 'market' || this.series.status() === 'failed'
        ? this.seen()
        : [];
    const chosen = this.counter();
    return chosen && !known.includes(chosen) ? [...known, chosen] : known;
  });
  private readonly off = signal<ReadonlySet<PriceSource>>(new Set());
  /** The sources the asset has prices from. */
  readonly sources = computed<readonly PriceSource[]>(() => {
    const has = this.series.answer()?.sources ?? [];
    return SourceOrder.filter((s) => has.includes(s));
  });
  readonly on = computed(() => this.sources().filter((s) => !this.off().has(s)));
  readonly filtered = computed(
    () => this.on().length > 0 && this.on().length < this.sources().length,
  );
  /** What the lists are asked for: the sources on, null when every source counts. */
  private readonly chosen = computed(() => (this.filtered() ? this.on() : null));
  /** The choice the shown list was read with. */
  private listed: string | null = null;
  /** Assets named by prices that are not in the wallet's list, looked up once. */
  private readonly extra = signal<ReadonlyMap<AssetId, PriceAsset>>(new Map());

  /** Assets the page already knows (the administration page has the global ones). */
  provide(assets: readonly AssetView[]): void {
    this.extra.update(
      (m) => new Map([...m, ...assets.map((a) => [a.id, asPriceAsset(a)] as const)]),
    );
  }

  /** How an asset is written; a ticker placeholder until it is known. */
  describe(id: AssetId): PriceAsset {
    const own = this.walletAssets.of(id)?.asset;
    if (own) return asPriceAsset(own);
    return this.extra().get(id) ?? { id, ticker: '…' };
  }

  /** Shows the prices of another asset: loads the first page from scratch. */
  async open(asset: AssetId, scope: PricesScope): Promise<void> {
    this.scope.set(scope);
    this.asset.set(asset);
    this.counter.set(null);
    this.seen.set([]);
    this.off.set(new Set());
    this.series.reset();
    this.items.set([]);
    this.asked = new Set();
    this.status.set('loading');
    await this.refresh(true);
  }

  async filter(counter: AssetId | null): Promise<void> {
    this.counter.set(counter);
    this.status.set('loading');
    await this.refresh(true);
  }

  /** Turns a source on or off; the last one on stays on. */
  async toggle(source: PriceSource): Promise<void> {
    const on = this.on();
    if (on.length === 1 && on[0] === source) return;
    this.off.update((off) => {
      const next = new Set(off);
      if (!next.delete(source)) next.add(source);
      return next;
    });
    this.status.set('loading');
    await this.refresh(true);
  }

  async setPeriod(period: ChartPeriod): Promise<void> {
    if (this.series.period() === period) return;
    this.series.period.set(period);
    await this.loadChart(true);
    await this.agree();
  }

  async retryChart(): Promise<void> {
    await this.loadChart(true);
    await this.agree();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    await this.reload();
  }

  /** The first page again; the list stays while it loads. */
  async reload(): Promise<void> {
    const asset = this.asset();
    if (!asset) return;
    const generation = ++this.generation;
    this.loadingMore.set(false);
    this.listed = this.choice();
    const r = await this.page(asset, null);
    if (generation !== this.generation) return;
    if (r.ok) {
      this.items.set(r.value.items);
      this.next.set(r.value.next ?? null);
      this.failure.set(null);
      this.status.set('ready');
      this.see(asset, r.value.items);
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** The page after the last one; returns what failed, if anything. */
  async more(): Promise<ApiFailure<ApiError> | null> {
    const asset = this.asset();
    const cursor = this.next();
    if (!asset || !cursor || this.loadingMore()) return null;
    const generation = this.generation;
    this.loadingMore.set(true);
    const r = await this.page(asset, cursor);
    if (generation !== this.generation) return null;
    this.loadingMore.set(false);
    if (!r.ok) return r.failure;
    this.items.update((l) => [...l, ...r.value.items]);
    this.next.set(r.value.next ?? null);
    this.see(asset, r.value.items);
    return null;
  }

  async create(
    body: PriceBody,
  ): Promise<ApiResult<PriceView, CreatePriceError | CreateMarketPriceError>> {
    const call: ApiCall<PriceView, CreatePriceError | CreateMarketPriceError> =
      this.scope() === 'market'
        ? this.admin.createMarketPrice(body)
        : this.wallet.createPrice(body);
    const r = await request(call);
    if (r.ok) {
      this.off.update((off) => new Set([...off].filter((s) => s !== 'Manual')));
    }
    return this.done(r);
  }

  async update(
    id: PriceId,
    body: PriceBody,
  ): Promise<ApiResult<PriceView, UpdatePriceError | UpdateMarketPriceError>> {
    const call: ApiCall<PriceView, UpdatePriceError | UpdateMarketPriceError> =
      this.scope() === 'market'
        ? this.admin.updateMarketPrice(id, body)
        : this.wallet.updatePrice(id, body);
    return this.done(await request(call));
  }

  async remove(id: PriceId): Promise<ApiResult<void, DeletePriceError | DeleteMarketPriceError>> {
    const call: ApiCall<void, DeletePriceError | DeleteMarketPriceError> =
      this.scope() === 'market' ? this.admin.deleteMarketPrice(id) : this.wallet.deletePrice(id);
    return this.done(await request(call));
  }

  private page(asset: AssetId, cursor: string | null) {
    const query = {
      asset,
      limit: PricesPageSize,
      ...(this.counter() ? { counter: this.counter() as string } : {}),
      ...(cursor ? { cursor } : {}),
      ...(this.chosen() ? { source: this.chosen() as PriceSource[] } : {}),
    };
    return request(
      this.scope() === 'market'
        ? this.admin.listMarketPrices(query)
        : this.wallet.listPrices(query),
    );
  }

  /** A write that worked, or a 404 that shows the list is out of date, loads the list and valuation again. */
  private async done<T, E extends ApiError>(r: ApiResult<T, E>): Promise<ApiResult<T, E>> {
    const stale = !r.ok && r.failure.kind === 'api' && r.failure.status === 404;
    if (r.ok || stale) {
      await Promise.all([
        this.refresh(false),
        this.scope() === 'wallet' ? this.valuation.reload() : null,
      ]);
    }
    return r;
  }

  /** The first page of the list and the series again. */
  private async refresh(fresh: boolean): Promise<void> {
    await Promise.all([this.reload(), this.loadChart(fresh)]);
    await this.agree();
  }

  private choice(): string {
    return this.chosen()?.join() ?? '';
  }

  /** An answer may bring a source that is new or take one away: what is shown is then read again by the choice as it is now. */
  private async agree(): Promise<void> {
    if (this.scope() === 'market') return;
    this.reconcile();
    if (this.choice() !== this.listed) await Promise.all([this.reload(), this.loadChart(false)]);
  }

  private async loadChart(fresh: boolean): Promise<void> {
    const asset = this.asset();
    if (!asset || this.scope() === 'market') return;
    await this.series.load({ asset, counter: this.counter(), sources: this.chosen() }, fresh);
    const answer = this.series.answer();
    if (answer) void this.lookUp([asset, ...answer.counters]);
  }

  /**
   * A choice that no longer leaves anything to choose (one source left, or none of those on) is dropped, so a source
   * that comes back is on.
   */
  private reconcile(): void {
    const sources = this.sources();
    if (!this.series.answer() || this.off().size === 0) return;
    if (sources.length >= 2 && this.on().length > 0) return;
    this.off.set(new Set());
  }

  private see(asset: AssetId, prices: readonly PriceView[]): void {
    const others = prices.map((p) => (p.base === asset ? p.quote : p.base));
    this.seen.update((seen) => [...new Set([...seen, ...others])]);
    if (this.scope() === 'wallet') void this.lookUp([asset, ...others]);
  }

  private async lookUp(ids: readonly AssetId[]): Promise<void> {
    for (const id of new Set(ids)) {
      if (this.asked.has(id) || this.walletAssets.of(id) || this.extra().has(id)) continue;
      this.asked.add(id);
      const r = await request(this.catalogue.getAsset(id));
      if (r.ok) this.provide([r.value]);
    }
  }
}
