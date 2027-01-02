import { type WritableSignal, signal } from '@angular/core';

import type { ApiError, WalletId } from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import type { ApiResult } from '../http/api-result';

export type LoadStatus = 'loading' | 'ready' | 'failed';

/**
 * What a store holds of the current wallet: it loads with a loading state for a new wallet and quietly afterwards, and an
 * answer that comes after the wallet was left is dropped. A failed quiet load keeps what is shown.
 */
export abstract class WalletData<T> {
  protected wallet: WalletId | null | undefined;
  private moves = 0;
  private pending = 0;

  protected readonly data: WritableSignal<T>;
  readonly status = signal<LoadStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  constructor(private readonly nothing: T) {
    this.data = signal(nothing);
  }

  protected abstract fetch(): Promise<ApiResult<T, ApiError>>;

  /** Makes the data belong to `wallet`; loads again whenever a page asks, with a loading state for a new wallet only. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.data.set(this.nothing);
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads again without showing a loading state. */
  async reload(): Promise<void> {
    const wallet = this.wallet;
    const r = await this.fetch();
    if (wallet !== this.wallet) return;
    if (r.ok) this.hold(r.value);
    else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  protected hold(value: T): void {
    this.data.set(value);
    this.status.set('ready');
  }

  /**
   * Shows a move at once. When the server refuses, the data goes back to how it was, unless other moves overlapped
   * (their results are mixed into that snapshot), and it is loaded again to match the server.
   */
  protected async moved<R, E extends ApiError>(
    next: T,
    write: () => Promise<ApiResult<R, E>>,
  ): Promise<ApiResult<R, E>> {
    const before = this.data();
    const turn = ++this.moves;
    this.pending++;
    this.data.set(next);
    const r = await write();
    this.pending--;
    if (!r.ok) {
      if (this.pending === 0 && this.moves === turn) this.data.set(before);
      await this.reload();
    }
    return r;
  }

  /** After a 404 or 409 the screen is probably out of date, so the data is loaded again, unless nothing changed on the server. */
  protected async heal(
    failure: ApiFailure<ApiError>,
    unchanged: readonly string[] = [],
  ): Promise<void> {
    if (failure.kind !== 'api') return;
    if (failure.status !== 404 && failure.status !== 409) return;
    if (unchanged.includes(failure.body.error)) return;
    await this.reload();
  }
}

/** A list of the current wallet. */
export abstract class WalletList<T> extends WalletData<readonly T[]> {
  readonly list = this.data;

  constructor() {
    super([]);
  }
}
