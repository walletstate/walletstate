import { Component } from '@angular/core';

import { ConfirmActions } from '../../ui/dialog/confirm-actions';
import { DialogLayout } from '../../ui/dialog/dialog';

/** Confirms removing a bond's terms (closes with true) and says what stays: holdings and recorded entries. */
@Component({
  selector: 'ws-remove-bond-terms-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@bond.removeHeading" heading="Remove the bond terms?">
      <p class="form-note" i18n="@@bond.removeText">
        The face value, dates and coupons are removed for everyone who holds this bond, and their
        payment schedules become empty. Holdings and payments already recorded stay as they are.
      </p>
      <ws-confirm-actions
        dialogActions
        danger
        i18n-confirm="@@bond.removeConfirm"
        confirm="Remove"
      />
    </ws-dialog>
  `,
})
export class RemoveBondTermsDialog {}
