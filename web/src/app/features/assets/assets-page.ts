import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import type {
  AssetId,
  AssetView,
  FolderId,
  FolderView,
  WalletAssetView,
} from '../../api/generated';
import { AssetDialog, type AssetDialogData } from '../../core/assets/asset-dialog';
import { SessionStore } from '../../core/auth/session';
import { type DeleteFolderData, DeleteFolderDialog } from '../../core/folders/delete-folder-dialog';
import { FolderDialog, type FolderDialogData } from '../../core/folders/folder-dialog';
import { folderFailureToast } from '../../core/folders/folder-failure';
import { MaxDepth } from '../../core/folders/folder-tree';
import { FoldersStore } from '../../core/folders/folders-store';
import {
  MoveFolderDialog,
  type MoveFolderData,
  type MoveFolderResult,
} from '../../core/folders/move-folder-dialog';
import {
  MoveLeafDialog,
  type MoveLeafData,
  type MoveLeafResult,
} from '../../core/folders/move-leaf-dialog';
import { BalancesStore } from '../../core/entries/balances-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { Wallets } from '../../core/wallet/wallets';
import { heldAssets } from '../../core/wallet-assets/held-assets';
import { walletAssetName } from '../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Empty, ErrorState } from '../../ui/states/states';
import { Switch } from '../../ui/switch/switch';
import { Toasts } from '../../ui/toast/toast';
import {
  Tree,
  TreeAction,
  TreeActions,
  type TreeMove,
  type TreeNode,
  type TreeOver,
} from '../../ui/tree/tree';
import { walletAssetFailureToast } from './asset-failure';
import { CatalogueDialog, type CatalogueResult } from './catalogue-dialog';
import { WalletAssetDialog, type WalletAssetDialogData } from './wallet-asset-dialog';
import { type AssetTree, assetTree } from './wallet-asset-tree';

/** Dragging needs room and a precise pointer; phones and touch screens use «Move…» instead. */
const WidePointer = '(min-width: 768px) and (hover: hover) and (pointer: fine)';

const DisabledKey = 'walletstate.assets.showDisabled';

