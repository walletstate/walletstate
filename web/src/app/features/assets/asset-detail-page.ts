import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { EntityIcon } from '../../ui/entity-icon/entity-icon';
import { type ApiFailure } from '../../core/http/api-failure';
import {
  type AssetId,
  type AssetView,
  AssetsApi,
  type FolderId,
  type GetAssetError,
  type WalletAssetView,
} from '../../api/generated';
import { AssetDialog, type AssetDialogData } from '../../core/assets/asset-dialog';
import { assetUpdate } from '../../core/assets/asset-form';
import {
  assetChip,
  globalMark,
  ownMark,
  toAssetId,
  typeLabel,
} from '../../core/assets/asset-types';
import { SessionStore } from '../../core/auth/session';
import { BondTermsCard } from '../../core/bonds/bond-terms-card';
import { DistributionsCard } from '../../core/distributions/distributions-card';
import { FoldersStore } from '../../core/folders/folders-store';
import {
  MoveLeafDialog,
  type MoveLeafData,
  type MoveLeafResult,
} from '../../core/folders/move-leaf-dialog';
import { walletAssetName } from '../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { errorText } from '../../core/errors/error-text';
import { request } from '../../core/http/api-result';
import { PageTitle } from '../../core/page/page-title';
import { PriceCard } from '../../core/prices/price-card';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { Chip } from '../../ui/chip/chip';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { walletAssetFailureToast } from './asset-failure';
import { WalletAssetDialog, type WalletAssetDialogData } from './wallet-asset-dialog';
import { assetTree } from './wallet-asset-tree';

/** One asset: all its fields, with edit and archive for own assets and a link to administration for global ones. */
@Component({
  selector: 'ws-asset-detail-page',
  imports: [
    EntityIcon,
    BondTermsCard,
    Button,
    Chip,
    DistributionsCard,
    ErrorState,
    Icon,
    Pill,
    PriceCard,
    RouterLink,
    SkeletonRows,
  ],
  templateUrl: './asset-detail-page.html',
})
export class AssetDetailPage {
  readonly assetId = input.required<AssetId, string>({ transform: toAssetId });

  private readonly api = inject(AssetsApi);
  private readonly folders = inject(FoldersStore);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly pageTitle = inject(PageTitle);
  private readonly session = inject(SessionStore);
  protected readonly wallets = inject(Wallets);
  private readonly walletId = computed(() => this.session.session()?.walletId);

  protected readonly asset = signal<AssetView | null>(null);
  protected readonly failure = signal<ApiFailure<GetAssetError> | null>(null);
  protected readonly busy = signal(false);
  protected readonly isAdmin = this.session.isAdmin;

  /** The asset in this wallet: enabled or disabled, undefined while the wallet never enabled it. */
  protected readonly inWallet = computed(() => this.walletAssets.of(this.assetId()));
  protected readonly walletReady = computed(
    () => this.walletAssets.status() === 'ready' && this.folders.status() === 'ready',
  );
  protected readonly walletFailure = computed(() =>
    this.walletAssets.status() === 'failed' || this.folders.status() === 'failed'
      ? (this.walletAssets.failure() ?? this.folders.failure())
      : null,
  );
  protected readonly walletName = computed(() => {
    const w = this.inWallet();
    return w?.displayName || null;
  });
  protected readonly folderPath = computed(() => {
    const folder = this.inWallet()?.folder;
    if (!folder) return null;
    return (
      this.tree()
        .folderChoices()
        .find((c) => c.id === folder)?.path ?? null
    );
  });
  protected readonly walletBusy = signal(false);

  protected readonly typeLabel = typeLabel;
  protected readonly chip = assetChip;
  protected readonly mark = (asset: AssetView) => (asset.scope === 'Global' ? globalMark : ownMark);

  private tree() {
    return assetTree(this.folders.tree(), this.walletAssets.list(), true, null);
  }

