import { Component } from '@angular/core';

import { ConfirmActions } from '../../ui/dialog/confirm-actions';
import { DialogLayout } from '../../ui/dialog/dialog';

/** Confirms removing the distributions of an asset (closes with true) and says what stays: recorded payments. */
@Component({
  selector: 'ws-remove-distributions-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@distribution.removeHeading" heading="Remove the payments?">
      <p class="form-note" i18n="@@distribution.removeText">
        The frequency and the announced payments are removed for everyone who holds this asset, and
        their schedules lose them. Payments already recorded stay as they are.
      </p>
      <ws-confirm-actions
        dialogActions
        danger
        i18n-confirm="@@distribution.removeConfirm"
        confirm="Remove"
      />
    </ws-dialog>
  `,
})
export class RemoveDistributionsDialog {}
