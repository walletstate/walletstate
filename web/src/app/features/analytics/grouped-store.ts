import { Injectable, inject, signal } from '@angular/core';
import { map } from 'rxjs';

import {
  type AccountTotals,
  AnalyticsApi,
  type ApiCall,
  type SubjectTotals,
  type WalletId,
} from '../../api/generated';
import type { Grouping } from '../../core/analytics/view-address';
import type { TotalsQuery } from './analytics-store';
import { SeriesLoader } from './series-loader';

export type GroupedGrouping = Exclude<Grouping, 'categories'>;

/** The answer of one grouping; it says which, so that figures of one never show under another. */
export type GroupedTotals =
  | { readonly grouping: 'accounts'; readonly value: AccountTotals }
  | { readonly grouping: 'subjects'; readonly value: SubjectTotals };

interface GroupedQuery {
  readonly grouping: GroupedGrouping;
  readonly query: TotalsQuery;
}

/** The totals by account or by subject of the screen that is open, asked only while that grouping is chosen. */
@Injectable({ providedIn: 'root' })
export class GroupedStore {
  private readonly api = inject(AnalyticsApi);
  private readonly loader = new SeriesLoader(
    ({ grouping, query }: GroupedQuery): ApiCall<GroupedTotals> =>
      grouping === 'accounts'
        ? this.api.getAccountTotals(query).pipe(map((value) => ({ grouping, value })))
        : this.api.getSubjectTotals(query).pipe(map((value) => ({ grouping, value }))),
  );

  readonly totals = this.loader.data;
  readonly status = this.loader.status;
  readonly failure = this.loader.failure;
  /** The grouping the status and failure are about. */
  readonly asked = signal<GroupedGrouping | null>(null);

  enter(wallet: WalletId | null, grouping: GroupedGrouping | null, query: TotalsQuery): void {
    this.asked.set(grouping);
    this.loader.enter(wallet, grouping === null ? null : { grouping, query });
  }

  retry(): Promise<void> {
    return this.loader.retry();
  }
}
