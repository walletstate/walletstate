import { Injectable, inject, signal } from '@angular/core';

import {
  type AccountTotals,
  AnalyticsApi,
  type ApiError,
  type SubjectTotals,
  type WalletId,
} from '../../api/generated';
import type { Grouping } from '../../core/analytics/view-address';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import type { AnalyticsStatus, TotalsQuery } from './analytics-store';

export type GroupedGrouping = Exclude<Grouping, 'categories'>;

/** The answer of one grouping; it says which, so that figures of one never show under another. */
export type GroupedTotals =
  | { readonly grouping: 'accounts'; readonly value: AccountTotals }
  | { readonly grouping: 'subjects'; readonly value: SubjectTotals };

/**
 * The totals by account or by subject of the screen that is open, asked only while that grouping is chosen. Like
 * `AnalyticsStore`: the same wallet, grouping and query only refresh, others load from scratch, and an answer to a
 * question that was asked before a later one (or before the grouping was left) is dropped.
 */
@Injectable({ providedIn: 'root' })
export class GroupedStore {
  private readonly api = inject(AnalyticsApi);
  private wallet: WalletId | null | undefined;
  private key = '';
  private grouping: GroupedGrouping | null = null;
  private query: TotalsQuery = {};
  private turn = 0;

  readonly totals = signal<GroupedTotals | null>(null);
  readonly status = signal<AnalyticsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  /** The grouping the status and failure are about. */
  readonly asked = signal<GroupedGrouping | null>(null);

  enter(wallet: WalletId | null, grouping: GroupedGrouping | null, query: TotalsQuery): void {
    if (grouping === null) {
      this.turn++;
      this.wallet = wallet;
      this.key = '';
      this.grouping = null;
      this.asked.set(null);
      this.totals.set(null);
      this.failure.set(null);
      return;
    }
    const key = `${grouping}${JSON.stringify(query)}`;
    if (wallet === this.wallet && key === this.key) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.key = key;
    this.grouping = grouping;
    this.query = query;
    this.asked.set(grouping);
    this.totals.set(null);
    this.failure.set(null);
    this.status.set('loading');
    void this.reload();
  }

  async retry(): Promise<void> {
    this.failure.set(null);
    this.status.set('loading');
    await this.reload();
  }

  async reload(): Promise<void> {
    const grouping = this.grouping;
    if (grouping === null) return;
    const turn = ++this.turn;
    const r =
      grouping === 'accounts'
        ? await request(this.api.getAccountTotals(this.query))
        : await request(this.api.getSubjectTotals(this.query));
    if (turn !== this.turn) return;
    if (r.ok) {
      this.totals.set(
        grouping === 'accounts'
          ? { grouping, value: r.value as AccountTotals }
          : { grouping, value: r.value as SubjectTotals },
      );
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }
}
