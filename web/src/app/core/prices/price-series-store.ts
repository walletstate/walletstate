import { Injectable, inject, signal } from '@angular/core';

import {
  type ApiError,
  type AssetId,
  PricesApi,
  type PriceSeriesView,
  type PriceSource,
} from '../../api/generated';
import { dayKey } from '../entries/entry-time';
import type { ApiFailure } from '../http/api-failure';
import { request } from '../http/api-result';
import { Wallets } from '../wallet/wallets';
import { type ChartPeriod, periodStart } from './price-chart-view';

export interface SeriesQuery {
  readonly asset: AssetId;
  readonly counter: AssetId | null;
  /** The sources chosen; null when every source counts. */
  readonly sources: readonly PriceSource[] | null;
}

/**
 * The price series of the card's chart. It loads and fails apart from the list; an answer that a later request has
 * overtaken is dropped.
 */
@Injectable()
export class PriceSeriesStore {
  private readonly api = inject(PricesApi);
  private readonly wallets = inject(Wallets);
  private generation = 0;

  readonly period = signal<ChartPeriod>('12m');
  readonly answer = signal<PriceSeriesView | null>(null);
  /** The other asset the answer was asked for; null when it was left to the server. */
  readonly answered = signal<AssetId | null>(null);
  readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  reset(): void {
    this.generation++;
    this.period.set('12m');
    this.answer.set(null);
    this.status.set('loading');
  }

  /** `fresh` drops the drawn line while loading; else it stays until the answer comes. */
  async load(query: SeriesQuery, fresh: boolean): Promise<void> {
    const generation = ++this.generation;
    if (fresh || this.status() === 'failed') this.status.set('loading');
    const from = periodStart(this.period(), dayKey(Date.now(), this.wallets.zone()));
    const r = await request(
      this.api.getPriceSeries({
        asset: query.asset,
        ...(query.counter ? { counter: query.counter } : {}),
        ...(query.sources ? { source: query.sources } : {}),
        ...(from ? { from } : {}),
      }),
    );
    if (generation !== this.generation) return;
    if (r.ok) {
      this.answer.set(r.value);
      this.answered.set(query.counter);
      this.failure.set(null);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }
}
