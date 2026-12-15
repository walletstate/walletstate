import { Injectable, inject, signal } from '@angular/core';

import type { AccountId, EntryView } from '../../api/generated';
import { type DialogRef, Dialogs } from '../../ui/dialog/dialog';
import { EntryLookups } from './entry-lookups';
import { completionOf, formOf } from './entry-shape';
import { EntryDialog, type EntryDialogData } from './entry-dialog';

/** Opens the entry dialog; the shell's «Нова операція» does it from anywhere, with the account of the page that has one. */
@Injectable({ providedIn: 'root' })
export class NewEntry {
  private readonly dialogs = inject(Dialogs);
  private readonly lookups = inject(EntryLookups);

  /** The account whose page is open: a new entry starts with it chosen. */
  readonly account = signal<AccountId | null>(null);

  open(): DialogRef<EntryView> {
    const account = this.account();
    return this.dialogs.open<EntryView, EntryDialogData>(EntryDialog, {
      mode: 'create',
      ...(account ? { account } : {}),
    });
  }

  edit(entry: EntryView): DialogRef<EntryView> {
    const index = this.lookups.index();
    const completing = !formOf(entry, index) && completionOf(entry, index) !== null;
    return this.dialogs.open<EntryView, EntryDialogData>(
      EntryDialog,
      { mode: 'edit', entry },
      completing ? { autoFocus: '#entry-category' } : {},
    );
  }
}
