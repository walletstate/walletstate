import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';

export interface DeleteEntryData {
  /** The entry as the person knows it: its description or kind. */
  readonly title: string;
  /** What it moved, as shown in lists: «−810,74 ₴». */
  readonly amounts: string;
}

/** Confirms deleting an entry (closes with true) and names what follows: it leaves balances and registers, its history stays. */
@Component({
  selector: 'ws-delete-entry-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@entry.deleteHeading" heading="Delete the entry?">
      <p class="form-note" i18n="@@entry.deleteText">
        “{{ data.title }}”, {{ data.amounts }}, will disappear from balances and registers.
      </p>
      <p class="form-note" i18n="@@entry.deleteNote">
        It cannot be restored; the history of versions stays.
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
        <span i18n="@@entry.delete">Delete</span>
      </button>
    </ws-dialog>
  `,
})
export class DeleteEntryDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<DeleteEntryData>(DIALOG_DATA);
}
