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
 * The currency, the step, the grouping and the prices of the analytics screen that is open, kept in its address next to
 * the ledger filter (`in=own` or `in=<assetId>`, `step=month`, `groupBy=accounts|subjects`, `prices=market`; nothing
 * means the reporting currency, the step the server picks, the categories and all prices).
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
  readonly market = computed(() => this.parsed().market);

  constructor() {
    effect(() => {
      if (this.parsed().invalid) untracked(() => this.write({}, true));
    });
  }

  setCurrency(currency: CurrencyChoice, replace = false): void {
    this.write({ currency }, replace);
  }

  setStep(step: SeriesStep | null): void {
    this.write({ step }, false);
  }

  setGrouping(grouping: Grouping): void {
    this.write({ grouping }, false);
  }

  setMarket(market: boolean): void {
    this.write({ market }, false);
  }

  /** Forgets a currency that the wallet does not have. */
  dropCurrency(): void {
    this.write({ currency: currencyDefault }, true);
  }

  /** Writes the address with what changed; the rest stays as it was read. */
  private write(
    changed: Partial<{
      currency: CurrencyChoice;
      step: SeriesStep | null;
      grouping: Grouping;
      market: boolean;
    }>,
    replace: boolean,
  ): void {
    const { currency, step, grouping, market } = { ...this.parsed(), ...changed };
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: viewParams(currency, step, grouping, market),
      queryParamsHandling: 'merge',
    });
  }
}
