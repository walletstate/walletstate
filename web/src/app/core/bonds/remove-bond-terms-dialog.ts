import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DialogLayout, DialogRef } from '../../ui/dialog/dialog';

/** Confirms removing a bond's terms (closes with true) and says what stays: holdings and recorded entries. */
@Component({
  selector: 'ws-remove-bond-terms-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@bond.removeHeading" heading="Remove the bond terms?">
      <p class="form-note" i18n="@@bond.removeText">
        The face value, dates and coupons are removed for everyone who holds this bond, and their
        payment schedules become empty. Holdings and payments already recorded stay as they are.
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
        <span i18n="@@bond.removeConfirm">Remove</span>
      </button>
    </ws-dialog>
  `,
})
export class RemoveBondTermsDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}
