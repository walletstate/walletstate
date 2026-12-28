import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, computed, inject, input, viewChild } from '@angular/core';

import type { AssetId, SeriesStep } from '../../api/generated';
import type { CurrencyOption } from '../../core/analytics/currency-options';
import { stepOptions } from '../../core/analytics/currency-options';
import { PeriodChoice, type PeriodValue } from '../../ui/ledger-filter/period-choice';
import { type ViewChoice, isChosen } from './dashboard-view';

/** What the window of the common choice shows. */
export interface ViewState {
  readonly choice: ViewChoice;
  readonly offered: {
    readonly period: boolean;
    readonly step: boolean;
    readonly currency: boolean;
  };
  readonly counts: {
    readonly period: number;
    readonly step: number;
    readonly currency: number;
    readonly total: number;
  };
  /** The steps that fit the common period; all of them without one. */
  readonly steps: readonly SeriesStep[];
  readonly currencies: readonly CurrencyOption[];
}

/** What the window does with a choice: each one applies at once. */
export interface ViewControls {
  choosePeriod(value: PeriodValue): void;
  chooseStep(step: SeriesStep | null): void;
  chooseCurrency(currency: AssetId | null): void;
  reset(): void;
}

/** The period, the step and the currency of a dashboard, with the number of cards each one changes. */
@Component({
  selector: 'ws-view-choice',
  imports: [NgTemplateOutlet, PeriodChoice],
  template: `
    @let s = state();
    <ng-template #counted let-count>
      <small i18n="@@dash.view.cards">{s.counts.total, plural,
        one {{{ count }} of {{ s.counts.total }} card}
        other {{{ count }} of {{ s.counts.total }} cards}
      }</small>
    </ng-template>
    <div class="dash-view-choice">
      @if (s.offered.period) {
        <section>
          <h3>
            <ng-container i18n="@@ledgerFilter.section.period">Period</ng-container>
            @if (s.choice.period) {
              <ng-container *ngTemplateOutlet="counted; context: { $implicit: s.counts.period }" />
            }
          </h3>
          <ws-period-choice
            [noneLabel]="asCards"
            [period]="s.choice.period?.period ?? null"
            [from]="s.choice.period?.from ?? null"
            [to]="s.choice.period?.to ?? null"
            (changed)="controls().choosePeriod($event)"
          />
        </section>
      }
      @if (s.offered.step) {
        <section>
          <h3>
            <ng-container i18n="@@dash.view.step">Chart step</ng-container>
            @if (s.choice.step) {
              <ng-container *ngTemplateOutlet="counted; context: { $implicit: s.counts.step }" />
            }
          </h3>
          <div class="period-choice" role="group" [attr.aria-label]="stepLabel">
            <button
              type="button"
              class="period-opt"
              [attr.aria-pressed]="s.choice.step === null"
              (click)="controls().chooseStep(null)"
            >
              {{ s.choice.period ? automatic : asCards }}
            </button>
            @for (option of steps(); track option.step) {
              <button
                type="button"
                class="period-opt"
                [attr.aria-pressed]="s.choice.step === option.step"
                (click)="controls().chooseStep(option.step)"
              >
                {{ option.name }}
              </button>
            }
          </div>
        </section>
      }
      @if (s.offered.currency) {
        <section>
          <h3>
            <ng-container i18n="@@dash.currency">Currency</ng-container>
            @if (s.choice.currency) {
              <ng-container
                *ngTemplateOutlet="counted; context: { $implicit: s.counts.currency }"
              />
            }
          </h3>
          <div class="period-choice" role="group" [attr.aria-label]="currencyLabel">
            <button
              type="button"
              class="period-opt"
              [attr.aria-pressed]="s.choice.currency === null"
              (click)="controls().chooseCurrency(null)"
            >
              {{ asCards }}
            </button>
            @for (option of s.currencies; track option.id) {
              <button
                type="button"
                class="period-opt"
                [attr.aria-pressed]="s.choice.currency === option.id"
                (click)="controls().chooseCurrency(option.id)"
              >
                {{ option.label }}
              </button>
            }
          </div>
        </section>
      }
      @if (chosen()) {
        <p class="dash-view-foot">
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            (click)="reset()"
            i18n="@@ledgerFilter.reset"
          >
            Reset
          </button>
        </p>
      }
    </div>
  `,
  host: { style: 'display: contents' },
})
export class ViewChoicePanel {
  readonly state = input.required<ViewState>();
  readonly controls = input.required<ViewControls>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly periodChoice = viewChild(PeriodChoice);
  protected readonly asCards = $localize`:@@dash.view.asCards:As in the cards`;
  protected readonly automatic = $localize`:@@analytics.step.auto:Automatic`;
  protected readonly stepLabel = $localize`:@@dash.view.step:Chart step`;
  protected readonly currencyLabel = $localize`:@@dash.currency:Currency`;
  protected readonly chosen = computed(() => isChosen(this.state().choice));
  protected readonly steps = computed(() =>
    stepOptions(this.state().steps, this.state().choice.step),
  );

  protected reset(): void {
    this.periodChoice()?.clear();
    this.controls().reset();
    // The button goes away with the choice, so the focus moves to the first option.
    this.host.nativeElement.querySelector('button')?.focus();
  }
}
