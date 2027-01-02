import { Component, inject } from '@angular/core';

import { ConfirmActions } from '../../ui/dialog/confirm-actions';
import { DIALOG_DATA, DialogLayout } from '../../ui/dialog/dialog';

export interface DeleteImportData {
  readonly kind: 'lookup' | 'mapper';
  readonly name: string;
}

/** Confirms deleting a lookup or a mapper (closes with true). */
@Component({
  selector: 'ws-delete-import-dialog',
  imports: [ConfirmActions, DialogLayout],
  template: `
    <ws-dialog [heading]="heading">
      <p class="form-note">{{ text }}</p>
      <ws-confirm-actions dialogActions danger i18n-confirm="@@import.delete" confirm="Delete" />
    </ws-dialog>
  `,
})
export class DeleteImportDialog {
  private readonly data = inject<DeleteImportData>(DIALOG_DATA);

  protected readonly heading =
    this.data.kind === 'lookup'
      ? $localize`:@@lookup.deleteHeading:Delete the lookup?`
      : $localize`:@@mapper.deleteHeading:Delete the mapper?`;
  protected readonly text =
    this.data.kind === 'lookup' ? lookupText(this.data.name) : mapperText(this.data.name);
}

const lookupText = (name: string) =>
  $localize`:@@lookup.deleteText:The lookup “${name}:name:” will be deleted. Mappers that use it must be changed first.`;
const mapperText = (name: string) =>
  $localize`:@@mapper.deleteText:The mapper “${name}:name:” will be deleted.`;
