import { Component, booleanAttribute, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { UnpricedItem } from '../../core/analytics/unpriced';
import { Amount } from '../amount/amount';

/**
 * What has no price, under a chart: its amounts and where to give it one. `card` gives the note the look of a card's
 * («dash-note»), otherwise it is the one of a chart's own frame.
 */
@Component({
  selector: 'ws-chart-unpriced',
  imports: [Amount, RouterLink],
  template: `
    @if (items().length > 0) {
      <p [class]="card() ? 'dash-note' : 'chart-left'">
        {{ label() }}
        @for (item of items(); track $index; let last = $last) {
          <ws-amount [value]="item.amount" [asset]="item.unit" [exact]="false" />
          @if (item.note) {
            {{ item.note }}
          }
          ·
          <a [routerLink]="links() ? ['/assets', item.id] : null" i18n="@@analytics.addPrice"
            >add a price</a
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
  readonly card = input(false, { transform: booleanAttribute });
  /** The «add a price» links lead on; a preview has none. */
  readonly links = input(true);
}
