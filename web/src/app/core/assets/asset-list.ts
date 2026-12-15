import { type WritableSignal, computed, signal } from '@angular/core';

import type { ApiError, AssetPage, AssetType, AssetView } from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import type { ApiResult } from '../http/api-result';

export type ScopeFilter = 'all' | 'Global' | 'Wallet';

export interface AssetFilters {
  readonly q: string;
  readonly types: readonly AssetType[];
  readonly scope: ScopeFilter;
  readonly archived: boolean;
}

/** One page request of a catalogue list: the filters as the endpoints take them, plus the cursor. */
export interface AssetQuery {
  readonly q?: string;
  readonly type?: readonly AssetType[];
  readonly scope?: 'Global' | 'Wallet';
  readonly includeRetired: boolean;
  readonly cursor?: string;
}

export type AssetLoader<E extends ApiError> = (
  query: AssetQuery,
) => Promise<ApiResult<AssetPage, E>>;

/** A filtered, cursor-paged list of assets: the catalogue and the admin page share it. */
export class AssetList<E extends ApiError = ApiError> {
  readonly filters: WritableSignal<AssetFilters>;
  readonly items = signal<readonly AssetView[]>([]);
  readonly next = signal<string | null>(null);
  readonly status = signal<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  readonly failure = signal<ApiFailure<E> | null>(null);
  readonly loadingMore = signal(false);

  /** Anything narrows the list: a search text, a type, a scope or archived switched off from its default. */
  readonly narrowed = computed(() => {
    const f = this.filters();
    return (
      f.q !== '' || f.types.length > 0 || f.scope !== 'all' || f.archived !== this.initial.archived
    );
  });

  private generation = 0;

  constructor(
    private readonly loader: AssetLoader<E>,
    private readonly initial: AssetFilters,
  ) {
    this.filters = signal(initial);
  }

  /** Loads the first page again with the current filters. */
  async reload(): Promise<void> {
    const generation = ++this.generation;
    this.loadingMore.set(false);
    this.status.set('loading');
    const r = await this.loader(this.query(null));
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

  /** Appends the page after the current last one. */
  async more(): Promise<ApiFailure<E> | null> {
    const cursor = this.next();
    if (!cursor || this.loadingMore()) return null;
    const generation = this.generation;
    this.loadingMore.set(true);
    const r = await this.loader(this.query(cursor));
    if (generation !== this.generation) return null;
    this.loadingMore.set(false);
    if (!r.ok) return r.failure;
    this.items.update((items) => [...items, ...r.value.items]);
    this.next.set(r.value.next ?? null);
    return null;
  }

  /** Changes filters and loads the first page of the new list. */
  filter(change: Partial<AssetFilters>): void {
    this.filters.update((f) => ({ ...f, ...change }));
    void this.reload();
  }

  /** The type chips: a type joins or leaves the pressed ones; no type pressed means all. */
  toggleType(type: AssetType | null): void {
    if (type === null) return this.filter({ types: [] });
    const types = this.filters().types;
    this.filter({
      types: types.includes(type) ? types.filter((t) => t !== type) : [...types, type],
    });
  }

  resetFilters(): void {
    this.filter({ q: '', types: [], scope: 'all', archived: this.initial.archived });
  }

  /** Keeps a changed asset in place without reloading: it leaves the list when archived and archived are hidden. */
  replace(asset: AssetView): void {
    const showArchived = this.filters().archived;
    this.items.update((items) =>
      items.flatMap((a) =>
        a.id !== asset.id ? [a] : asset.isActive || showArchived ? [asset] : [],
      ),
    );
  }

  /** Forgets everything loaded, as when another wallet is entered. */
  reset(): void {
    this.generation++;
    this.items.set([]);
    this.next.set(null);
    this.failure.set(null);
    this.loadingMore.set(false);
    this.status.set('idle');
    this.filters.set(this.initial);
  }

  private query(cursor: string | null): AssetQuery {
    const f = this.filters();
    const q = f.q.trim();
    return {
      ...(q ? { q } : {}),
      ...(f.types.length ? { type: f.types } : {}),
      ...(f.scope !== 'all' ? { scope: f.scope } : {}),
      includeRetired: f.archived,
      ...(cursor ? { cursor } : {}),
    };
  }
}
