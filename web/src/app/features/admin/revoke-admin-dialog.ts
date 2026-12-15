import { Component, inject, signal } from '@angular/core';

import { AdminApi, type User } from '../../api/generated';
import { errorText } from '../../core/errors/error-text';
import { request } from '../../core/http/api-result';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';

export interface RevokeAdminData {
  readonly user: User;
  /** The caller revokes their own role. */
  readonly own: boolean;
}

/** Confirms taking the administrator role; closes with the changed user. The last administrator is told why not, in place. */
@Component({
  selector: 'ws-revoke-admin-dialog',
  imports: [Button, DialogLayout, Icon],
  template: `
    <ws-dialog [heading]="heading">
      <div class="page-stack">
        <p class="form-note">{{ text }}</p>
        @if (refusal(); as message) {
          <div class="pic-error" role="alert">
            <ws-icon name="alert" [size]="16" /><span>{{ message }}</span>
          </div>
        }
      </div>
      @if (refusal()) {
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.close"
        >
          Close
        </button>
      } @else {
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.cancel"
        >
          Cancel
        </button>
      }
      @if (!refusal()) {
        <button
          dialogActions
          wsButton="danger"
          type="button"
          [disabled]="busy()"
          (click)="revoke()"
        >
          <span i18n="@@users.revokeConfirm">Revoke</span>
        </button>
      }
    </ws-dialog>
  `,
})
export class RevokeAdminDialog {
  protected readonly ref = inject<DialogRef<User>>(DialogRef);
  private readonly data = inject<RevokeAdminData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);

  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly heading = this.data.own
    ? $localize`:@@users.revokeOwnHeading:Revoke your administrator role?`
    : $localize`:@@users.revokeHeading:Revoke the administrator role from ${this.data.user.displayName}:name:?`;
  protected readonly text = this.data.own
    ? $localize`:@@users.revokeOwnText:You will no longer be able to open Administration.`
    : $localize`:@@users.revokeText:${this.data.user.displayName}:name: will no longer manage global assets, icons and users. Their wallets will not change.`;

  protected async revoke(): Promise<void> {
    this.busy.set(true);
    const r = await request(this.api.setUserRole(this.data.user.id, { role: 'User' }));
    this.busy.set(false);
    if (r.ok) this.ref.close(r.value);
    else this.refusal.set(errorText(r.failure).message);
  }
}
