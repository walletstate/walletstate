import { booleanAttribute, Component, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import type { IconPurpose } from '../../api/generated';
import { iconPurposes, purposeLabel } from '../../core/icons/icon-text';

/** The purposes of an icon as toggle pills: Accounts, Categories, Assets, Subjects. */
@Component({
  selector: 'ws-purpose-pills',
  template: `
    <div class="pill-group" role="group" [attr.aria-label]="label()">
      @for (purpose of purposes; track purpose) {
        <button
          type="button"
          class="pill pill-filter"
          [disabled]="disabled()"
          [attr.aria-pressed]="value().includes(purpose)"
          (click)="toggle(purpose)"
        >
          {{ text(purpose) }}
        </button>
      }
    </div>
  `,
})
export class PurposePills implements FormValueControl<readonly IconPurpose[]> {
  readonly value = model<readonly IconPurpose[]>([]);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly label = input.required<string>();

  protected readonly purposes = iconPurposes;

  protected text(purpose: IconPurpose): string {
    return purposeLabel(purpose);
  }

  protected toggle(purpose: IconPurpose): void {
    this.value.update((list) =>
      list.includes(purpose) ? list.filter((p) => p !== purpose) : [...list, purpose],
    );
  }
}
