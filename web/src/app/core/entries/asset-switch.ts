import { booleanAttribute, Component, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import type { AssetOption } from './entry-form';

/** The asset of an amount: a currency switch for a few choices, a list for many. */
@Component({
  selector: 'ws-asset-switch',
  template: `
    @if (options().length > 0 && options().length <= 3) {
      <div class="segmented" role="radiogroup" [attr.aria-label]="label()">
        @for (option of options(); track option.id) {
          <button
            type="button"
            role="radio"
            [class.on]="option.id === value()"
            [attr.aria-checked]="option.id === value()"
            [attr.title]="option.name"
            [disabled]="disabled()"
            (click)="value.set(option.id)"
          >
            {{ option.ticker }}
          </button>
        }
      </div>
    } @else {
      <select
        class="select"
        [attr.id]="inputId()"
        [attr.aria-label]="label()"
        [disabled]="disabled() || options().length === 0"
        (change)="value.set($any($event.target).value)"
      >
        @for (option of options(); track option.id) {
          <option [value]="option.id" [selected]="option.id === value()">
            {{ option.ticker }}
          </option>
        }
      </select>
    }
  `,
})
export class AssetSwitch implements FormValueControl<string> {
  readonly value = model('');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly options = input.required<readonly AssetOption[]>();
  readonly label = input.required<string>();
  readonly inputId = input<string>();
}
