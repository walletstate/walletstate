import { Component, type Signal, inject } from '@angular/core';

import type { TagFilterValue } from '../../core/tags/tag-filter';
import type { TagsStore } from '../../core/tags/tags-store';
import { DIALOG_DATA, DialogRef } from '../dialog/dialog';
import { TagPicker } from './tag-picker';

export interface TagSheetData {
  readonly store: TagsStore;
  readonly value: Signal<TagFilterValue | null>;
  readonly pick: (filter: TagFilterValue | null) => void;
}

/** The tag filter as a bottom sheet (the phone), opened as a dialog: focus goes in, stays in and returns on close. */
@Component({
  selector: 'ws-tag-sheet',
  imports: [TagPicker],
  template: `
    <span class="tag-sheet-grab" aria-hidden="true"></span>
    <ws-tag-picker
      sheet
      [tags]="data.store.list()"
      [status]="data.store.status()"
      [value]="data.value()"
      (pick)="pick($event)"
      (done)="ref.close()"
    />
  `,
  host: { class: 'tag-sheet tag-sheet-docked' },
})
export class TagSheet {
  protected readonly ref = inject<DialogRef<unknown>>(DialogRef);
  protected readonly data = inject<TagSheetData>(DIALOG_DATA);

  protected pick(filter: TagFilterValue | null): void {
    this.data.pick(filter);
    if (!filter) this.ref.close();
  }
}
