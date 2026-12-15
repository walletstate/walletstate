import { Component, inject } from '@angular/core';

import { Button } from '../../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../../ui/dialog/dialog';

export interface RemovePayoutData {
  /** The subject's name. */
  readonly name: string;
}

/** Confirms removing a holding's payout settings (closes with true) and says what stays: the link and the recorded entries. */
@Component({
  selector: 'ws-remove-payout-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@holding.removeHeading" heading="Remove the payout settings?">
      <p class="form-note" i18n="@@holding.removeText">
        “{{ data.name }}” becomes an ordinary subject and keeps its link. Its payment schedule is
        removed; coupons and redemptions already recorded stay in the register as ordinary entries.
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
        <span i18n="@@holding.removeConfirm">Remove</span>
      </button>
    </ws-dialog>
  `,
})
export class RemovePayoutDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<RemovePayoutData>(DIALOG_DATA);
}
