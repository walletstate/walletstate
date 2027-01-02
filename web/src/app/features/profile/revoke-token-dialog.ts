import { Component, inject } from '@angular/core';

import type { AccessTargetView } from '../../api/generated';
import { ConfirmActions } from '../../ui/dialog/confirm-actions';
import { DIALOG_DATA, DialogLayout } from '../../ui/dialog/dialog';

export interface RevokeTokenData {
  readonly name: string;
  readonly target: AccessTargetView;
}

/** Confirms revoking an access token (closes with true). */
@Component({
  selector: 'ws-revoke-token-dialog',
  imports: [ConfirmActions, DialogLayout],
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
      <ws-confirm-actions
        dialogActions
        danger
        i18n-confirm="@@accessToken.revoke"
        confirm="Revoke"
      />
    </ws-dialog>
  `,
})
export class RevokeTokenDialog {
  protected readonly data = inject<RevokeTokenData>(DIALOG_DATA);
  protected readonly heading = $localize`:@@accessToken.revokeHeading:Revoke the token “${this.data.name}:name:”?`;
}
