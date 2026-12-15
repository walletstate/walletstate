import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type ApiError,
  type DeliveryView,
  ImportsApi,
  type ItemId,
  type ItemStatus,
  type ItemView,
  type SourceId,
  type SourceView,
} from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';

export type FeedStatus = 'loading' | 'ready' | 'failed';
/** One status, or every item. */
export type ItemFilter = ItemStatus | 'All';

/**
 * What a source page shows besides its settings: the source as last loaded, its items (one status or all, newest
 * first, page by page), the selection among the pending ones and the deliveries. One per page.
 */
/** Pending items are written or rejected; an interrupted (committing) one can only be rejected. */
export const canReject = (i: ItemView): boolean =>
  i.status === 'Pending' || i.status === 'Committing';

@Injectable()
export class SourceFeed {
  private readonly api = inject(ImportsApi);
  /** Counts the sources opened: an answer about an older source is dropped. */
  private epoch = 0;
  /** Counts the loads of the first page of items: an answer to an older filter is dropped. */
  private itemsTurn = 0;

  readonly source = signal<SourceView | null>(null);
  readonly sourceFailure = signal<ApiFailure<ApiError> | null>(null);

  readonly filter = signal<ItemFilter>('All');
  readonly items = signal<readonly ItemView[]>([]);
  readonly next = signal<string | null>(null);
  readonly itemsStatus = signal<FeedStatus>('loading');
  readonly itemsFailure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMore = signal(false);
  readonly selected = signal<ReadonlySet<ItemId>>(new Set());

  readonly deliveries = signal<readonly DeliveryView[]>([]);
  readonly deliveriesNext = signal<string | null>(null);
  readonly deliveriesStatus = signal<FeedStatus>('loading');
  readonly deliveriesFailure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMoreDeliveries = signal(false);

  /** True while an action on items (commit, discard, re-map) runs. */
  readonly busy = signal(false);

  /** True when the selection holds only pending items, the only ones that can be written. */
  readonly canCommitSelection = computed(() =>
    this.items()
      .filter((i) => this.selected().has(i.id))
      .every((i) => i.status === 'Pending'),
  );

  /** The pending items on screen: the only ones that can be selected. */
  readonly pending = computed(() => this.items().filter((i) => i.status === 'Pending'));

  /** Loads the source and its first pages; the list opens on the pending items when there are any. */
  async open(id: SourceId): Promise<void> {
    const turn = ++this.epoch;
    this.source.set(null);
    this.sourceFailure.set(null);
    this.items.set([]);
    this.deliveries.set([]);
    this.selected.set(new Set());
    this.itemsStatus.set('loading');
    this.deliveriesStatus.set('loading');
    const r = await request(this.api.getSource(id));
    if (turn !== this.epoch) return;
    if (!r.ok) {
      this.sourceFailure.set(r.failure);
      return;
    }
    this.source.set(r.value);
    this.filter.set(r.value.pending > 0 ? 'Pending' : 'All');
    await Promise.all([this.loadItems(), this.loadDeliveries()]);
  }

  /** Forgets everything: the page now shows a new source. */
  close(): void {
    this.epoch++;
    this.source.set(null);
    this.items.set([]);
    this.deliveries.set([]);
    this.selected.set(new Set());
  }

  /** Reads the source, the shown page of items and the deliveries again, after something changed them. */
  async refresh(): Promise<void> {
    const source = this.source();
    if (!source) return;
    const turn = this.epoch;
    const [fresh] = await Promise.all([
      request(this.api.getSource(source.id)),
      this.loadItems(true),
      this.loadDeliveries(true),
    ]);
    if (turn === this.epoch && fresh.ok) this.source.set(fresh.value);
  }

  setFilter(filter: ItemFilter): void {
    if (filter === this.filter()) return;
    this.filter.set(filter);
    this.selected.set(new Set());
    void this.loadItems();
  }

