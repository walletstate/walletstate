import { Injectable, computed, inject } from '@angular/core';

import { AnalyticsApi, type WalletId } from '../../api/generated';
import { SeriesLoader } from './series-loader';

/** The query of the totals endpoint: the ledger filter with the period resolved, and the comparison. */
export type TotalsQuery = Parameters<AnalyticsApi['getCategoryTotals']>[0];

/** The totals by category of the screen that is open; it keeps them between visits and refreshes them quietly. */
@Injectable({ providedIn: 'root' })
export class AnalyticsStore {
  private readonly api = inject(AnalyticsApi);
  private readonly loader = new SeriesLoader((query: TotalsQuery) =>
    this.api.getCategoryTotals(query),
  );

  readonly totals = this.loader.data;
  readonly status = computed(() => {
    const status = this.loader.status();
    return status === 'idle' ? 'loading' : status;
  });
  readonly failure = this.loader.failure;

  enter(wallet: WalletId | null, query: TotalsQuery): void {
    this.loader.enter(wallet, query);
  }

  retry(): Promise<void> {
    return this.loader.retry();
  }
}
