import { Component, computed, inject, signal } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import {
  AdminApi,
  type ApiError,
  AssetsApi,
  type AssetView,
  type AssetData,
} from '../../api/generated';
import { Button, IconButton } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { IconPicker } from '../../ui/icon-picker/icon-picker';
import { Toasts } from '../../ui/toast/toast';
import { SessionStore } from '../auth/session';
import { GlobalIconsLibrary } from '../icons/global-icons-library';
import { IconsStore } from '../icons/icons-store';
import { errorText } from '../errors/error-text';
import { serverErrors } from '../errors/server-errors';
import { type ApiResult, request } from '../http/api-result';
import {
  type AssetFormModel,
  type IdentifierRow,
  MaxIdentifiers,
  assetData,
  assetForm,
  assetModel,
  filledRows,
} from './asset-form';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import { assetTypes } from './asset-types';

/** `wallet`: an asset of the current wallet; `global`: an administrator's asset for every wallet. */
export interface AssetDialogData {
  readonly mode: 'wallet' | 'global';
  /** Present when editing. */
  readonly asset?: AssetView;
}

/** The asset dialog: create or edit, closing with the saved asset. */
@Component({
  selector: 'ws-asset-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, IconButton, IconPicker, Input, Select],
  providers: [GlobalIconsLibrary],
  templateUrl: './asset-dialog.html',
})
export class AssetDialog {
  protected readonly ref = inject<DialogRef<AssetView>>(DialogRef);
  protected readonly data = inject<AssetDialogData>(DIALOG_DATA);
  private readonly assets = inject(AssetsApi);
  private readonly admin = inject(AdminApi);
  private readonly toasts = inject(Toasts);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly session = inject(SessionStore);
  private readonly walletIcons = inject(IconsStore);

  /** Only a global asset's dialog reads the admin icons: a member would be refused. */
  private readonly globalIcons = this.data.mode === 'global' ? inject(GlobalIconsLibrary) : null;

  protected readonly types = assetTypes;
  protected readonly maxIdentifiers = MaxIdentifiers;
  protected readonly editing = this.data.asset !== undefined;
  protected readonly global = this.data.mode === 'global';
  protected readonly heading = this.editing
    ? $localize`:@@asset.editHeading:Edit asset`
    : this.global
      ? $localize`:@@asset.newGlobalHeading:New global asset`
      : $localize`:@@asset.newHeading:New asset`;

  /** A global asset picks from the global icons only, through the admin route; a custom one from everything the wallet sees. */
  protected readonly iconList = computed(() =>
    this.globalIcons ? this.globalIcons.list() : this.walletIcons.list(),
  );
  protected readonly iconGlobalHint = $localize`:@@asset.iconGlobalHint:Wallets see it until they choose their own in “Configure”. Only global icons are offered here.`;
  protected readonly iconActions = this.globalIcons
    ? this.globalIcons.actions
    : this.walletIcons.actions;

  protected readonly model = signal<AssetFormModel>(assetModel(this.data.asset));
  protected readonly form = assetForm(this.model, { typeLocked: this.global && this.editing });
  protected readonly typeLockedHint = $localize`:@@asset.typeLockedHint:The type of a global asset is fixed once it is created.`;
  constructor() {
    if (!this.global) this.walletIcons.enter(this.session.session()?.walletId ?? null);
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected addIdentifier(): void {
    this.model.update((m) => ({ ...m, identifiers: [...m.identifiers, { key: '', value: '' }] }));
  }

  protected removeIdentifier(index: number): void {
    this.model.update((m) => ({ ...m, identifiers: m.identifiers.filter((_, i) => i !== index) }));
  }

  /** The first message of a row's key or value, once it was touched. */
  protected rowError(row: FieldTree<IdentifierRow>): string | null {
    for (const field of [row.key(), row.value()]) {
      const message = field.touched() ? field.errors()[0]?.message : undefined;
      if (message) return message;
    }
    return null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await this.send(assetData(this.model()));
      if (!r.ok) {
        if (
          !this.global &&
          r.failure.kind === 'api' &&
          r.failure.body.error === 'WalletAssetLimitReached'
        ) {
          this.ref.close();
          void this.walletAssets.reload();
          this.toasts.show(
            'err',
            $localize`:@@walletAsset.tooMany:Too many assets`,
            errorText(r.failure).message,
          );
          return undefined;
        }
        const f = this.form;
        const rows = this.model().identifiers;
        const filled = [...f.identifiers].filter(
          (_, i) => filledRows(rows.slice(i, i + 1)).length === 1,
        );
        const identifierFields = Object.fromEntries(
          filled.flatMap((row, i) => [
            [`identifiers[${i}].key`, row.key],
            [`identifiers[${i}].value`, row.value],
          ]),
        );
        const failure = r.failure;
        const takenKey =
          failure.kind === 'api' && failure.body.error === 'AssetIdentifierTaken'
            ? failure.body.details.key
            : null;
        const taken = filled.find((row) => row.key().value().trim() === takenKey)?.key;
        return serverErrors(r.failure, {
          codes: { AssetIdentifierTaken: taken, IconNotFound: f.icon, AssetTypeLocked: f.type },
          fields: {
            type: f.type,
            ticker: f.ticker,
            name: f.name,
            symbol: f.symbol,
            scale: f.scale,
            icon: f.icon,
            identifiers: f.identifiers,
            ...identifierFields,
          },
        });
      }
      this.ref.close(r.value);
      const name = r.value.name;
      this.toasts.show(
        'ok',
        this.editing
          ? $localize`:@@asset.saved:Asset “${name}:name:” saved`
          : $localize`:@@asset.added:Asset “${name}:name:” added`,
      );
      return undefined;
    });
  }

  private send(body: AssetData): Promise<ApiResult<AssetView, ApiError>> {
    const asset = this.data.asset;
    if (this.global) {
      return asset
        ? request(this.admin.updateGlobalAsset(asset.id, { ...body, isActive: asset.isActive }))
        : request(this.admin.createGlobalAsset(body));
    }
    return asset
      ? request(this.assets.updateAsset(asset.id, { ...body, isActive: asset.isActive }))
      : request(this.assets.createAsset(body));
  }
}
