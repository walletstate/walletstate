import { booleanAttribute, Component, input } from '@angular/core';

@Component({
  selector: 'ws-pill',
  template: '<ng-content />',
  host: {
    class: 'pill',
    '[class.pill-pos]': 'tone() === "pos"',
    '[class.pill-neg]': 'tone() === "neg"',
    '[class.pill-accent]': 'tone() === "accent"',
    '[class.pill-warn]': 'tone() === "warn"',
    '[class.pill-dot]': 'dot()',
  },
})
export class Pill {
  readonly tone = input<'pos' | 'neg' | 'accent' | 'warn' | 'neutral'>('neutral');
  readonly dot = input(false, { transform: booleanAttribute });
}
