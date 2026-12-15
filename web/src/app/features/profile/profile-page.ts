import { Component, inject, signal } from '@angular/core';
import {
  FormField,
  form,
  maxLength,
  minLength,
  required,
  submit,
  validate,
} from '@angular/forms/signals';

import type { ChangePassword, UpdateProfile } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { serverErrors } from '../../core/errors/server-errors';
import { Button } from '../../ui/button/button';
import { Field, Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { Toasts } from '../../ui/toast/toast';
import { AccessTokensSection } from './access-tokens-section';

/** The signed-in user's own account: name and username, the password and the access tokens for AI assistants. */
@Component({
  selector: 'ws-profile-page',
  imports: [AccessTokensSection, Button, Field, FormField, Icon, Input],
  templateUrl: './profile-page.html',
})
export class ProfilePage {
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(Toasts);

  protected readonly profileModel = signal<UpdateProfile>({
    username: this.session.user()?.username ?? '',
    displayName: this.session.user()?.displayName ?? '',
  });
  protected readonly profileForm = form(this.profileModel, (p) => {
    required(p.displayName, {
      message: $localize`:@@profile.displayNameRequired:Enter how others should call you.`,
    });
    maxLength(p.displayName, 64, {
      message: $localize`:@@profile.displayNameMax:The name can have at most 64 characters.`,
    });
    required(p.username, {
      message: $localize`:@@profile.usernameRequired:Enter your username.`,
    });
  });

  /** The request plus `repeatPassword`, which only the form checks and never sends. */
  protected readonly passwordModel = signal<ChangePassword & { repeatPassword: string }>({
    currentPassword: '',
    newPassword: '',
    repeatPassword: '',
  });
  protected readonly passwordForm = form(this.passwordModel, (p) => {
    required(p.currentPassword, {
      message: $localize`:@@profile.currentPasswordRequired:Enter your current password.`,
    });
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

  protected profileError(): string | null {
    return this.profileForm().errors()[0]?.message ?? null;
  }

  protected passwordError(): string | null {
    return this.passwordForm().errors()[0]?.message ?? null;
  }

  protected async saveProfile(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.profileForm, async () => {
      const { username, displayName } = this.profileModel();
      const r = await this.session.updateProfile({ username: username.trim(), displayName });
      if (r.ok) {
        this.profileModel.set({ username: r.value.username, displayName: r.value.displayName });
        this.toasts.show('ok', $localize`:@@profile.saved:Profile saved`);
        return undefined;
      }
      if (r.failure.kind === 'api' && r.failure.body.error === 'UsernameTaken')
        return [
          {
            kind: 'server',
            message: $localize`:@@profile.usernameTaken:This username is already taken.`,
            fieldTree: this.profileForm.username,
          },
        ];
      return serverErrors(r.failure, {
        fields: { username: this.profileForm.username, displayName: this.profileForm.displayName },
      });
    });
  }

  protected async changePassword(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.passwordForm, async () => {
      const { currentPassword, newPassword } = this.passwordModel();
      const r = await this.session.changePassword({ currentPassword, newPassword });
      if (r.ok) {
        this.passwordForm().reset({ currentPassword: '', newPassword: '', repeatPassword: '' });
        this.toasts.show(
          'ok',
          $localize`:@@profile.passwordChanged:Password changed. Other devices need to sign in again.`,
        );
        return undefined;
      }
      if (r.failure.kind === 'api' && r.failure.body.error === 'InvalidCredentials')
        return [
          {
            kind: 'server',
            message: $localize`:@@profile.currentPasswordWrong:The current password is wrong.`,
            fieldTree: this.passwordForm.currentPassword,
          },
        ];
      return serverErrors(r.failure, {
        fields: {
          currentPassword: this.passwordForm.currentPassword,
          newPassword: this.passwordForm.newPassword,
        },
      });
    });
  }
}
