import { booleanAttribute, Component, input, model } from '@angular/core';
import type { FormCheckboxControl } from '@angular/forms/signals';

import { Icon } from '../icon/icon';

@Component({
  selector: 'ws-checkbox',
  imports: [Icon],
  template: `
    <label class="row-check">
      <input
        type="checkbox"
        class="visually-hidden"
        [checked]="checked()"
        [disabled]="disabled()"
        (change)="checked.set(!checked())"
      />
      <span class="checkbox" [class.on]="checked()" [class.disabled]="disabled()">
        @if (checked()) {
          <ws-icon name="check" [size]="12" [stroke]="3" />
        }
      </span>
      <ng-content />
    </label>
  `,
})
export class Checkbox implements FormCheckboxControl {
  readonly checked = model(false);
  readonly disabled = input(false, { transform: booleanAttribute });
}
