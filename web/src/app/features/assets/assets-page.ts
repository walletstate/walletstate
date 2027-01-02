import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { AssetView, FolderId, WalletAssetView } from '../../api/generated';
import { AssetDialog, type AssetDialogData } from '../../core/assets/asset-dialog';
import { SessionStore } from '../../core/auth/session';
import { BalancesStore } from '../../core/entries/balances-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import type { DeleteLeaf } from '../../core/folders/delete-folder-dialog';
import { FolderTreePage } from '../../core/folders/folder-tree-page';
import { FolderMenu } from '../../core/folders/folder-menu';
import { TreeSkeleton } from '../../core/folders/tree-skeleton';
import { RememberedFlag } from '../../core/page/remembered-flag';
import { Wallets } from '../../core/wallet/wallets';
import { heldAssets } from '../../core/wallet-assets/held-assets';
import { walletAssetName } from '../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../ui/button/button';
import { Icon } from '../../ui/icon/icon';
import { Empty, ErrorState } from '../../ui/states/states';
import { Switch } from '../../ui/switch/switch';
import { Tree, TreeAction, TreeActions, type TreeNode } from '../../ui/tree/tree';
import { walletAssetFailureToast } from './asset-failure';
import { CatalogueDialog, type CatalogueResult } from './catalogue-dialog';
import { WalletAssetDialog, type WalletAssetDialogData } from './wallet-asset-dialog';
import { type AssetTree, assetTree } from './wallet-asset-tree';

/** «Активи»: the assets enabled in the wallet in the tree of its folders. */
@Component({
  selector: 'ws-assets-page',
  imports: [
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Empty,
    ErrorState,
    FolderMenu,
    Icon,
    RouterLink,
    Switch,
    Tree,
    TreeAction,
    TreeActions,
    TreeSkeleton,
  ],
  templateUrl: './assets-page.html',
})
export class AssetsPage extends FolderTreePage<WalletAssetView> {
  protected readonly store = inject(WalletAssetsStore);
  protected readonly noun = 'assets';
  protected readonly wallets = inject(Wallets);
  private readonly balances = inject(BalancesStore);
  private readonly lookups = inject(EntryLookups);
  private readonly session = inject(SessionStore);

  protected readonly showDisabled = new RememberedFlag('walletstate.assets.showDisabled');

  /** The disabled assets that accounts still hold stay visible. */
  private readonly held = computed(() => heldAssets(this.balances.list(), this.lookups.accounts()));

  protected readonly tab = computed<AssetTree>(() =>
    assetTree(
      this.folders.tree(),
      this.store.list(),
      this.showDisabled.on(),
      this.wallets.displayAsset(),
      this.held(),
    ),
  );
  protected readonly nodes = computed(() => this.tab().nodes());

  constructor() {
    super();
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.folders.enter(wallet);
        this.store.enter(wallet);
        this.balances.enter(wallet);
        this.lookups.enter(wallet);
        void this.wallets.loadCurrent();
      });
    });
  }

  protected assetActionsLabel(node: TreeNode): string {
    const name = node.label;
    return $localize`:@@walletAsset.actions:Actions for asset ${name}:name:`;
  }

  protected enableLabel(node: TreeNode): string {
    const name = node.label;
    return $localize`:@@walletAsset.enableOf:Enable ${name}:name:`;
  }

  protected openCatalogue(): void {
    this.dialogs.open<CatalogueResult, undefined>(CatalogueDialog).closed.subscribe((result) => {
      if (result === 'create') this.createOwn();
    });
  }

  protected createOwn(): void {
    this.dialogs
      .open<AssetView | undefined, AssetDialogData>(AssetDialog, { mode: 'wallet' })
      .closed.subscribe((created) => {
        if (created) void this.store.reload();
      });
  }

  protected configure(asset: WalletAssetView, nodeId: string): void {
    const data: WalletAssetDialogData = { asset, tree: this.tab() };
    this.dialogs
      .open<WalletAssetView, WalletAssetDialogData>(WalletAssetDialog, data)
      .closed.subscribe(() => this.tree()?.focusRow(nodeId));
  }

  protected moveAssetDialog(asset: WalletAssetView, nodeId: string): void {
    this.moveLeafDialog($localize`:@@walletAsset.moveHeading:Move asset`, asset, nodeId);
  }

  protected deleteLeaf(asset: WalletAssetView): DeleteLeaf {
    return { id: asset.asset.id, name: walletAssetName(asset), isActive: asset.isActive };
  }

  protected async setEnabled(asset: WalletAssetView, enable: boolean): Promise<void> {
    const r = enable
      ? await this.store.enable(asset.asset.id)
      : await this.store.disable(asset.asset.id);
    if (!r.ok)
      return walletAssetFailureToast(
        this.toasts,
        enable
          ? $localize`:@@walletAsset.enableFailed:Could not enable`
          : $localize`:@@walletAsset.disableFailed:Could not disable`,
        r.failure,
      );
    const name = walletAssetName(asset);
    this.toasts.show(
      'ok',
      enable
        ? $localize`:@@walletAsset.enabled:Asset enabled`
        : $localize`:@@walletAsset.disabledToast:Asset disabled`,
      $localize`:@@account.quoted:“${name}:name:”`,
    );
  }

  protected async moveLeaf(
    asset: WalletAssetView,
    folder: FolderId | null,
    index: number,
  ): Promise<void> {
    const r = await this.store.move(asset.asset.id, folder, index);
    if (!r.ok) {
      walletAssetFailureToast(
        this.toasts,
        $localize`:@@account.moveFailed:Could not move`,
        r.failure,
      );
      void this.folders.reload();
    }
  }
}
