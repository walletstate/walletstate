import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import type { AssetId, SeriesStep } from '../../api/generated';
import { periodDays } from '../../core/analytics/period-span';
import { stepsFor } from '../../core/analytics/series-points';
import { parseView } from '../../core/analytics/view-address';
import { dayKey } from '../../core/entries/entry-time';
import { parseLedgerFilter } from '../../core/ledger-filter/ledger-filter';
import type { PeriodValue } from '../../ui/ledger-filter/period-choice';
import { CardData } from './card-data';
import { type ViewChoice, isChosen } from './dashboard-view';

const PeriodNames = ['period', 'from', 'to'];
const ViewNames = ['in', 'step'];

/**
 * The common period, step and currency of the open dashboard, kept only in its address (`period` or `from` and `to`,
 * `step`, `in`). A value that is not valid is dropped from the address, replacing the entry in the history.
 */
@Injectable()
export class ViewChoiceRoute {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly data = inject(CardData);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  private readonly parsed = computed(() => {
    const query = this.query();
    const only = (names: readonly string[]) => ({
      getAll: (name: string) => (names.includes(name) ? query.getAll(name) : []),
    });
    const dates = parseLedgerFilter(only(PeriodNames));
    const view = parseView(only(ViewNames));
    const { period, from, to } = dates.filter;
    const choice: ViewChoice = {
      period: period || from || to ? { period, from, to } : null,
      step: view.step,
      currency: view.currency.kind === 'asset' ? view.currency.asset : null,
    };
    // Each asset on its own is no common currency.
    const invalid = dates.invalid.length > 0 || view.invalid || view.currency.kind === 'own';
    return { choice, invalid };
  });

  readonly choice = computed(() => this.parsed().choice);

  constructor() {
    effect(() => {
      if (this.parsed().invalid) untracked(() => this.write(this.choice(), true));
    });
  }

  /** A period that does not allow the chosen step leaves the step to the server. */
  choosePeriod(value: PeriodValue): void {
    const period = value.period || value.from || value.to ? value : null;
    const days = period && periodDays(period, dayKey(Date.now(), this.data.zone()));
    const { step } = this.choice();
    this.write({
      ...this.choice(),
      period,
      step: step && stepsFor(days).includes(step) ? step : null,
    });
  }

  chooseStep(step: SeriesStep | null): void {
    this.write({ ...this.choice(), step });
  }

  chooseCurrency(currency: AssetId | null): void {
    this.write({ ...this.choice(), currency });
  }

  /** Forgets a currency that the wallet does not offer. */
  dropCurrency(): void {
    this.write({ ...this.choice(), currency: null }, true);
  }

  reset(): void {
    this.write({ period: null, step: null, currency: null });
  }

  /** Starts without a choice on a dashboard that is another one at the same address. */
  leave(): void {
    if (isChosen(this.choice())) this.write({ period: null, step: null, currency: null }, true);
  }

  private write(choice: ViewChoice, replace = false): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: {
        period: choice.period?.period ?? null,
        from: choice.period?.from ?? null,
        to: choice.period?.to ?? null,
        step: choice.step,
        in: choice.currency,
      },
      queryParamsHandling: 'merge',
    });
  }
}
