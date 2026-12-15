import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';

export interface ZoneChangeData {
  readonly from: string;
  readonly fromOffset: string;
  readonly to: string;
  readonly toOffset: string;
}

/** Confirms moving the wallet to another zone (closes with true): past days regroup, stored entries do not change. */
@Component({
  selector: 'ws-zone-change-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog
      i18n-heading="@@settings.zoneChangeHeading"
      heading="Change the time zone to {{ data.to }}?"
    >
      <div class="page-stack">
        <p class="form-note" i18n="@@settings.zoneChangeText">
          Dates in lists, reports, deposits and payments will be counted in {{ data.to }} ({{
            data.toOffset
          }}) instead of {{ data.from }} ({{ data.fromOffset }}).
        </p>
        <p class="form-note" i18n="@@settings.zoneChangeNote">
          Recorded entries do not change, but those near midnight may move to another day.
        </p>
      </div>
      <button
        dialogActions
        wsButton="ghost"
        type="button"
        (click)="ref.close()"
        i18n="@@common.cancel"
      >
        Cancel
      </button>
      <button
        dialogActions
        wsButton="primary"
        type="button"
        (click)="ref.close(true)"
        i18n="@@settings.zoneChange"
      >
        Change zone
      </button>
    </ws-dialog>
  `,
})
export class ZoneChangeDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<ZoneChangeData>(DIALOG_DATA);
}
