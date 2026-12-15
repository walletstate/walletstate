import { Component, inject } from '@angular/core';

import { Button } from '../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../ui/dialog/dialog';

export interface HalfLine {
  readonly title: string;
  readonly sub: string;
  readonly amount: string;
  readonly positive: boolean;
}

export interface UndoMergeData {
  /** What the transfer moved, as shown in lists. */
  readonly amount: string;
  /** The two entries the merge made of: null when their history could not be read. */
  readonly halves: readonly HalfLine[] | null;
  /** Whether the transfer was changed after the merge. */
  readonly edited: boolean;
}

/** Confirms undoing a merge (closes with true) and shows what comes back and what is dropped. */
@Component({
  selector: 'ws-undo-merge-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog i18n-heading="@@unsorted.undoHeading" heading="Unmerge the transfer?">
      <div class="page-stack">
        <p class="un-text" i18n="@@unsorted.undoText">
          Instead of the transfer of {{ data.amount }} there will be two entries again, both in
          “Unsorted”:
        </p>
        @if (data.halves; as halves) {
          <div class="card list">
            @for (h of halves; track $index) {
              <div class="row">
                <div class="row-main">
                  <div class="row-title">{{ h.title }}</div>
                  <div class="row-sub">{{ h.sub }}</div>
                </div>
                <div class="row-amt">
                  <span class="amount" [class.amt-pos]="h.positive" [class.amt-neg]="!h.positive">{{
                    h.amount
                  }}</span>
                </div>
              </div>
            }
          </div>
        }
        <p class="un-text un-text-soft">
          @if (data.edited) {
            <span i18n="@@unsorted.undoEdited"
              >The transfer was changed after the merge: those changes stay only in its
              history.</span
            >
            {{ ' ' }}
          }
          <span i18n="@@unsorted.undoDismissed">This pair will not be proposed again.</span>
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
      <button dialogActions wsButton="primary" type="button" (click)="ref.close(true)">
        <span i18n="@@unsorted.undo">Unmerge</span>
      </button>
    </ws-dialog>
  `,
})
export class UndoMergeDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<UndoMergeData>(DIALOG_DATA);
}
