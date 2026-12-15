import { Component, inject, signal } from '@angular/core';
import { FormField, form, maxLength, submit } from '@angular/forms/signals';

import type { FolderId, WalletAssetView } from '../../api/generated';
import { MaxNameLength } from '../../core/folders/folder-dialog';
import { SessionStore } from '../../core/auth/session';
import { IconsStore } from '../../core/icons/icons-store';
import { serverErrors } from '../../core/errors/server-errors';
import { ruleText } from '../../core/errors/rule-text';
import { walletAssetName } from '../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { IconPicker } from '../../ui/icon-picker/icon-picker';
import { Toasts } from '../../ui/toast/toast';
import { leavingCodes, walletAssetFailureToast } from './asset-failure';
import type { AssetTree } from './wallet-asset-tree';

export interface WalletAssetDialogData {
  readonly asset: WalletAssetView;
  readonly tree: AssetTree;
}

/** «Налаштувати»: the name an asset goes by in the wallet and its folder; closes with the saved wallet asset. */
@Component({
  selector: 'ws-wallet-asset-dialog',
  imports: [Button, DialogLayout, Field, FormField, IconPicker, Input, Select],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog i18n-heading="@@walletAsset.configureHeading" heading="Configure asset" wide>
        <p class="form-note">
          <span class="mono">{{ data.asset.asset.ticker }}</span> · {{ data.asset.asset.name }}
        </p>
        <ws-field
          i18n-label="@@walletAsset.displayName"
          label="Name in the wallet"
          for="wallet-asset-name"
          i18n-hint="@@walletAsset.displayNameHint"
          hint="Optional. Empty means the name from the catalogue."
          [field]="form.displayName"
        >
          <input
            wsInput
            id="wallet-asset-name"
            autocomplete="off"
            [attr.placeholder]="data.asset.asset.name"
            [formField]="form.displayName"
            [wsInvalid]="form.displayName().touched() && form.displayName().invalid()"
          />
        </ws-field>
        <ws-field i18n-label="@@walletAsset.folder" label="Folder" for="wallet-asset-folder">
          <select wsSelect id="wallet-asset-folder" [formField]="form.folder">
            <option value="" i18n="@@account.topLevel">Top level</option>
            @for (choice of choices; track choice.id) {
              <option [value]="choice.id">{{ choice.path }}</option>
            }
          </select>
        </ws-field>
        <ws-field
          i18n-label="@@icon.label"
          label="Icon"
          for="wallet-asset-icon"
          [field]="form.icon"
        >
          <ws-icon-picker
            inputId="wallet-asset-icon"
            purpose="Assets"
            [icons]="icons.list()"
            [actions]="icons.actions"
            [formField]="form.icon"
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
          <span i18n="@@account.save">Save</span>
        </button>
      </ws-dialog>
    </form>
  `,
})
export class WalletAssetDialog {
  protected readonly ref = inject<DialogRef<WalletAssetView>>(DialogRef);
  protected readonly data = inject<WalletAssetDialogData>(DIALOG_DATA);
  private readonly store = inject(WalletAssetsStore);
  private readonly toasts = inject(Toasts);
  private readonly session = inject(SessionStore);
  protected readonly icons = inject(IconsStore);

  protected readonly choices = this.data.tree.folderChoices();

  private readonly model = signal({
    displayName: this.data.asset.displayName ?? '',
    folder: this.data.asset.folder ?? '',
    icon: (this.data.asset.icon ?? null) as string | null,
  });
  protected readonly form = form(this.model, (p) => {
    maxLength(p.displayName, MaxNameLength, {
      message: ruleText({ kind: 'maxLength', maxLength: MaxNameLength }),
    });
  });

  constructor() {
    this.icons.enter(this.session.session()?.walletId ?? null);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const m = this.model();
      const asset = this.data.asset;
      const r = await this.store.update(asset.asset.id, {
        folder: (m.folder || null) as FolderId | null,
        displayName: m.displayName.trim() || null,
        icon: m.icon,
      });
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (leavingCodes.includes(code)) {
          this.ref.close();
          walletAssetFailureToast(
            this.toasts,
            $localize`:@@walletAsset.saveFailed:Could not save`,
            r.failure,
          );
          return undefined;
        }
        return serverErrors(r.failure, {
          codes: { IconNotFound: this.form.icon },
          fields: {
            displayName: this.form.displayName,
            folder: this.form.folder,
            icon: this.form.icon,
          },
        });
      }
      this.ref.close(r.value);
      const name = walletAssetName(r.value);
      this.toasts.show(
        'ok',
        $localize`:@@account.saved:Changes saved`,
        $localize`:@@account.quoted:“${name}:name:”`,
      );
      return undefined;
    });
  }
}
