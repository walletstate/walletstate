import { Component, inject } from '@angular/core';

import { ConfirmActions } from '../../../../ui/dialog/confirm-actions';
import { DIALOG_DATA, DialogLayout } from '../../../../ui/dialog/dialog';

export interface RemovePayoutData {
  /** The subject's name. */
  readonly name: string;
}

/** Confirms removing a holding's payout settings (closes with true) and says what stays: the link and the recorded entries. */
@Component({
  selector: 'ws-remove-payout-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@holding.removeHeading" heading="Remove the payout settings?">
      <p class="form-note" i18n="@@holding.removeText">
        “{{ data.name }}” becomes an ordinary subject and keeps its link. Its payment schedule is
        removed; coupons and redemptions already recorded stay in the register as ordinary entries.
      </p>
      <ws-confirm-actions
        dialogActions
        danger
        i18n-confirm="@@holding.removeConfirm"
        confirm="Remove"
      />
    </ws-dialog>
  `,
})
export class RemovePayoutDialog {
  protected readonly data = inject<RemovePayoutData>(DIALOG_DATA);
}
