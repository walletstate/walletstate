import { Component, computed, input, output } from '@angular/core';

import type { AssetId, SeriesStep } from '../../api/generated';
import { type CurrencyOption, stepOptions } from '../../core/analytics/currency-options';
import {
  type CurrencyChoice,
  currencyDefault,
  currencyOwn,
} from '../../core/analytics/view-address';
import { Select } from '../../ui/field/field';

/** The currency of the screen: the wallet's currencies and, where the screen can show them, «Кожна окремо». */
@Component({
  selector: 'ws-currency-select',
  imports: [Select],
  template: `
    <label>
      @if (labelled()) {
        <span i18n="@@analytics.currency.label">Currency</span>
      }
      <select
        wsSelect
        i18n-aria-label="@@analytics.currency.label"
        aria-label="Currency"
        (change)="pick($any($event.target).value)"
      >
        @if (shown() === '') {
          <option value="" selected i18n="@@analytics.currency.choose">Choose a currency</option>
        }
        @for (option of options(); track option.id) {
          <option [value]="option.id" [selected]="shown() === option.id">{{ option.label }}</option>
        }
        @if (withOwn()) {
          <option value="own" [selected]="shown() === 'own'" i18n="@@analytics.currency.own">
            Each on its own
          </option>
        }
      </select>
    </label>
  `,
  host: { style: 'display: contents' },
})
export class CurrencySelect {
  readonly options = input.required<readonly CurrencyOption[]>();
  readonly choice = input.required<CurrencyChoice>();
  readonly reporting = input<AssetId | null>(null);
  /** «Кожна окремо» is offered only where each asset can be shown on its own. */
  readonly withOwn = input(true);
  /** The word «Валюта» before the select; a select inside a message of its own goes without. */
  readonly labelled = input(true);
  readonly picked = output<CurrencyChoice>();

  protected readonly shown = computed(() => {
    const choice = this.choice();
    if (choice.kind === 'asset') return choice.asset as string;
    if (choice.kind === 'own' && this.withOwn()) return 'own';
    return this.reporting() ?? (this.withOwn() ? 'own' : '');
  });

  protected pick(value: string): void {
    if (value === 'own') this.picked.emit(currencyOwn);
    else if (value === this.reporting()) this.picked.emit(currencyDefault);
    else if (value !== '') this.picked.emit({ kind: 'asset', asset: value as AssetId });
  }
}

/** The step of a chart: «Автоматично» and the steps that do not give too many points. */
@Component({
  selector: 'ws-step-select',
  imports: [Select],
  template: `
    <label>
      <span i18n="@@analytics.step.label">Step</span>
      <select wsSelect (change)="pick($any($event.target).value)">
        <option value="" [selected]="step() === null" i18n="@@analytics.step.auto">
          Automatic
        </option>
        @for (option of options(); track option.step) {
          <option [value]="option.step" [selected]="step() === option.step">
            {{ option.name }}
          </option>
        }
      </select>
    </label>
  `,
  host: { style: 'display: contents' },
})
export class StepSelect {
  /** The steps on offer; the chosen one is always shown. */
  readonly offered = input.required<readonly SeriesStep[]>();
  readonly step = input.required<SeriesStep | null>();
  readonly picked = output<SeriesStep | null>();

  protected readonly options = computed(() => stepOptions(this.offered(), this.step()));

  protected pick(value: string): void {
    this.picked.emit(value === '' ? null : (value as SeriesStep));
  }
}

/** What net worth is valued by: the newest price of any source, or for global assets the market one. */
@Component({
  selector: 'ws-prices-select',
  imports: [Select],
  template: `
    <label>
      <span i18n="@@analytics.prices.label">Prices</span>
      <select wsSelect (change)="picked.emit($any($event.target).value === 'market')">
        <option value="all" [selected]="!market()" i18n="@@analytics.prices.all">All prices</option>
        <option value="market" [selected]="market()" i18n="@@analytics.prices.market">
          Market prices
        </option>
      </select>
    </label>
  `,
  host: { style: 'display: contents' },
})
export class PricesSelect {
  readonly market = input.required<boolean>();
  readonly picked = output<boolean>();
}
