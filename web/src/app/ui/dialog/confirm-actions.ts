import { booleanAttribute, Component, inject, input } from '@angular/core';

import { Button } from '../button/button';
import { DialogRef } from './dialog';

/** The buttons of a dialog that asks to confirm: the one that closes it with nothing, and the one that closes it with true (red with `danger`). */
@Component({
  selector: 'ws-confirm-actions',
  imports: [Button],
  host: { style: 'display: contents' },
  template: `
    <button wsButton="ghost" type="button" (click)="ref.close()">
      @if (cancel(); as text) {
        <span>{{ text }}</span>
      } @else {
        <span i18n="@@common.cancel">Cancel</span>
      }
    </button>
    <button [wsButton]="danger() ? 'danger' : 'primary'" type="button" (click)="ref.close(true)">
      <span>{{ confirm() }}</span>
    </button>
  `,
})
export class ConfirmActions {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);

  /** The words on the button that goes ahead. */
  readonly confirm = input.required<string>();
  /** The words on the button that stays; «Cancel» when missing. */
  readonly cancel = input<string>();
  readonly danger = input(false, { transform: booleanAttribute });
}
