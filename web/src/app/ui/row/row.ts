import { booleanAttribute, Component, input } from '@angular/core';

/** List row: leading chip, title and sub-line, trailing amount. Clickable rows lead to details. */
@Component({
  selector: 'ws-row',
  template: `
    <ng-content select="ws-chip" />
    <div class="row-main">
      <div class="row-title" [attr.title]="heading()">{{ heading() }}</div>
      @if (sub(); as s) {
        <div class="row-sub">{{ s }}</div>
      }
    </div>
    <div class="row-amt"><ng-content /></div>
  `,
  host: { class: 'row', '[class.clickable]': 'clickable()' },
})
export class Row {
  readonly heading = input.required<string>();
  readonly sub = input<string>();
  readonly clickable = input(false, { transform: booleanAttribute });
}
