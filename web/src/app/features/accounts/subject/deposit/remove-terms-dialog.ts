import { Component, inject } from '@angular/core';

import { Button } from '../../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../../ui/dialog/dialog';

export interface RemoveTermsData {
  /** The subject's name. */
  readonly name: string;
}

/** Confirms removing a deposit's terms (closes with true) and says what stays: the link and the recorded entries. */
@Component({
  selector: 'ws-remove-terms-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@deposit.removeHeading" heading="Remove the deposit terms?">
      <p class="form-note" i18n="@@deposit.removeText">
        “{{ data.name }}” becomes an ordinary subject and keeps its link. The rates, taxes and
        schedule are removed; interest already recorded stays in the register as ordinary entries.
      </p>
      <button
        dialogActions
        wsButton="ghost"
        type="button"
        (click)="ref.close()"
        i18n="@@common.cancel"
      >
        Cancel
      </button>
      <button dialogActions wsButton="danger" type="button" (click)="ref.close(true)">
        <span i18n="@@deposit.removeConfirm">Remove</span>
      </button>
    </ws-dialog>
  `,
})
export class RemoveTermsDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<RemoveTermsData>(DIALOG_DATA);
}
