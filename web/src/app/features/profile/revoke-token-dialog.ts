import { Component, inject } from '@angular/core';

import type { AccessTargetView } from '../../api/generated';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';

export interface RevokeTokenData {
  readonly name: string;
  readonly target: AccessTargetView;
}

/** Confirms revoking an access token (closes with true). */
@Component({
  selector: 'ws-revoke-token-dialog',
  imports: [Button, DialogLayout],
  template: `
    <ws-dialog [heading]="heading">
      @if (data.target.kind === 'Wallet') {
        <p class="form-note" i18n="@@accessToken.revokeText">
          Clients with this token lose access to “{{ data.target.walletName }}” at once. This cannot
          be undone: to connect again, create another token.
        </p>
      } @else {
        <p class="form-note" i18n="@@accessToken.revokeTextAdmin">
          Clients with this token lose access to administration at once. This cannot be undone: to
          connect again, create another token.
        </p>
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
      <button dialogActions wsButton="danger" type="button" (click)="ref.close(true)">
        <span i18n="@@accessToken.revoke">Revoke</span>
      </button>
    </ws-dialog>
  `,
})
export class RevokeTokenDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<RevokeTokenData>(DIALOG_DATA);
  protected readonly heading = $localize`:@@accessToken.revokeHeading:Revoke the token “${this.data.name}:name:”?`;
}
