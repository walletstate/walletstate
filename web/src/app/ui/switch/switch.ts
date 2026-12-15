import { booleanAttribute, Component, input, model } from '@angular/core';
import type { FormCheckboxControl } from '@angular/forms/signals';

@Component({
  selector: 'ws-switch',
  template: `
    <button
      type="button"
      role="switch"
      class="switch"
      [class.on]="checked()"
      [attr.aria-checked]="checked()"
      [attr.aria-label]="label()"
      [disabled]="disabled()"
      (click)="checked.set(!checked())"
    ></button>
  `,
  host: { style: 'display: contents' },
})
export class Switch implements FormCheckboxControl {
  readonly checked = model(false);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly label = input.required<string>();
}
