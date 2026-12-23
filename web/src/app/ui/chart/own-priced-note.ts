import { Component, booleanAttribute, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { OwnPriced } from '../../core/analytics/own-priced';

/**
 * The assets valued by own prices where market prices were asked for, each leading to its page. `card` gives the note
 * the look of a card's («dash-note»), otherwise it is the one of a chart's own frame.
 */
@Component({
  selector: 'ws-own-priced',
  imports: [RouterLink],
  template: `
    @if (items().length > 0) {
      <p [class]="card() ? 'dash-note' : 'chart-left'">
        {{ label() }}
        @for (item of items(); track item.id; let last = $last) {
          <a [routerLink]="links() ? ['/assets', item.id] : null">{{ item.name }}</a>{{
            last ? '' : ', '
          }}
        }
      </p>
    }
  `,
  host: { style: 'display: contents' },
})
export class OwnPricedNote {
  readonly label = input.required<string>();
  readonly items = input.required<readonly OwnPriced[]>();
  readonly card = input(false, { transform: booleanAttribute });
  /** A preview has no links. */
  readonly links = input(true);
}
