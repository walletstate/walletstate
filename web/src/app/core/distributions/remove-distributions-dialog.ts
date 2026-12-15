import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DialogLayout, DialogRef } from '../../ui/dialog/dialog';

/** Confirms removing the distributions of an asset (closes with true) and says what stays: recorded payments. */
@Component({
  selector: 'ws-remove-distributions-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@distribution.removeHeading" heading="Remove the payments?">
      <p class="form-note" i18n="@@distribution.removeText">
        The frequency and the announced payments are removed for everyone who holds this asset, and
        their schedules lose them. Payments already recorded stay as they are.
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
        <span i18n="@@distribution.removeConfirm">Remove</span>
      </button>
    </ws-dialog>
  `,
})
export class RemoveDistributionsDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}
