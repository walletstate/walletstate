import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';

export interface DeletePriceData {
  /** The price as the list shows it: `1 $ = 41,00 ₴`. */
  readonly text: string;
  /** When it was valid from: `20.11.2026 12:00`. */
  readonly at: string;
}

/** Confirms deleting a price (closes with true) and says what follows: conversions use the previous price. */
@Component({
  selector: 'ws-delete-price-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@price.deleteHeading" heading="Delete the price?">
      <p class="form-note" i18n="@@price.deleteText">
        “{{ data.text }}” from {{ data.at }} will be removed.
      </p>
      <p class="form-note" i18n="@@price.deleteNote">
        Conversions will use the previous price. It cannot be restored.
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
        <span i18n="@@price.delete">Delete</span>
      </button>
    </ws-dialog>
  `,
})
export class DeletePriceDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<DeletePriceData>(DIALOG_DATA);
}
