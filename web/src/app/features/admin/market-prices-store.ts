import { Injectable, computed, inject, signal } from '@angular/core';

import {
  AdminApi,
  type ApiError,
  type AssetView,
  type CreateMarketPriceError,
  type DeleteMarketPriceError,
  type PriceBody,
  type PriceId,
  type PriceView,
  type UpdateMarketPriceError,
} from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { type ApiResult, request } from '../../core/http/api-result';
import { Wallets } from '../../core/wallet/wallets';
import { type PriceFilter, priceQuery } from './market-prices-filter';

export type MarketPricesStatus = 'loading' | 'ready' | 'failed';

export const MarketPricesPageSize = 50;

/**
 * The market prices of all global assets, newest first and page by page, narrowed by a filter, with the writes of
 * the administrator. One store per page (`providers: [MarketPricesStore]`); a write loads the first page again with
 * the same filter. The global assets (archived ones too) are loaded once: the filter's choices and the names of rows.
 */
@Injectable()
export class MarketPricesStore {
  private readonly api = inject(AdminApi);
  private readonly zone = inject(Wallets).zone;
  private generation = 0;
  private filter: PriceFilter | null = null;

  readonly items = signal<readonly PriceView[]>([]);
  readonly next = signal<string | null>(null);
  readonly status = signal<MarketPricesStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMore = signal(false);

  /** Every global asset, archived ones included. */
  readonly assets = signal<readonly AssetView[]>([]);
  readonly assetsStatus = signal<MarketPricesStatus>('loading');
  readonly assetsFailure = signal<ApiFailure<ApiError> | null>(null);
  private readonly byId = computed(() => new Map(this.assets().map((a) => [a.id as string, a])));

  /** A global asset by id; `undefined` until the assets are loaded, or when it is none. */
  asset(id: string): AssetView | undefined {
    return this.byId().get(id);
  }

  async loadAssets(): Promise<void> {
    this.assetsStatus.set('loading');
    const found: AssetView[] = [];
    let cursor: string | undefined;
    do {
      const r = await request(
        this.api.listGlobalAssets({ includeRetired: true, ...(cursor ? { cursor } : {}) }),
      );
      if (!r.ok) {
        this.assetsFailure.set(r.failure);
        this.assetsStatus.set('failed');
        return;
      }
      found.push(...r.value.items);
      cursor = r.value.next ?? undefined;
    } while (cursor);
    this.assets.set(found);
    this.assetsFailure.set(null);
    this.assetsStatus.set('ready');
  }

  /** The first page of the prices a filter selects; the list on screen stays while it loads, unless `clear` is set. */
  async open(filter: PriceFilter, clear = true): Promise<void> {
    this.filter = filter;
    if (clear) {
      this.items.set([]);
      this.next.set(null);
      this.status.set('loading');
    }
    await this.reload();
  }

  /** The first page again with the filter of the last `open`. */
  async reload(): Promise<void> {
    const filter = this.filter;
    if (!filter) return;
    const generation = ++this.generation;
    this.loadingMore.set(false);
    const r = await request(this.api.listMarketPrices(this.query(filter, null)));
    if (generation !== this.generation) return;
    if (r.ok) {
      this.items.set(r.value.items);
      this.next.set(r.value.next ?? null);
      this.failure.set(null);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** The page after the last one; returns what failed, if anything. */
  async more(): Promise<ApiFailure<ApiError> | null> {
    const filter = this.filter;
    const cursor = this.next();
    if (!filter || !cursor || this.loadingMore()) return null;
    const generation = this.generation;
    this.loadingMore.set(true);
    const r = await request(this.api.listMarketPrices(this.query(filter, cursor)));
    if (generation !== this.generation) return null;
    this.loadingMore.set(false);
    if (!r.ok) return r.failure;
    this.items.update((l) => [...l, ...r.value.items]);
    this.next.set(r.value.next ?? null);
    return null;
  }

  async create(body: PriceBody): Promise<ApiResult<PriceView, CreateMarketPriceError>> {
    return this.done(await request(this.api.createMarketPrice(body)));
  }

  async update(
    id: PriceId,
    body: PriceBody,
  ): Promise<ApiResult<PriceView, UpdateMarketPriceError>> {
    return this.done(await request(this.api.updateMarketPrice(id, body)));
  }

  async remove(id: PriceId): Promise<ApiResult<void, DeleteMarketPriceError>> {
    return this.done(await request(this.api.deleteMarketPrice(id)));
  }

  private query(filter: PriceFilter, cursor: string | null) {
    return {
      ...priceQuery(filter, this.zone()),
      limit: MarketPricesPageSize,
      ...(cursor ? { cursor } : {}),
    };
  }

  /** A write that worked, or a 404 that shows the list is out of date, loads the first page again. */
  private async done<T, E extends ApiError>(r: ApiResult<T, E>): Promise<ApiResult<T, E>> {
    const stale = !r.ok && r.failure.kind === 'api' && r.failure.status === 404;
    if (r.ok || stale) await this.reload();
    return r;
  }
}
