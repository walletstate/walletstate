import { Component, inject } from '@angular/core';

import { ConfirmActions } from '../../../../ui/dialog/confirm-actions';
import { DIALOG_DATA, DialogLayout } from '../../../../ui/dialog/dialog';

export interface RemoveTermsData {
  /** The subject's name. */
  readonly name: string;
}

/** Confirms removing a deposit's terms (closes with true) and says what stays: the link and the recorded entries. */
@Component({
  selector: 'ws-remove-terms-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@deposit.removeHeading" heading="Remove the deposit terms?">
      <p class="form-note" i18n="@@deposit.removeText">
        “{{ data.name }}” becomes an ordinary subject and keeps its link. The rates, taxes and
        schedule are removed; interest already recorded stays in the register as ordinary entries.
      </p>
      <ws-confirm-actions
        dialogActions
        danger
        i18n-confirm="@@deposit.removeConfirm"
        confirm="Remove"
      />
    </ws-dialog>
  `,
})
export class RemoveTermsDialog {
  protected readonly data = inject<RemoveTermsData>(DIALOG_DATA);
}
