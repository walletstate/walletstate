import { Injectable, computed, inject } from '@angular/core';

import {
  type AssetId,
  type DisableAssetError,
  type EnableAssetError,
  type FolderId,
  type MoveWalletAssetError,
  type UpdateWalletAssetBody,
  type UpdateWalletAssetError,
  type WalletAssetView,
  WalletAssetsApi,
} from '../../api/generated';
import { placed } from '../folders/folder-leaves';
import { type ApiResult, request } from '../http/api-result';
import { walletAssetPlacing } from './wallet-asset-order';
import { WalletList } from '../wallet/wallet-data';

/** Codes after which nothing changed on the server, so there is no reason to load the list again. */
const unchanged: readonly string[] = [
  'DisplayAssetCannotBeDisabled',
  'WalletAssetLimitReached',
  'IconNotFound',
];

/**
 * The assets enabled in the current wallet (disabled ones included): loads them, applies changes and heals a stale
 * list. The assets page, the asset's page and the account dialog's picker share it.
 */
@Injectable({ providedIn: 'root' })
export class WalletAssetsStore extends WalletList<WalletAssetView> {
  private readonly api = inject(WalletAssetsApi);

  /** The enabled assets, in the wallet's order (folder, then position). */
  readonly active = computed(() => this.list().filter((w) => w.isActive));

  /** The wallet asset of a catalogue asset, enabled or disabled; undefined while the wallet never enabled it. */
  of(asset: AssetId): WalletAssetView | undefined {
    return this.list().find((w) => w.asset.id === asset);
  }

  protected fetch() {
    return request(this.api.listWalletAssets());
  }

  /** Enables an asset (or enables a disabled one again); a new one goes last at the top level. */
  async enable(asset: AssetId): Promise<ApiResult<WalletAssetView, EnableAssetError>> {
    const r = await request(this.api.enableAsset({ asset }));
    if (r.ok) this.upsert(r.value);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async update(
    asset: AssetId,
    body: UpdateWalletAssetBody,
  ): Promise<ApiResult<WalletAssetView, UpdateWalletAssetError>> {
    const r = await request(this.api.updateWalletAsset(asset, body));
    if (r.ok) await this.reload();
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async move(
    asset: AssetId,
    folder: FolderId | null,
    index: number,
  ): Promise<ApiResult<WalletAssetView, MoveWalletAssetError>> {
    const before = this.list();
    const view = before.find((w) => w.asset.id === asset);
    return this.moved(view ? placed(before, view, folder, index, walletAssetPlacing) : before, () =>
      request(this.api.moveWalletAsset(asset, { folder, index })),
    );
  }

  async disable(asset: AssetId): Promise<ApiResult<WalletAssetView, DisableAssetError>> {
    const r = await request(this.api.disableAsset(asset));
    if (r.ok) this.upsert(r.value);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  private upsert(view: WalletAssetView): void {
    this.list.update((l) =>
      l.some((w) => w.asset.id === view.asset.id)
        ? l.map((w) => (w.asset.id === view.asset.id ? view : w))
        : [...l, view],
    );
  }
}
