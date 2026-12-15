import { Component, inject, OnDestroy, signal } from '@angular/core';
import { FormField, form, submit } from '@angular/forms/signals';

import { AdminApi, type IconPurpose, type IconView } from '../../api/generated';
import { serverErrors } from '../../core/errors/server-errors';
import { request } from '../../core/http/api-result';
import { badFileText, fileSummary, iconType } from '../../core/icons/icon-text';
import { fileBase64 } from '../../core/icons/icons-store';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { KeywordInput } from '../../ui/keyword-input/keyword-input';
import { PurposePills } from '../../ui/purpose-pills/purpose-pills';
import { Toasts } from '../../ui/toast/toast';

export interface GlobalIconUploadData {
  readonly file: File;
}

/** Uploads a global icon with its purposes and keywords; closes with the icon the server returned. */
@Component({
  selector: 'ws-global-icon-upload-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, KeywordInput, PurposePills],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog i18n-heading="@@icons.admin.uploadHeading" heading="Upload a global icon">
        <div class="pic-file">
          <div class="pic-preview">
            @if (preview) {
              <img class="ent-icon" [src]="preview" alt="" />
            }
          </div>
          <div class="pic-file-meta">
            <span class="mono">{{ data.file.name }}</span>
            <span>{{ summary }}</span>
          </div>
        </div>
        <ws-field i18n-label="@@icons.purposes" label="Purposes" [field]="form.purposes">
          <ws-purpose-pills
            i18n-label="@@icons.purposes"
            label="Purposes"
            [formField]="form.purposes"
          />
        </ws-field>
        <ws-field
          i18n-label="@@icons.keywords"
          label="Keywords"
          for="global-icon-upload-keywords"
          i18n-hint="@@icons.admin.keywordsHint"
          hint="Enter or a comma adds a word. The first word is the tooltip of the icon."
          [field]="form.keywords"
        >
          <ws-keyword-input
            inputId="global-icon-upload-keywords"
            i18n-label="@@icons.newKeyword"
            label="New keyword"
            [formField]="form.keywords"
          />
        </ws-field>
        @if (formError(); as message) {
          <p class="form-error" role="alert"><ws-icon name="alert" [size]="16" />{{ message }}</p>
        }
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
          <span i18n="@@icons.admin.uploadAction">Upload</span>
        </button>
      </ws-dialog>
    </form>
  `,
})
export class GlobalIconUploadDialog implements OnDestroy {
  protected readonly ref = inject<DialogRef<IconView>>(DialogRef);
  protected readonly data = inject<GlobalIconUploadData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly toasts = inject(Toasts);

  protected readonly preview =
    typeof URL.createObjectURL === 'function' ? URL.createObjectURL(this.data.file) : '';
  protected readonly summary = fileSummary(this.data.file);

  private readonly model = signal<{
    purposes: readonly IconPurpose[];
    keywords: readonly string[];
  }>({ purposes: [], keywords: [] });
  protected readonly form = form(this.model);

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  ngOnDestroy(): void {
    if (this.preview && typeof URL.revokeObjectURL === 'function')
      URL.revokeObjectURL(this.preview);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const m = this.model();
      const r = await request(
        this.api.uploadGlobalIcon({
          contentType: iconType(this.data.file),
          content: await fileBase64(this.data.file),
          purposes: [...m.purposes],
          keywords: [...m.keywords],
        }),
      );
      if (!r.ok) {
        const body = r.failure.kind === 'api' ? r.failure.body : null;
        if (body?.error === 'IconLimitReached')
          return [
            {
              kind: 'server',
              message: $localize`:@@icons.admin.limit:There are already 1000 global icons.`,
            },
          ];
        const fields =
          body?.error === 'ValidationFailed' ? body.details.fields.map((v) => v.field) : [];
        if (fields.some((f) => f === 'content' || f === 'contentType'))
          return [{ kind: 'server', message: badFileText() }];
        return serverErrors(r.failure, {
          fields: { purposes: this.form.purposes, keywords: this.form.keywords },
        });
      }
      this.ref.close(r.value);
      this.toasts.show('ok', $localize`:@@icons.admin.uploaded:Icon uploaded`);
      return undefined;
    });
  }
}
