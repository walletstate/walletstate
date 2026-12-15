import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type ApiError,
  type AssetId,
  type DisableAssetError,
  type EnableAssetError,
  type FolderId,
  type MoveWalletAssetError,
  type UpdateWalletAssetBody,
  type UpdateWalletAssetError,
  type WalletAssetView,
  WalletAssetsApi,
  type WalletId,
} from '../../api/generated';
import { placed } from '../folders/folder-leaves';
import type { ApiFailure } from '../http/api-failure';
import { type ApiResult, request } from '../http/api-result';
import { walletAssetPlacing } from './wallet-asset-order';

export type WalletAssetsStatus = 'loading' | 'ready' | 'failed';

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
export class WalletAssetsStore {
  private readonly api = inject(WalletAssetsApi);
  private wallet: WalletId | null | undefined;
  private moves = 0;
  private pending = 0;

  readonly list = signal<readonly WalletAssetView[]>([]);
  readonly status = signal<WalletAssetsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  /** The enabled assets, in the wallet's order (folder, then position). */
  readonly active = computed(() => this.list().filter((w) => w.isActive));

  /** The wallet asset of a catalogue asset, enabled or disabled; undefined while the wallet never enabled it. */
  of(asset: AssetId): WalletAssetView | undefined {
    return this.list().find((w) => w.asset.id === asset);
  }

  /** Makes the list belong to `wallet`: loads it again whenever a page asks, with a loading state for a new wallet only. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.list.set([]);
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads the list again without showing a loading state. */
  async reload(): Promise<void> {
    const wallet = this.wallet;
    const r = await request(this.api.listWalletAssets());
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** Enables an asset (or enables a disabled one again); a new one goes last at the top level. */
  async enable(asset: AssetId): Promise<ApiResult<WalletAssetView, EnableAssetError>> {
    const r = await request(this.api.enableAsset({ asset }));
    if (r.ok) this.upsert(r.value);
    else await this.heal(r.failure);
    return r;
  }

  async update(
    asset: AssetId,
    body: UpdateWalletAssetBody,
  ): Promise<ApiResult<WalletAssetView, UpdateWalletAssetError>> {
    const r = await request(this.api.updateWalletAsset(asset, body));
    if (r.ok) await this.reload();
    else await this.heal(r.failure);
    return r;
  }

  /**
   * Shows the move at once. When the server refuses, the list goes back to how it was, unless other moves
   * overlapped (their results are mixed into that snapshot), and it is reloaded to match the server.
   */
  async move(
    asset: AssetId,
    folder: FolderId | null,
    index: number,
  ): Promise<ApiResult<WalletAssetView, MoveWalletAssetError>> {
    const before = this.list();
    const view = before.find((w) => w.asset.id === asset);
    const turn = ++this.moves;
    this.pending++;
    if (view) this.list.set(placed(before, view, folder, index, walletAssetPlacing));
    const r = await request(this.api.moveWalletAsset(asset, { folder, index }));
    this.pending--;
    if (!r.ok) {
      if (this.pending === 0 && this.moves === turn) this.list.set(before);
      await this.reload();
    }
    return r;
  }

  async disable(asset: AssetId): Promise<ApiResult<WalletAssetView, DisableAssetError>> {
    const r = await request(this.api.disableAsset(asset));
    if (r.ok) this.upsert(r.value);
    else await this.heal(r.failure);
    return r;
  }

  private upsert(view: WalletAssetView): void {
    this.list.update((l) =>
      l.some((w) => w.asset.id === view.asset.id)
        ? l.map((w) => (w.asset.id === view.asset.id ? view : w))
        : [...l, view],
    );
  }

  /** After a 404 or 409 the screen is probably out of date, so the list is loaded again. */
  private async heal(failure: ApiFailure<ApiError>): Promise<void> {
    if (failure.kind !== 'api') return;
    if (failure.status !== 404 && failure.status !== 409) return;
    if (unchanged.includes(failure.body.error)) return;
    await this.reload();
  }
}
