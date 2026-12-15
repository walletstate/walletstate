import { Component, inject, signal } from '@angular/core';
import { FormField, form, minLength, submit, validate } from '@angular/forms/signals';

import { AdminApi, type SetPassword, type User } from '../../api/generated';
import { serverErrors } from '../../core/errors/server-errors';
import { request } from '../../core/http/api-result';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';

export interface SetPasswordData {
  readonly user: User;
}

/** An administrator gives a user a new password; closes with true once it is set. */
@Component({
  selector: 'ws-set-password-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, Input],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog [heading]="heading">
        <div class="page-stack">
          <ws-field
            i18n-label="@@users.newPassword"
            label="New password"
            for="set-password-new"
            i18n-hint="@@profile.newPasswordHint"
            hint="From 8 to 128 characters."
            [field]="form.newPassword"
          >
            <input
              wsInput
              id="set-password-new"
              type="password"
              autocomplete="new-password"
              [formField]="form.newPassword"
              [wsInvalid]="form.newPassword().touched() && form.newPassword().invalid()"
            />
          </ws-field>
          <ws-field
            i18n-label="@@users.repeatPassword"
            label="Repeat the password"
            for="set-password-repeat"
            [field]="form.repeatPassword"
          >
            <input
              wsInput
              id="set-password-repeat"
              type="password"
              autocomplete="new-password"
              [formField]="form.repeatPassword"
              [wsInvalid]="form.repeatPassword().touched() && form.repeatPassword().invalid()"
            />
          </ws-field>
          <p class="form-note">{{ note }}</p>
          @if (formError(); as message) {
            <p class="form-error" role="alert"><ws-icon name="alert" [size]="16" />{{ message }}</p>
          }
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
          type="submit"
          [disabled]="form().submitting()"
          i18n="@@users.setPassword"
        >
          Set password
        </button>
      </ws-dialog>
    </form>
  `,
})
export class SetPasswordDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly data = inject<SetPasswordData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);

  protected readonly heading = $localize`:@@users.setPasswordHeading:Set a password for ${this.data.user.username}:login:`;
  protected readonly note = $localize`:@@users.setPasswordNote:${this.data.user.displayName}:name: will be signed out of all devices and will sign in with this password. Pass it on separately.`;

  protected readonly model = signal<SetPassword & { repeatPassword: string }>({
    newPassword: '',
    repeatPassword: '',
  });
  protected readonly form = form(this.model, (p) => {
    minLength(p.newPassword, 8, {
      message: $localize`:@@profile.passwordMinLength:The password must have at least 8 characters.`,
    });
    validate(p.repeatPassword, ({ value, valueOf }) =>
      value() === valueOf(p.newPassword)
        ? null
        : {
            kind: 'passwordMismatch',
            message: $localize`:@@profile.passwordMismatch:The passwords do not match.`,
          },
    );
  });

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await request(
        this.api.setUserPassword(this.data.user.id, { newPassword: this.model().newPassword }),
      );
      if (r.ok) {
        this.ref.close(true);
        return undefined;
      }
      return serverErrors(r.failure, { fields: { newPassword: this.form.newPassword } });
    });
  }
}