  constructor() {
    effect(() => {
      const wallet = this.walletId() ?? null;
      untracked(() => {
        this.folders.enter(wallet);
        this.walletAssets.enter(wallet);
      });
    });
    effect(() => {
      const id = this.assetId();
      this.walletId(); // another wallet may not know this asset: load again when it changes
      untracked(() => void this.load(id));
    });
    effect(() => {
      this.pageTitle.navigations();
      const asset = this.asset();
      if (asset) untracked(() => this.pageTitle.set(asset.name));
    });
  }

  protected identifiers(asset: AssetView): { key: string; value: string }[] {
    return Object.entries(asset.identifiers).map(([key, value]) => ({ key, value }));
  }

  protected async load(id: AssetId = this.assetId()): Promise<void> {
    this.asset.set(null);
    this.failure.set(null);
    const r = await request(this.api.getAsset(id));
    if (id !== this.assetId()) return;
    if (r.ok) this.show(r.value);
    else this.failure.set(r.failure);
  }

  protected reloadWallet(): void {
    void this.folders.load();
    void this.walletAssets.load();
  }

  protected edit(asset: AssetView): void {
    const ref = this.dialogs.open<AssetView | undefined, AssetDialogData>(AssetDialog, {
      mode: 'wallet',
      asset,
    });
    ref.closed.subscribe((saved) => {
      if (saved) this.changed(saved);
    });
  }

  protected async setActive(asset: AssetView, isActive: boolean): Promise<void> {
    this.busy.set(true);
    const r = await request(this.api.updateAsset(asset.id, assetUpdate(asset, isActive)));
    this.busy.set(false);
    if (!r.ok) {
      this.toasts.show('err', errorText(r.failure).message);
      return;
    }
    this.changed(r.value);
    const name = r.value.name;
    this.toasts.show(
      'ok',
      isActive
        ? $localize`:@@asset.restored:Asset “${name}:name:” restored`
        : $localize`:@@asset.archivedToast:Asset “${name}:name:” archived`,
    );
  }

  protected configure(w: WalletAssetView): void {
    const data: WalletAssetDialogData = { asset: w, tree: this.tree() };
    this.dialogs.open<WalletAssetView, WalletAssetDialogData>(WalletAssetDialog, data);
  }

  protected moveInWallet(w: WalletAssetView): void {
    const data: MoveLeafData<WalletAssetView> = {
      heading: $localize`:@@walletAsset.moveHeading:Move asset`,
      leaf: w,
      tree: this.tree(),
    };
    this.dialogs
      .open<MoveLeafResult, MoveLeafData<WalletAssetView>>(MoveLeafDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.walletMove(w, to.folder, to.index);
      });
  }

  protected async setEnabled(asset: AssetView, enable: boolean): Promise<void> {
    this.walletBusy.set(true);
    const r = enable
      ? await this.walletAssets.enable(asset.id)
      : await this.walletAssets.disable(asset.id);
    this.walletBusy.set(false);
    if (!r.ok)
      return walletAssetFailureToast(
        this.toasts,
        enable
          ? $localize`:@@walletAsset.enableFailed:Could not enable`
          : $localize`:@@walletAsset.disableFailed:Could not disable`,
        r.failure,
      );
    const name = walletAssetName(r.value);
    this.toasts.show(
      'ok',
      enable
        ? $localize`:@@walletAsset.enabled:Asset enabled`
        : $localize`:@@walletAsset.disabledToast:Asset disabled`,
      $localize`:@@account.quoted:“${name}:name:”`,
    );
  }

  private async walletMove(
    w: WalletAssetView,
    folder: FolderId | null,
    index: number,
  ): Promise<void> {
    const r = await this.walletAssets.move(w.asset.id, folder, index);
    if (!r.ok)
      walletAssetFailureToast(
        this.toasts,
        $localize`:@@account.moveFailed:Could not move`,
        r.failure,
      );
  }

  private changed(asset: AssetView): void {
    this.show(asset);
    void this.walletAssets.reload();
  }

  private show(asset: AssetView): void {
    this.asset.set(asset);
    this.pageTitle.set(asset.name);
  }
}
