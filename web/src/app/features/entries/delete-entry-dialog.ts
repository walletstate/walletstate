import { Component, inject } from '@angular/core';

import { ConfirmActions } from '../../ui/dialog/confirm-actions';
import { DIALOG_DATA, DialogLayout } from '../../ui/dialog/dialog';

export interface DeleteEntryData {
  /** The entry as the person knows it: its description or kind. */
  readonly title: string;
  /** What it moved, as shown in lists: «−810,74 ₴». */
  readonly amounts: string;
}

/** Confirms deleting an entry (closes with true) and names what follows: it leaves balances and registers, its history stays. */
@Component({
  selector: 'ws-delete-entry-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@entry.deleteHeading" heading="Delete the entry?">
      <p class="form-note" i18n="@@entry.deleteText">
        “{{ data.title }}”, {{ data.amounts }}, will disappear from balances and registers.
      </p>
      <p class="form-note" i18n="@@entry.deleteNote">
        It cannot be restored; the history of versions stays.
      </p>
      <ws-confirm-actions dialogActions danger i18n-confirm="@@entry.delete" confirm="Delete" />
    </ws-dialog>
  `,
})
export class DeleteEntryDialog {
  protected readonly data = inject<DeleteEntryData>(DIALOG_DATA);
}
