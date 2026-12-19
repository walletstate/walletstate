import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import type { SeriesStep } from '../../api/generated';
import {
  type CurrencyChoice,
  currencyDefault,
  parseView,
  viewParams,
} from '../../core/analytics/view-address';

/**
 * The currency and the step of the analytics screen that is open, kept in its address next to the ledger filter
 * (`in=own` or `in=<assetId>`, `step=month`; nothing means the reporting currency and the step the server picks).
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

  constructor() {
    effect(() => {
      if (this.parsed().invalid) untracked(() => this.write(this.currency(), this.step(), true));
    });
  }

  setCurrency(currency: CurrencyChoice, replace = false): void {
    this.write(currency, this.step(), replace);
  }

  setStep(step: SeriesStep | null): void {
    this.write(this.currency(), step, false);
  }

  /** Forgets a currency that the wallet does not have. */
  dropCurrency(): void {
    this.write(currencyDefault, this.step(), true);
  }

  private write(currency: CurrencyChoice, step: SeriesStep | null, replace: boolean): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: viewParams(currency, step),
      queryParamsHandling: 'merge',
    });
  }
}
