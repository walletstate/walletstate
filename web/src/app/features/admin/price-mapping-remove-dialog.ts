import { Component, inject } from '@angular/core';

import { ConfirmActions } from '../../ui/dialog/confirm-actions';
import { DIALOG_DATA, DialogLayout } from '../../ui/dialog/dialog';

export interface PriceMappingRemoveData {
  readonly ticker: string;
  readonly job: string;
}

/** Confirms taking an asset out of a job's mapping (closes with true); the prices already loaded stay. */
@Component({
  selector: 'ws-price-mapping-remove-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@priceJob.removeHeading" heading="Remove the asset from the job?">
      <p class="form-note" i18n="@@priceJob.removeText">
        {{ data.ticker }} will no longer be loaded by “{{ data.job }}”.
      </p>
      <p class="form-note" i18n="@@priceJob.removeNote">The prices already loaded stay.</p>
      <ws-confirm-actions dialogActions danger i18n-confirm="@@priceJob.remove" confirm="Remove" />
    </ws-dialog>
  `,
})
export class PriceMappingRemoveDialog {
  protected readonly data = inject<PriceMappingRemoveData>(DIALOG_DATA);
}
