import { Injectable, inject, signal } from '@angular/core';

import {
  type AccountId,
  type ApiError,
  EntriesApi,
  type RegisterRowView,
} from '../../../api/generated';
import type { ApiFailure } from '../../../core/http/api-failure';
import { request } from '../../../core/http/api-result';
import {
  type LedgerFilter,
  emptyLedgerFilter,
  ledgerFilterQuery,
} from '../../../core/ledger-filter/ledger-filter';

export type RegisterStatus = 'loading' | 'ready' | 'failed';

/** The register of one account, newest first, page by page, filtered by the ledger filter. */
@Injectable()
export class RegisterStore {
  private readonly api = inject(EntriesApi);
  private account: AccountId | null = null;
  private filter: LedgerFilter = emptyLedgerFilter;
  private turn = 0;

  readonly rows = signal<readonly RegisterRowView[]>([]);
  readonly next = signal<string | null>(null);
  readonly status = signal<RegisterStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly loadingMore = signal(false);

  /** Loads the first page of the account's postings matching `filter`; `quiet` keeps the rows shown while it loads. */
  async load(
    account: AccountId,
    filter: LedgerFilter = emptyLedgerFilter,
    quiet = false,
  ): Promise<void> {
    const turn = ++this.turn;
    this.account = account;
    this.filter = filter;
    if (!quiet) {
      this.rows.set([]);
      this.next.set(null);
      this.status.set('loading');
    }
    this.failure.set(null);
    const r = await request(this.api.listAccountPostings(account, ledgerFilterQuery(filter)));
    if (turn !== this.turn) return;
    if (r.ok) {
      this.rows.set(r.value.items);
      this.next.set(r.value.next ?? null);
      this.status.set('ready');
    } else if (this.status() !== 'ready' || !quiet) {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** Appends the next page, the older postings. */
  async more(): Promise<void> {
    const cursor = this.next();
    if (!cursor || !this.account || this.loadingMore()) return;
    const turn = this.turn;
    this.loadingMore.set(true);
    const r = await request(
      this.api.listAccountPostings(this.account, {
        cursor,
        ...ledgerFilterQuery(this.filter),
      }),
    );
    this.loadingMore.set(false);
    if (turn !== this.turn || !r.ok) return;
    this.rows.update((l) => [...l, ...r.value.items]);
    this.next.set(r.value.next ?? null);
  }
}
