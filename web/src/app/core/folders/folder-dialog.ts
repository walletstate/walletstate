import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';

import type { CreateFolderError, FolderView, RenameFolderError } from '../../api/generated';
import type { ApiResult } from '../http/api-result';
import { serverErrors } from '../errors/server-errors';
import { ruleText } from '../errors/rule-text';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input } from '../../ui/field/field';
import { Toasts } from '../../ui/toast/toast';
import { folderFailureToast, leavesDialog } from './folder-failure';
import type { FoldersStore } from './folders-store';

export const MaxNameLength = 64;

/** `create` under `parent` (null: top level), or `rename` of `folder`. */
export type FolderDialogData =
  | { readonly mode: 'create'; readonly store: FoldersStore; readonly parent: FolderView | null }
  | { readonly mode: 'rename'; readonly store: FoldersStore; readonly folder: FolderView };

/** The folder dialog closes with the saved folder. */
@Component({
  selector: 'ws-folder-dialog',
  imports: [Button, DialogLayout, Field, FormField, Input],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog [heading]="heading">
        @if (subtitle(); as text) {
          <p class="form-note">{{ text }}</p>
        }
        <ws-field
          i18n-label="@@folder.name"
          label="Name"
          for="folder-name"
          i18n-hint="@@folder.nameHint"
          hint="Up to 64 characters."
          [field]="form.name"
        >
          <input
            wsInput
            id="folder-name"
            autocomplete="off"
            [formField]="form.name"
            [wsInvalid]="form.name().touched() && form.name().invalid()"
          />
        </ws-field>
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.cancel"
        >
          Cancel
        </button>
        <button dialogActions wsButton="primary" type="submit" [disabled]="form().submitting()">
          @if (data.mode === 'create') {
            <span i18n="@@folder.create">Create</span>
          } @else {
            <span i18n="@@folder.save">Save</span>
          }
        </button>
      </ws-dialog>
    </form>
  `,
})
export class FolderDialog {
  protected readonly ref = inject<DialogRef<FolderView>>(DialogRef);
  protected readonly data = inject<FolderDialogData>(DIALOG_DATA);
  private readonly toasts = inject(Toasts);

  protected readonly heading =
    this.data.mode === 'rename'
      ? $localize`:@@folder.renameHeading:Rename folder`
      : this.data.parent
        ? $localize`:@@folder.newSubHeading:New subfolder`
        : $localize`:@@folder.newHeading:New folder`;
  protected readonly subtitle = computed(() => {
    const parent = this.data.mode === 'create' ? this.data.parent : null;
    return parent ? $localize`:@@folder.inFolder:In folder “${parent.name}:name:”` : null;
  });

  private readonly model = signal({
    name: this.data.mode === 'rename' ? this.data.folder.name : '',
  });
  protected readonly form = form(this.model, (p) => {
    validate(p.name, ({ value }) => {
      const length = value().trim().length;
      if (length === 0)
        return { kind: 'required', message: $localize`:@@folder.nameRequired:Enter a name.` };
      return length > MaxNameLength
        ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxNameLength }) }
        : null;
    });
  });

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const name = this.model().name.trim();
      const data = this.data;
      const r: ApiResult<FolderView, CreateFolderError | RenameFolderError> =
        data.mode === 'create'
          ? await data.store.create(data.parent?.id ?? null, name)
          : await data.store.rename(data.folder.id, name);
      if (!r.ok) {
        if (leavesDialog(r.failure)) {
          this.ref.close();
          folderFailureToast(
            this.toasts,
            data.mode === 'create'
              ? $localize`:@@folder.createFailed:Could not create`
              : $localize`:@@folder.renameFailed:Could not rename`,
            r.failure,
            data.store.kind,
          );
          return undefined;
        }
        return serverErrors(r.failure, {
          codes: { FolderNameTaken: this.form.name },
          fields: { name: this.form.name },
        });
      }
      this.ref.close(r.value);
      if (data.mode === 'create') {
        const created = r.value.name;
        const parent = data.parent?.name;
        this.toasts.show(
          'ok',
          $localize`:@@folder.created:Folder created`,
          parent
            ? $localize`:@@folder.createdIn:“${created}:name:” in “${parent}:parent:”`
            : $localize`:@@folder.createdTop:“${created}:name:”`,
        );
      }
      return undefined;
    });
  }
}