function savedDisabled(): boolean {
  try {
    return localStorage.getItem(DisabledKey) === 'true';
  } catch {
    return false;
  }
}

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
    Icon,
    RouterLink,
    Switch,
    Tree,
    TreeAction,
    TreeActions,
  ],
  templateUrl: './assets-page.html',
})
export class AssetsPage {
  protected readonly folders = inject(FoldersStore);
  protected readonly store = inject(WalletAssetsStore);
  protected readonly wallets = inject(Wallets);
  private readonly balances = inject(BalancesStore);
  private readonly lookups = inject(EntryLookups);
  private readonly session = inject(SessionStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly tree = viewChild(Tree);

  protected readonly loadingLabel = $localize`:@@folders.loading:Loading folders`;
  protected readonly skeleton = [
    { id: 1, depth: 0, width: 40 },
    { id: 2, depth: 1, width: 55 },
    { id: 3, depth: 1, width: 35 },
    { id: 4, depth: 0, width: 30 },
    { id: 5, depth: 0, width: 45 },
  ];
  protected readonly draggable = signal(false);
  protected readonly showDisabled = signal(savedDisabled());

  /** The disabled assets that accounts still hold stay visible. */
  private readonly held = computed(() => heldAssets(this.balances.list(), this.lookups.accounts()));

  protected readonly assets = computed<AssetTree>(() =>
    assetTree(
      this.folders.tree(),
      this.store.list(),
      this.showDisabled(),
      this.wallets.displayAsset(),
      this.held(),
    ),
  );
  protected readonly nodes = computed(() => this.assets().nodes());
  protected readonly nothingAtAll = computed(
    () => this.assets().folders.size === 0 && this.assets().leaves.length === 0,
  );
  protected readonly status = computed(() => {
    const parts = [this.folders.status(), this.store.status()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed(() => this.folders.failure() ?? this.store.failure());

  protected readonly canDrop = (move: TreeMove, over: TreeOver): boolean =>
    this.assets().allows(move, over);

  constructor() {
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
    this.watchPointer();
  }

  protected reload(): void {
    void this.folders.load();
    void this.store.load();
  }

  protected setDisabledShown(on: boolean): void {
    this.showDisabled.set(on);
    try {
      localStorage.setItem(DisabledKey, String(on));
    } catch {
      // The choice only lasts until the page is closed.
    }
  }

  protected folder(node: TreeNode): FolderView | undefined {
    return this.assets().folders.get(node.id as FolderId);
  }

  protected asset(node: TreeNode): WalletAssetView | undefined {
    return this.assets().leaf(node.id);
  }

  protected canAddSub(folder: FolderView): boolean {
    return this.assets().folders.depthOf(folder.id) < MaxDepth;
  }

  protected folderActionsLabel(node: TreeNode): string {
    const name = node.label;
    return $localize`:@@folder.actions:Actions for folder ${name}:name:`;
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

  protected add(parent: FolderView | null): void {
    const data: FolderDialogData = { mode: 'create', store: this.folders, parent };
    this.dialogs
      .open<FolderView, FolderDialogData>(FolderDialog, data)
      .closed.subscribe((created) => {
        if (created?.parent) this.tree()?.expand(created.parent);
        if (parent) this.tree()?.focusRow(parent.id);
      });
  }

  protected rename(folder: FolderView): void {
    const data: FolderDialogData = { mode: 'rename', store: this.folders, folder };
    this.dialogs
      .open<FolderView, FolderDialogData>(FolderDialog, data)
      .closed.subscribe(() => this.tree()?.focusRow(folder.id));
  }

  protected configure(asset: WalletAssetView, nodeId: string): void {
    const data: WalletAssetDialogData = { asset, tree: this.assets() };
    this.dialogs
      .open<WalletAssetView, WalletAssetDialogData>(WalletAssetDialog, data)
      .closed.subscribe(() => this.tree()?.focusRow(nodeId));
  }

  protected moveFolderDialog(folder: FolderView): void {
    const data: MoveFolderData = { folder, tree: this.assets().folders };
    this.dialogs
      .open<MoveFolderResult, MoveFolderData>(MoveFolderDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveFolder(folder.id, to.parent, to.index);
        this.tree()?.focusRow(folder.id);
      });
  }

  protected moveAssetDialog(asset: WalletAssetView, nodeId: string): void {
    const data: MoveLeafData<WalletAssetView> = {
      heading: $localize`:@@walletAsset.moveHeading:Move asset`,
      leaf: asset,
      tree: this.assets(),
    };
    this.dialogs
      .open<MoveLeafResult, MoveLeafData<WalletAssetView>>(MoveLeafDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveAsset(asset.asset.id, to.folder, to.index);
        this.tree()?.focusRow(nodeId);
      });
  }

  protected drop(move: TreeMove): void {
    const assets = this.assets();
    if (assets.leaf(move.id)) {
      const place = assets.leafPlace(move);
      if (place) void this.moveAsset(place.leaf.asset.id, place.folder, place.index);
    } else {
      const place = assets.folderPlace(move);
      void this.moveFolder(place.id, place.parent, place.index);
    }
  }

  protected confirmDelete(folder: FolderView): void {
    const assets = this.assets();
    const data: DeleteFolderData = {
      folder,
      subfolders: assets.folders
        .children(folder.id)
        .map((f) => ({ folder: f, leaves: assets.leavesBelow(f.id) })),
      leaves: assets.leavesIn(folder.id).map((w) => ({
        id: w.asset.id,
        name: walletAssetName(w),
        isActive: w.isActive,
      })),
      noun: 'assets',
    };
    this.dialogs
      .open<boolean, DeleteFolderData>(DeleteFolderDialog, data)
      .closed.subscribe((yes) => {
        if (yes) void this.deleteFolder(folder);
        else this.tree()?.focusRow(folder.id);
      });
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

  private async moveAsset(id: AssetId, folder: FolderId | null, index: number): Promise<void> {
    const r = await this.store.move(id, folder, index);
    if (!r.ok) {
      walletAssetFailureToast(
        this.toasts,
        $localize`:@@account.moveFailed:Could not move`,
        r.failure,
      );
      void this.folders.reload();
    }
  }

  private async moveFolder(id: FolderId, parent: FolderId | null, index: number): Promise<void> {
    const r = await this.folders.move(id, parent, index);
    if (!r.ok)
      folderFailureToast(
        this.toasts,
        $localize`:@@folder.moveFailed:Could not move`,
        r.failure,
        this.folders.kind,
      );
  }

  private async deleteFolder(folder: FolderView): Promise<void> {
    const r = await this.folders.remove(folder.id);
    if (!r.ok) {
      void this.store.reload();
      return folderFailureToast(
        this.toasts,
        $localize`:@@folder.deleteFailed:Could not delete`,
        r.failure,
        this.folders.kind,
      );
    }
    const name = folder.name;
    this.toasts.show(
      'ok',
      $localize`:@@folder.deleted:Folder deleted`,
      $localize`:@@folder.quoted:“${name}:name:”`,
    );
  }

  private watchPointer(): void {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(WidePointer);
    this.draggable.set(query.matches);
    const listener = (e: MediaQueryListEvent) => this.draggable.set(e.matches);
    query.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', listener));
  }
}
