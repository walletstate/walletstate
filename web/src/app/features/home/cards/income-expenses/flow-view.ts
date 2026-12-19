import { Component, computed, input } from '@angular/core';

import { Amount } from '../../../../ui/amount/amount';
import type { AmountAsset } from '../../../../core/format/amount';
import type { FlowFigure, FlowGroup } from '../card-result';

interface FlowLine {
  readonly label: string;
  readonly figure: FlowFigure;
  /** The result is signed and coloured. */
  readonly signed: boolean;
}

interface FlowShown {
  readonly asset: AmountAsset;
  readonly lines: readonly FlowLine[];
}

/** The income, expenses and result of each asset of «Витрати й доходи», with the previous period beside them. */
@Component({
  selector: 'ws-dash-flow',
  imports: [Amount],
  template: `
    @for (group of shown(); track group.asset.ticker) {
      @if (several()) {
        <p class="dash-asset">
          <span>{{ group.asset.ticker }}</span>
        </p>
      }
      <dl class="dash-flow">
        @for (line of group.lines; track line.label) {
          <div>
            <dt>{{ line.label }}</dt>
            <dd>
              <ws-amount
                [plus]="line.signed"
                [class.amt-pos]="line.signed && line.figure.positive"
                [class.amt-neg]="line.signed && line.figure.negative"
                [value]="line.figure.amount"
                [asset]="group.asset"
              />
              @if (line.figure.was !== null) {
                <span class="dash-was"
                  ><span i18n="@@dash.was">was</span>&ngsp;<ws-amount
                    [plus]="line.signed"
                    [value]="line.figure.was"
                    [asset]="group.asset"
                  />
                  @if (line.figure.change) {
                    {{ dot + line.figure.change }}
                  }
                </span>
              }
            </dd>
          </div>
        }
      </dl>
    }
  `,
  host: { style: 'display: contents' },
})
export class DashFlow {
  readonly groups = input.required<readonly FlowGroup[]>();
  protected readonly dot = ' · ';
  protected readonly several = computed(() => this.groups().length > 1);
  protected readonly shown = computed<readonly FlowShown[]>(() =>
    this.groups().map((g) => ({
      asset: g.asset,
      lines: [
        { label: $localize`:@@dash.income:Income`, figure: g.income, signed: false },
        { label: $localize`:@@dash.expenses:Expenses`, figure: g.expenses, signed: false },
        { label: $localize`:@@dash.result:Result`, figure: g.result, signed: true },
      ],
    })),
  );
}
