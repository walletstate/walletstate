import { CdkMenu, CdkMenuItem, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';

import type { WalletId } from '../api/generated';
import { errorText } from '../core/errors/error-text';
import { UnsavedChanges } from '../core/page/unsaved-changes';
import { Wallets, initials } from '../core/wallet/wallets';
import { CreateWalletDialog } from '../features/wallets/create-wallet-dialog';
import { Chip } from '../ui/chip/chip';
import { Dialogs } from '../ui/dialog/dialog';
import { Icon } from '../ui/icon/icon';
import { Toasts } from '../ui/toast/toast';

@Component({
  selector: 'ws-wallet-switcher',
  imports: [CdkMenu, CdkMenuItem, CdkMenuItemRadio, CdkMenuTrigger, Chip, Icon],
  template: `
    <button
      type="button"
      class="wallet-switch"
      [cdkMenuTriggerFor]="menu"
      [attr.aria-label]="label()"
    >
      @if (wallets.current(); as current) {
        <ws-chip tone="accent" size="sm">{{ chip(current.name) }}</ws-chip>
        <span class="wallet-switch-label">
          <small i18n="@@wallet.label">Wallet</small><span>{{ current.name }}</span>
        </span>
      }
      <ws-icon name="caret" [size]="16" [stroke]="2" />
    </button>
    <ng-template #menu>
      <div class="menu menu-wide" cdkMenu>
        <div class="menu-label" i18n="@@wallet.list">Wallets</div>
        @for (w of wallets.list() ?? []; track w.id) {
          <button
            type="button"
            class="menu-item wallet-item"
            cdkMenuItemRadio
            [cdkMenuItemChecked]="w.id === wallets.current()?.id"
            (cdkMenuItemTriggered)="switchTo(w.id)"
          >
            <ws-chip [tone]="w.id === wallets.current()?.id ? 'accent' : 'neutral'" size="sm">{{
              chip(w.name)
            }}</ws-chip>
            {{ w.name }}
            @if (w.id === wallets.current()?.id) {
              <ws-icon class="check" name="check" [size]="16" [stroke]="2" />
            }
          </button>
        }
        <div class="menu-sep"></div>
        <button type="button" class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="create()">
          <ws-icon name="plus" [size]="16" [stroke]="2" />
          <span i18n="@@wallet.create">Create wallet</span>
        </button>
        <button type="button" class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="join()">
          <ws-icon name="join" [size]="16" [stroke]="2" />
          <span i18n="@@wallet.join">Join by code</span>
        </button>
      </div>
    </ng-template>
  `,
  host: { style: 'display: contents' },
})
export class WalletSwitcher {
  protected readonly wallets = inject(Wallets);
  private readonly dialogs = inject(Dialogs);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly unsaved = inject(UnsavedChanges);

  protected readonly label = computed(() => {
    const name = this.wallets.current()?.name ?? '';
    return $localize`:@@wallet.switch:Wallet: ${name}:name:. Change wallet`;
  });

  protected chip(name: string): string {
    return initials(name);
  }

  protected async switchTo(id: WalletId): Promise<void> {
    if (id === this.wallets.current()?.id) return;
    if (!(await this.unsaved.canLeave())) return;
    const r = await this.wallets.enter(id);
    if (!r.ok) {
      this.toasts.show('err', errorText(r.failure).message);
      await this.wallets.load();
      return;
    }
    await this.router.navigateByUrl(this.router.url, { onSameUrlNavigation: 'reload' });
  }

  protected async create(): Promise<void> {
    if (!(await this.unsaved.canLeave())) return;
    this.dialogs.open(CreateWalletDialog);
  }

  protected join(): void {
    void this.router.navigateByUrl('/join');
  }
}
