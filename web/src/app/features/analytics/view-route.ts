import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import type { SeriesStep } from '../../api/generated';
import {
  type CurrencyChoice,
  type Grouping,
  currencyDefault,
  parseView,
  viewParams,
} from '../../core/analytics/view-address';

/**
 * The currency, the step and the grouping of the analytics screen that is open, kept in its address next to the ledger
 * filter (`in=own` or `in=<assetId>`, `step=month`, `groupBy=accounts|subjects`; nothing means the reporting currency,
 * the step the server picks and the categories).
 * An invalid value is dropped from the address, replacing the entry in the history.
 */
@Injectable()
export class ViewRoute {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly parsed = computed(() => parseView(this.query()));

  readonly currency = computed(() => this.parsed().currency);
  readonly step = computed(() => this.parsed().step);
  readonly grouping = computed(() => this.parsed().grouping);

  constructor() {
    effect(() => {
      if (this.parsed().invalid)
        untracked(() => this.write(this.currency(), this.step(), this.grouping(), true));
    });
  }

  setCurrency(currency: CurrencyChoice, replace = false): void {
    this.write(currency, this.step(), this.grouping(), replace);
  }

  setStep(step: SeriesStep | null): void {
    this.write(this.currency(), step, this.grouping(), false);
  }

  setGrouping(grouping: Grouping): void {
    this.write(this.currency(), this.step(), grouping, false);
  }

  /** Forgets a currency that the wallet does not have. */
  dropCurrency(): void {
    this.write(currencyDefault, this.step(), this.grouping(), true);
  }

  private write(
    currency: CurrencyChoice,
    step: SeriesStep | null,
    grouping: Grouping,
    replace: boolean,
  ): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: viewParams(currency, step, grouping),
      queryParamsHandling: 'merge',
    });
  }
}
