import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { AssetId, SeriesStep } from '../../api/generated';
import {
  type CurrencyChoice,
  currencyDefault,
  currencyOwn,
} from '../../core/analytics/view-address';
import { type AmountAsset } from '../../core/format/amount';
import { Amount } from '../../ui/amount/amount';
import { Select } from '../../ui/field/field';
import { SeriesSteps } from '../../core/analytics/view-address';

export interface CurrencyOption {
  readonly id: AssetId;
  readonly label: string;
}

interface OfferedAsset {
  readonly asset: {
    readonly id: AssetId;
    readonly ticker: string;
    readonly symbol?: string | null;
    readonly isActive: boolean;
  };
}

/** The wallet's currencies to choose from: the active ones and the reporting one, even when it is retired. */
export function currencyOptions(
  assets: readonly OfferedAsset[],
  reporting: AssetId | null,
): readonly CurrencyOption[] {
  return assets
    .filter((w) => w.asset.isActive || w.asset.id === reporting)
    .map((w) => ({
      id: w.asset.id,
      label: w.asset.symbol ? `${w.asset.ticker}, ${w.asset.symbol}` : w.asset.ticker,
    }));
}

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

const stepNames: Readonly<Record<SeriesStep, string>> = {
  day: $localize`:@@analytics.step.day:Days`,
  week: $localize`:@@analytics.step.week:Weeks`,
  month: $localize`:@@analytics.step.month:Months`,
  quarter: $localize`:@@analytics.step.quarter:Quarters`,
  year: $localize`:@@analytics.step.year:Years`,
};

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

  protected readonly options = computed(() =>
    SeriesSteps.filter((s) => s === this.step() || this.offered().includes(s)).map((step) => ({
      step,
      name: stepNames[step],
    })),
  );

  protected pick(value: string): void {
    this.picked.emit(value === '' ? null : (value as SeriesStep));
  }
}

export interface UnpricedItem {
  readonly id: AssetId;
  readonly unit: AmountAsset;
  readonly amount: string;
  /** What the amount is, where income and expenses are told apart. */
  readonly note: string | null;
}

/** What has no price, under a chart: its amounts and where to give it one. */
@Component({
  selector: 'ws-chart-unpriced',
  imports: [Amount, RouterLink],
  template: `
    @if (items().length > 0) {
      <p class="chart-left">
        {{ label() }}
        @for (item of items(); track $index; let last = $last) {
          <ws-amount [value]="item.amount" [asset]="item.unit" [exact]="false" />
          @if (item.note) {
            {{ item.note }}
          }
          · <a [routerLink]="['/assets', item.id]" i18n="@@analytics.addPrice">add a price</a
          >{{ last ? '' : ', ' }}
        }
      </p>
    }
  `,
  host: { style: 'display: contents' },
})
export class ChartUnpriced {
  readonly label = input.required<string>();
  readonly items = input.required<readonly UnpricedItem[]>();
}
