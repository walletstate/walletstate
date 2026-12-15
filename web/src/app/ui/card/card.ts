import { booleanAttribute, Component, input } from '@angular/core';

@Component({
  selector: 'ws-card',
  template: `
    @if (heading(); as h) {
      <div class="card-head">
        <h3>{{ h }}</h3>
        <span class="topbar-spacer"></span>
        <ng-content select="[cardActions]" />
      </div>
    }
    <div [class.card-pad]="padded()"><ng-content /></div>
  `,
  host: { class: 'card', '[class.list]': '!padded()' },
})
export class Card {
  readonly heading = input<string>();
  /** Padded body; lists set this to false so rows reach the edges. */
  readonly padded = input(true, { transform: booleanAttribute });
}
