import { Component, inject, signal } from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';

import type { CreateDashboardError, DashboardView } from '../../api/generated';
import { ruleText } from '../../core/errors/rule-text';
import { serverErrors } from '../../core/errors/server-errors';
import type { ApiResult } from '../../core/http/api-result';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';

export const MaxNameLength = 64;

export interface DashboardNameData {
  readonly heading: string;
  /** The words on the button that creates. */
  readonly action: string;
  readonly name: string;
  /** Creates the dashboard with the name; the dialog closes with it. */
  readonly create: (name: string) => Promise<ApiResult<DashboardView, CreateDashboardError>>;
}

/** Asks for the name of a new dashboard and creates it (closes with the dashboard). */
@Component({
  selector: 'ws-dashboard-name-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, Input],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog [heading]="data.heading">
        <ws-field
          i18n-label="@@dash.nameLabel"
          label="Name"
          for="dashboard-name"
          i18n-hint="@@dash.nameHint"
          hint="Up to 64 characters."
          [field]="form.name"
        >
          <input
            wsInput
            id="dashboard-name"
            cdkFocusInitial
            autocomplete="off"
            [formField]="form.name"
            [wsInvalid]="form.name().touched() && form.name().invalid()"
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
          {{ data.action }}
        </button>
      </ws-dialog>
    </form>
  `,
})
export class DashboardNameDialog {
  protected readonly ref = inject<DialogRef<DashboardView>>(DialogRef);
  protected readonly data = inject<DashboardNameData>(DIALOG_DATA);

  private readonly model = signal({ name: this.data.name });
  protected readonly form = form(this.model, (p) => {
    validate(p.name, ({ value }) => {
      const length = value().trim().length;
      if (length === 0)
        return { kind: 'required', message: $localize`:@@dash.nameRequired:Enter a name.` };
      return length > MaxNameLength
        ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxNameLength }) }
        : null;
    });
  });

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await this.data.create(this.model().name.trim());
      if (!r.ok) return serverErrors(r.failure, { fields: { name: this.form.name } });
      this.ref.close(r.value);
      return undefined;
    });
  }
}
