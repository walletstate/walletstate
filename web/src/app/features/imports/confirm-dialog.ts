import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';

export interface ConfirmData {
  readonly heading: string;
  readonly text: string;
  /** The words on the button that goes ahead. */
  readonly confirm: string;
  /** Red for what cannot be undone. */
  readonly danger?: boolean;
}

/** Asks to go ahead with an action on a source (closes with true). */
@Component({
  selector: 'ws-confirm-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog [heading]="data.heading">
      <p class="form-note">{{ data.text }}</p>
      <button
        dialogActions
        wsButton="ghost"
        type="button"
        (click)="ref.close()"
        i18n="@@common.cancel"
      >
        Cancel
      </button>
      <button
        dialogActions
        [wsButton]="data.danger ? 'danger' : 'primary'"
        type="button"
        (click)="ref.close(true)"
      >
        {{ data.confirm }}
      </button>
    </ws-dialog>
  `,
})
export class ConfirmDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<ConfirmData>(DIALOG_DATA);
}
