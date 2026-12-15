import { Injectable, inject, signal } from '@angular/core';

import {
  type ApiError,
  type CreateEntryError,
  type CreateSimpleEntryError,
  type DeleteEntryError,
  EntriesApi,
  type EntryBody,
  type EntryId,
  type EntryView,
  type SimpleEntryBody,
  type UpdateEntryBody,
  type UpdateEntryError,
  type UpdateSimpleEntryBody,
  type UpdateSimpleEntryError,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { type ApiResult, request } from '../http/api-result';
import { ValuationStore } from '../prices/valuation-store';
import {
  type LedgerFilter,
  emptyLedgerFilter,
  ledgerFilterQuery,
  sameLedgerFilter,
} from '../ledger-filter/ledger-filter';
import { BalancesStore } from './balances-store';

export type EntriesStatus = 'loading' | 'ready' | 'failed';

/** The wallet's entries newest first, page by page, and every entry write; a write refreshes the balances. */
@Injectable({ providedIn: 'root' })
export class EntriesStore {
  private readonly api = inject(EntriesApi);
  private readonly balances = inject(BalancesStore);
  private readonly valuation = inject(ValuationStore);
  private wallet: WalletId | null | undefined;

  readonly list = signal<readonly EntryView[]>([]);
  readonly next = signal<string | null>(null);
  readonly status = signal<EntriesStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMore = signal(false);
  /** Counts the writes, so open pages (an entry, a register) know to load again. */
  readonly written = signal(0);

  /** The ledger filter of the list shown; set by «Операції», empty everywhere else. */
  private filter: LedgerFilter = emptyLedgerFilter;
  /** Counts the changes of wallet or filter: an answer asked before the latest change is stale and dropped. */
  private turn = 0;

  /**
   * Makes the list the entries of `wallet` matching `filter`: the same ones are only refreshed, others are loaded from
   * the first page (a cursor belongs to the filter it was issued for).
   */
  enter(wallet: WalletId | null, filter: LedgerFilter = emptyLedgerFilter): void {
    if (wallet === this.wallet && sameLedgerFilter(filter, this.filter)) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.filter = filter;
    this.turn++;
    this.loadingMore.set(false);
    this.list.set([]);
    this.next.set(null);
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads the first page again without showing a loading state. */
  async reload(): Promise<void> {
    const turn = this.turn;
    const r = await request(this.api.listEntries(ledgerFilterQuery(this.filter)));
    if (turn !== this.turn) return;
    if (r.ok) {
      this.list.set(r.value.items);
      this.next.set(r.value.next ?? null);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** Appends the next page, the older entries. */
  async more(): Promise<ApiResult<unknown, ApiError> | undefined> {
    const cursor = this.next();
    if (!cursor || this.loadingMore()) return undefined;
    const turn = this.turn;
    this.loadingMore.set(true);
    const r = await request(this.api.listEntries({ cursor, ...ledgerFilterQuery(this.filter) }));
    if (turn !== this.turn) return undefined;
    this.loadingMore.set(false);
    if (r.ok) {
      const known = new Set(this.list().map((e) => e.id));
      this.list.update((l) => [...l, ...r.value.items.filter((e) => !known.has(e.id))]);
      this.next.set(r.value.next ?? null);
    }
    return r;
  }

  get(id: EntryId) {
    return request(this.api.getEntry(id));
  }

  versions(id: EntryId) {
    return request(this.api.listEntryVersions(id));
  }

  async create(body: EntryBody): Promise<ApiResult<EntryView, CreateEntryError>> {
    return this.done(await request(this.api.createEntry(body)));
  }

  async createSimple(body: SimpleEntryBody): Promise<ApiResult<EntryView, CreateSimpleEntryError>> {
    return this.done(await request(this.api.createSimpleEntry(body)));
  }

  async update(
    id: EntryId,
    body: UpdateEntryBody,
  ): Promise<ApiResult<EntryView, UpdateEntryError>> {
    return this.done(await request(this.api.updateEntry(id, body)));
  }

  async updateSimple(
    id: EntryId,
    body: UpdateSimpleEntryBody,
  ): Promise<ApiResult<EntryView, UpdateSimpleEntryError>> {
    return this.done(await request(this.api.updateSimpleEntry(id, body)));
  }

  async remove(id: EntryId, version: number): Promise<ApiResult<void, DeleteEntryError>> {
    return this.done(await request(this.api.deleteEntry(id, { version })));
  }

  /** A write made elsewhere (a deposit accrual): open pages load again and the lists and balances are refreshed. */
  async changed(): Promise<void> {
    this.written.update((n) => n + 1);
    await Promise.all([this.reload(), this.balances.reload(), this.valuation.reload()]);
  }

  /** After a write (or a failure that shows the lists are out of date) the lists and balances are loaded again. */
  private async done<T, E extends ApiError>(r: ApiResult<T, E>): Promise<ApiResult<T, E>> {
    const stale = !r.ok && r.failure.kind === 'api' && [404, 409].includes(r.failure.status);
    if (r.ok || stale) {
      this.written.update((n) => n + 1);
      await Promise.all([this.reload(), this.balances.reload(), this.valuation.reload()]);
    }
    return r;
  }
}
