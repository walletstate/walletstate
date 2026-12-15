import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';

export interface PriceMappingRemoveData {
  readonly ticker: string;
  readonly job: string;
}

/** Confirms taking an asset out of a job's mapping (closes with true); the prices already loaded stay. */
@Component({
  selector: 'ws-price-mapping-remove-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@priceJob.removeHeading" heading="Remove the asset from the job?">
      <p class="form-note" i18n="@@priceJob.removeText">
        {{ data.ticker }} will no longer be loaded by “{{ data.job }}”.
      </p>
      <p class="form-note" i18n="@@priceJob.removeNote">The prices already loaded stay.</p>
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
        <span i18n="@@priceJob.remove">Remove</span>
      </button>
    </ws-dialog>
  `,
})
export class PriceMappingRemoveDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<PriceMappingRemoveData>(DIALOG_DATA);
}
