import { Clipboard } from '@angular/cdk/clipboard';
import { Component, computed, inject } from '@angular/core';

import type { InviteView } from '../../api/generated';
import { dayKey, dayText, timeOf } from '../../core/entries/entry-time';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Toasts } from '../../ui/toast/toast';

/** `K7MPQ2RTX9AB` as `K7MP-Q2RT-X9AB`. */
export function groupCode(code: string): string {
  return (code.match(/.{1,4}/g) ?? []).join('-');
}

/** The invitation just created: its code (shown once), when it stops working, and copying the link or the code. */
@Component({
  selector: 'ws-invite-dialog',
  imports: [Button, DialogLayout, Icon],
  template: `
    <ws-dialog i18n-heading="@@invite.heading" heading="Wallet invitation" stackActions>
      <div class="page-stack">
        <p
          class="invite-code"
          role="group"
          i18n-aria-label="@@invite.codeLabel"
          aria-label="Invitation code"
        >
          {{ grouped() }}
        </p>
        <p class="invite-until" i18n="@@invite.until">
          Valid until <b>{{ until() }}</b> and works once.
        </p>
        <p class="form-note" i18n="@@invite.note">
          Send the link or the code now: they are not shown after you close this window. If you miss
          it, create a new invitation.
        </p>
      </div>
      <button dialogActions wsButton="ghost" type="button" (click)="copyCode()">
        <ws-icon name="copy" [size]="16" />
        <span i18n="@@invite.copyCode">Copy code</span>
      </button>
      <button dialogActions wsButton="primary" type="button" (click)="copyLink()">
        <ws-icon name="link" [size]="16" />
        <span i18n="@@invite.copyLink">Copy link</span>
      </button>
    </ws-dialog>
  `,
})
export class InviteDialog {
  private readonly invite = inject<InviteView>(DIALOG_DATA);
  private readonly wallets = inject(Wallets);
  private readonly clipboard = inject(Clipboard);
  private readonly toasts = inject(Toasts);

  protected readonly grouped = computed(() => groupCode(this.invite.code));
  /** «13 грудня, 14:05» in the wallet's zone. */
  protected readonly until = computed(() => {
    const zone = this.wallets.zone();
    const year = Number(dayKey(Date.now(), zone).slice(0, 4));
    return `${dayText(dayKey(this.invite.validTo, zone), year)}, ${timeOf(this.invite.validTo, zone)}`;
  });

  protected copyLink(): void {
    this.copy(
      `${location.origin}/join#${this.grouped()}`,
      $localize`:@@invite.linkCopied:Link copied`,
      $localize`:@@invite.linkCopiedText:Send it to the person you are inviting`,
    );
  }

  protected copyCode(): void {
    this.copy(
      this.grouped(),
      $localize`:@@invite.codeCopied:Code copied`,
      $localize`:@@invite.codeCopiedText:Send it to the person you are inviting`,
    );
  }

  private copy(text: string, title: string, note: string): void {
    if (this.clipboard.copy(text)) this.toasts.show('ok', title, note);
    else
      this.toasts.show(
        'err',
        $localize`:@@invite.copyFailed:Could not copy`,
        $localize`:@@invite.copyFailedText:Select the code in the window and copy it by hand`,
      );
  }
}
