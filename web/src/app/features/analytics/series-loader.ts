import { signal } from '@angular/core';

import type { ApiCall, ApiError, WalletId } from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';

export type SeriesStatus = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * One chart's data: loads when told what to ask and fails on its own, so the rest of the screen is not held back. The
 * same question is only refreshed (nothing is shown as loading), another one loads from scratch, and an answer to a
 * question that was asked before a later one is never used. `null` is nothing to ask.
 */
export class SeriesLoader<Q, T> {
  private wallet: WalletId | null | undefined;
  private key = '';
  private query: Q | null = null;
  private turn = 0;

  readonly data = signal<T | null>(null);
  readonly status = signal<SeriesStatus>('idle');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  constructor(private readonly fetch: (query: Q) => ApiCall<T, ApiError>) {}

  enter(wallet: WalletId | null, query: Q | null): void {
    const key = JSON.stringify(query);
    if (wallet === this.wallet && key === this.key) {
      if (query !== null) void this.reload();
      return;
    }
    this.wallet = wallet;
    this.key = key;
    this.query = query;
    this.turn++;
    this.data.set(null);
    this.failure.set(null);
    this.status.set(query === null ? 'idle' : 'loading');
    if (query !== null) void this.reload();
  }

  async retry(): Promise<void> {
    this.failure.set(null);
    this.status.set('loading');
    await this.reload();
  }

  async reload(): Promise<void> {
    if (this.query === null) return;
    const turn = ++this.turn;
    const r = await request(this.fetch(this.query));
    if (turn !== this.turn) return;
    if (r.ok) {
      this.data.set(r.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }
}
