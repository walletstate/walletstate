import { Injectable, inject, signal } from '@angular/core';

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
  type PriceView,
  type UpdateMarketPriceError,
  type UpdatePriceError,
} from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { type ApiResult, request } from '../http/api-result';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import type { PriceAsset } from './price-line';
import { ValuationStore } from './valuation-store';

/** Whose prices a card shows and writes: the wallet's manual ones, or the market ones (administrators). */
export type PricesScope = 'wallet' | 'market';

export type PricesStatus = 'loading' | 'ready' | 'failed';

export const PricesPageSize = 20;

const asPriceAsset = (a: AssetView): PriceAsset => ({
  id: a.id,
  type: a.type,
  ticker: a.ticker,
  symbol: a.symbol ?? null,
  scale: a.scale ?? null,
});

/**
 * The prices of one asset, newest first and page by page, with an optional filter by the other asset, and the
 * writes. One store per card (`providers: [PricesStore]`); a write loads the list again and refreshes the valuation.
 */
@Injectable()
export class PricesStore {
  private scope: PricesScope = 'wallet';
  private readonly wallet = inject(PricesApi);
  private readonly admin = inject(AdminApi);
  private readonly catalogue = inject(AssetsApi);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly valuation = inject(ValuationStore);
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
  /** The other assets seen in the list so far: the filter's choices. */
  readonly counters = signal<readonly AssetId[]>([]);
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
    this.scope = scope;
    this.asset.set(asset);
    this.counter.set(null);
    this.counters.set([]);
    this.items.set([]);
    this.asked = new Set();
    this.status.set('loading');
    await this.reload();
  }

  async filter(counter: AssetId | null): Promise<void> {
    this.counter.set(counter);
    this.status.set('loading');
    await this.reload();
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
      this.scope === 'market' ? this.admin.createMarketPrice(body) : this.wallet.createPrice(body);
    return this.done(await request(call));
  }

  async update(
    id: PriceId,
    body: PriceBody,
  ): Promise<ApiResult<PriceView, UpdatePriceError | UpdateMarketPriceError>> {
    const call: ApiCall<PriceView, UpdatePriceError | UpdateMarketPriceError> =
      this.scope === 'market'
        ? this.admin.updateMarketPrice(id, body)
        : this.wallet.updatePrice(id, body);
    return this.done(await request(call));
  }

  async remove(id: PriceId): Promise<ApiResult<void, DeletePriceError | DeleteMarketPriceError>> {
    const call: ApiCall<void, DeletePriceError | DeleteMarketPriceError> =
      this.scope === 'market' ? this.admin.deleteMarketPrice(id) : this.wallet.deletePrice(id);
    return this.done(await request(call));
  }

  private page(asset: AssetId, cursor: string | null) {
    const query = {
      asset,
      limit: PricesPageSize,
      ...(this.counter() ? { counter: this.counter() as string } : {}),
      ...(cursor ? { cursor } : {}),
    };
    return request(
      this.scope === 'market' ? this.admin.listMarketPrices(query) : this.wallet.listPrices(query),
    );
  }

  /** A write that worked, or a 404 that shows the list is out of date, loads the list and valuation again. */
  private async done<T, E extends ApiError>(r: ApiResult<T, E>): Promise<ApiResult<T, E>> {
    const stale = !r.ok && r.failure.kind === 'api' && r.failure.status === 404;
    if (r.ok || stale) {
      await Promise.all([this.reload(), this.scope === 'wallet' ? this.valuation.reload() : null]);
    }
    return r;
  }

  private see(asset: AssetId, prices: readonly PriceView[]): void {
    const others = prices.map((p) => (p.base === asset ? p.quote : p.base));
    this.counters.update((seen) => [...new Set([...seen, ...others])]);
    if (this.scope === 'wallet') void this.lookUp([asset, ...others]);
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