  private async loadItems(quiet = false): Promise<void> {
    const source = this.source();
    if (!source) return;
    const epoch = this.epoch;
    const turn = ++this.itemsTurn;
    if (!quiet) this.itemsStatus.set('loading');
    const filter = this.filter();
    const r = await request(
      this.api.listSourceItems(source.id, filter === 'All' ? {} : { status: [filter] }),
    );
    if (epoch !== this.epoch || turn !== this.itemsTurn) return;
    if (r.ok) {
      this.items.set(r.value.items);
      this.next.set(r.value.next ?? null);
      const open = new Set(r.value.items.filter((i) => canReject(i)).map((i) => i.id));
      this.selected.update((s) => new Set([...s].filter((id) => open.has(id))));
      this.itemsStatus.set('ready');
    } else if (this.itemsStatus() !== 'ready') {
      this.itemsFailure.set(r.failure);
      this.itemsStatus.set('failed');
    }
  }

  async more(): Promise<void> {
    const source = this.source();
    const cursor = this.next();
    if (!source || !cursor || this.loadingMore()) return;
    const epoch = this.epoch;
    const turn = this.itemsTurn;
    const filter = this.filter();
    this.loadingMore.set(true);
    const r = await request(
      this.api.listSourceItems(source.id, {
        cursor,
        ...(filter === 'All' ? {} : { status: [filter] }),
      }),
    );
    if (epoch !== this.epoch || turn !== this.itemsTurn) return;
    this.loadingMore.set(false);
    if (r.ok) {
      const known = new Set(this.items().map((i) => i.id));
      this.items.update((l) => [...l, ...r.value.items.filter((i) => !known.has(i.id))]);
      this.next.set(r.value.next ?? null);
    }
  }

  private async loadDeliveries(quiet = false): Promise<void> {
    const source = this.source();
    if (!source) return;
    const id = source.id;
    const turn = this.epoch;
    if (!quiet) this.deliveriesStatus.set('loading');
    const r = await request(this.api.listSourceDeliveries(id));
    if (turn !== this.epoch || this.source()?.id !== id) return;
    if (r.ok) {
      this.deliveries.set(r.value.items);
      this.deliveriesNext.set(r.value.next ?? null);
      this.deliveriesStatus.set('ready');
    } else if (this.deliveriesStatus() !== 'ready') {
      this.deliveriesFailure.set(r.failure);
      this.deliveriesStatus.set('failed');
    }
  }

  async moreDeliveries(): Promise<void> {
    const source = this.source();
    const cursor = this.deliveriesNext();
    if (!source || !cursor || this.loadingMoreDeliveries()) return;
    const turn = this.epoch;
    this.loadingMoreDeliveries.set(true);
    const r = await request(this.api.listSourceDeliveries(source.id, { cursor }));
    if (turn !== this.epoch) return;
    this.loadingMoreDeliveries.set(false);
    if (r.ok) {
      const known = new Set(this.deliveries().map((d) => d.id));
      this.deliveries.update((l) => [...l, ...r.value.items.filter((d) => !known.has(d.id))]);
      this.deliveriesNext.set(r.value.next ?? null);
    }
  }

  isSelected(id: ItemId): boolean {
    return this.selected().has(id);
  }

  toggle(id: ItemId): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Selects every pending item on screen, or clears the selection when they all are selected. */
  toggleAll(): void {
    const ids = this.pending().map((i) => i.id);
    this.selected.set(
      ids.length > 0 && ids.every((id) => this.selected().has(id)) ? new Set() : new Set(ids),
    );
  }

  /** Writes the named items, or every pending one when `ids` is null; the answer is the items as they ended. */
  async commit(ids: readonly ItemId[] | null) {
    const source = this.source();
    if (!source) return undefined;
    this.busy.set(true);
    const r = await request(this.api.commitItems(source.id, { items: ids }));
    this.busy.set(false);
    await this.refresh();
    return r;
  }

  async discard(ids: readonly ItemId[] | null) {
    const source = this.source();
    if (!source) return undefined;
    this.busy.set(true);
    const r = await request(this.api.discardItems(source.id, { items: ids }));
    this.busy.set(false);
    await this.refresh();
    return r;
  }

  async remap() {
    const source = this.source();
    if (!source) return undefined;
    this.busy.set(true);
    const r = await request(this.api.remapSource(source.id));
    this.busy.set(false);
    await this.refresh();
    return r;
  }

  payload(delivery: DeliveryView) {
    return request(this.api.getDeliveryPayload(delivery.id));
  }
}
