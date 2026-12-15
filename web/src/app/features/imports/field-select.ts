import { Component, computed, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

/**
 * A field of the mapper picked by name, among the fields of the type the binding needs. An empty value shows `none`; a
 * value that is no longer offered (the field changed its type) stays visible so the server can name the mistake.
 */
@Component({
  selector: 'ws-field-select',
  template: `
    <select
      class="select"
      [class.is-error]="wsInvalid()"
      [attr.id]="inputId()"
      [attr.aria-label]="label()"
      [disabled]="disabled()"
      (change)="value.set($any($event.target).value)"
      (blur)="touched.set(true)"
    >
      @if (none(); as text) {
        <option value="" [selected]="value() === ''">{{ text }}</option>
      }
      @for (name of names(); track name) {
        <option [value]="name" [selected]="name === value()">{{ name }}</option>
      }
    </select>
  `,
})
export class FieldSelect implements FormValueControl<string> {
  readonly value = model('');
  readonly touched = model(false);
  readonly disabled = input(false);
  readonly fields = input.required<readonly string[]>();
  readonly label = input.required<string>();
  readonly inputId = input<string>();
  readonly none = input<string>();
  readonly wsInvalid = input(false);

  protected readonly names = computed(() => {
    const v = this.value();
    const list = this.fields();
    return v === '' || list.includes(v) ? list : [v, ...list];
  });
}
