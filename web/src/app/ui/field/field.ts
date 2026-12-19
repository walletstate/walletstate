import { booleanAttribute, Component, computed, Directive, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';

/** Label above the control, hint below, and the field's errors once it was touched or submitted. */
@Component({
  selector: 'ws-field',
  template: `
    <!-- prettier-ignore -->
    <label [attr.for]="for()" [attr.id]="for() ? for() + '-label' : null">{{ label() }}@if (optional()) {&ngsp;<span class="field-optional" i18n="@@field.optional">optional</span>}</label>
    <ng-content />
    @if (error(); as message) {
      <span class="field-error" role="alert" [attr.id]="for() ? for() + '-error' : null">{{
        message
      }}</span>
    } @else if (hint(); as h) {
      <span class="field-hint" [attr.id]="for() ? for() + '-hint' : null">{{ h }}</span>
    }
  `,
  host: { class: 'field' },
})
export class Field {
  readonly label = input.required<string>();
  readonly for = input<string>();
  readonly hint = input<string>();
  /** Marks a field that may stay empty. */
  readonly optional = input(false, { transform: booleanAttribute });
  readonly field = input<FieldTree<unknown>>();

  protected readonly error = computed(() => {
    const state = this.field()?.();
    if (!state?.touched()) return null;
    return state.errors()[0]?.message ?? null;
  });
}

/** `class="input"` with the error state of its bound field. */
@Directive({
  selector: 'input[wsInput], textarea[wsInput]',
  host: { class: 'input', '[class.input-lg]': 'large()', '[class.is-error]': 'wsInvalid()' },
})
export class Input {
  readonly large = input(false, { transform: booleanAttribute });
  /** Not `invalid`: Signal Forms reserves that name on the controls it binds. */
  readonly wsInvalid = input(false, { transform: booleanAttribute });
}

@Directive({
  selector: 'select[wsSelect]',
  host: { class: 'select', '[class.is-error]': 'wsInvalid()' },
})
export class Select {
  readonly wsInvalid = input(false, { transform: booleanAttribute });
}
