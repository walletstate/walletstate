import { Component, inject } from '@angular/core';

import { ConfirmActions } from './confirm-actions';
import { DIALOG_DATA, DialogLayout } from './dialog';

export interface ConfirmData {
  readonly heading: string;
  readonly text: string;
  /** The words on the button that goes ahead. */
  readonly confirm: string;
  /** The words on the button that stays; «Cancel» when missing. */
  readonly cancel?: string;
  /** Red for what cannot be undone. */
  readonly danger?: boolean;
}

/** Asks to go ahead with an action (closes with true). */
@Component({
  selector: 'ws-confirm-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog [heading]="data.heading">
      <p class="form-note">{{ data.text }}</p>
      <ws-confirm-actions
        dialogActions
        [confirm]="data.confirm"
        [cancel]="data.cancel"
        [danger]="data.danger ?? false"
      />
    </ws-dialog>
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmData>(DIALOG_DATA);
}
