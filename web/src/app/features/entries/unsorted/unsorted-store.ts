import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type ApiError,
  type EntryId,
  type EntryView,
  type MergeView,
  type PairView,
  type UnsortedSummary,
  UnsortedApi,
  type WalletId,
} from '../../../api/generated';
import { EntriesStore } from '../../../core/entries/entries-store';
import type { ApiFailure } from '../../../core/http/api-failure';
import { type ApiResult, request } from '../../../core/http/api-result';

export type UnsortedStatus = 'loading' | 'ready' | 'failed';

const stale = (r: ApiResult<unknown, ApiError>): boolean =>
  !r.ok &&
  r.failure.kind === 'api' &&
  [
    'EntryVersionConflict',
    'EntryNotFound',
    'UnsortedPairInvalid',
    'UnsortedMergeNotFound',
  ].includes(r.failure.body.error);

/** The queue of entries on `Unsorted`, the proposed pairs and the merged transfers, and the actions on them. */
@Injectable({ providedIn: 'root' })
export class UnsortedStore {
  private readonly api = inject(UnsortedApi);
  private readonly entries = inject(EntriesStore);
  private wallet: WalletId | null | undefined;
  private turn = 0;
  private queueEpoch = 0;
  private mergesEpoch = 0;

  readonly summary = signal<UnsortedSummary | null>(null);
  readonly queue = signal<readonly EntryView[]>([]);
  readonly queueNext = signal<string | null>(null);
  readonly pairs = signal<readonly PairView[]>([]);
  readonly status = signal<UnsortedStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMoreQueue = signal(false);

  readonly merges = signal<readonly MergeView[]>([]);
  readonly mergesNext = signal<string | null>(null);
  readonly mergesStatus = signal<UnsortedStatus>('loading');
  readonly mergesFailure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMoreMerges = signal(false);
  private mergesWanted = false;

  /** The number of entries in the queue; null until known (the link on «Операції» waits for it). */
  readonly count = computed(() => this.summary()?.entries ?? null);

  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) return;
    this.wallet = wallet;
    this.turn++;
    this.summary.set(null);
    this.queue.set([]);
    this.queueNext.set(null);
    this.pairs.set([]);
    this.merges.set([]);
    this.mergesNext.set(null);
    this.mergesWanted = false;
    this.loadingMoreQueue.set(false);
    this.loadingMoreMerges.set(false);
    this.status.set('loading');
    this.mergesStatus.set('loading');
  }

  async loadSummary(): Promise<void> {
    const turn = this.turn;
    const r = await request(this.api.getUnsortedSummary());
    if (turn === this.turn && r.ok) this.summary.set(r.value);
  }

  /** Loads the page's data: the summary, the first page of the queue and the pairs (and the merges once they were wanted). */
  async load(withMerges = false): Promise<void> {
    if (withMerges) this.mergesWanted = true;
    this.status.set('loading');
    this.failure.set(null);
    await this.refresh();
  }

  async refresh(): Promise<void> {
    const turn = this.turn;
    this.queueEpoch++;
    const [summary, queue, pairs] = await Promise.all([
      request(this.api.getUnsortedSummary()),
      request(this.api.listUnsorted()),
      request(this.api.listUnsortedPairs()),
      this.mergesWanted ? this.refreshMerges() : Promise.resolve(),
    ]);
    if (turn !== this.turn) return;
    if (summary.ok && queue.ok && pairs.ok) {
      this.summary.set(summary.value);
      this.queue.set(queue.value.items);
      this.queueNext.set(queue.value.next ?? null);
      this.pairs.set(pairs.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      const failed = [summary, queue, pairs].find((r) => !r.ok);
      this.failure.set(failed && !failed.ok ? failed.failure : null);
      this.status.set('failed');
    }
  }

  async moreQueue(): Promise<void> {
    const cursor = this.queueNext();
    if (!cursor || this.loadingMoreQueue()) return;
    const turn = this.turn;
    const epoch = this.queueEpoch;
    this.loadingMoreQueue.set(true);
    const r = await request(this.api.listUnsorted({ cursor }));
    if (turn !== this.turn) return;
    this.loadingMoreQueue.set(false);
    if (!r.ok || epoch !== this.queueEpoch) return;
    const known = new Set(this.queue().map((e) => e.id));
    this.queue.update((l) => [...l, ...r.value.items.filter((e) => !known.has(e.id))]);
    this.queueNext.set(r.value.next ?? null);
  }

  async loadMerges(): Promise<void> {
    this.mergesWanted = true;
    this.mergesStatus.set('loading');
    this.mergesFailure.set(null);
    await this.refreshMerges();
  }

  async refreshMerges(): Promise<void> {
    const turn = this.turn;
    this.mergesEpoch++;
    const r = await request(this.api.listUnsortedMerges());
    if (turn !== this.turn) return;
    if (r.ok) {
      this.merges.set(r.value.items);
      this.mergesNext.set(r.value.next ?? null);
      this.mergesStatus.set('ready');
    } else if (this.mergesStatus() !== 'ready') {
      this.mergesFailure.set(r.failure);
      this.mergesStatus.set('failed');
    }
  }

  async moreMerges(): Promise<void> {
    const cursor = this.mergesNext();
    if (!cursor || this.loadingMoreMerges()) return;
    const turn = this.turn;
    const epoch = this.mergesEpoch;
    this.loadingMoreMerges.set(true);
    const r = await request(this.api.listUnsortedMerges({ cursor }));
    if (turn !== this.turn) return;
    this.loadingMoreMerges.set(false);
    if (!r.ok || epoch !== this.mergesEpoch) return;
    const known = new Set(this.merges().map((m) => m.entry.id));
    this.merges.update((l) => [...l, ...r.value.items.filter((m) => !known.has(m.entry.id))]);
    this.mergesNext.set(r.value.next ?? null);
  }

  /** The merge this entry was a half of, if any; used by the entry page, so it does not touch the page's lists. */
  mergeOf(entry: EntryId) {
    return request(this.api.listUnsortedMerges({ of: entry, limit: 1 }));
  }

  async merge(outgoing: EntryView, incoming: EntryView) {
    const r = await request(
      this.api.createUnsortedMerge({
        outgoing: { entry: outgoing.id, version: outgoing.version },
        incoming: { entry: incoming.id, version: incoming.version },
      }),
    );
    return this.changed(r, true);
  }

  async dismiss(outgoing: EntryId, incoming: EntryId) {
    const r = await request(this.api.dismissUnsortedPair({ outgoing, incoming }));
    return this.changed(r, false);
  }

  async undo(entry: EntryId, version: number) {
    const r = await request(this.api.undoUnsortedMerge(entry, { version }));
    return this.changed(r, true);
  }

  /** After a write, or a failure that shows the data is out of date, everything shown is loaded again: the page does it when the entries were written (`EntriesStore.written`), otherwise here. */
  private async changed<T>(
    r: ApiResult<T, ApiError>,
    entriesMoved: boolean,
  ): Promise<ApiResult<T, ApiError>> {
    if (r.ok || stale(r)) {
      if (entriesMoved) await this.entries.changed();
      else await this.refresh();
    }
    return r;
  }
}
