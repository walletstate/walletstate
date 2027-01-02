import { Directive, type Signal, computed, inject, viewChild } from '@angular/core';

import type { ApiError, FolderId, FolderView } from '../../api/generated';
import { Dialogs } from '../../ui/dialog/dialog';
import { Toasts } from '../../ui/toast/toast';
import { Tree, type TreeMove, type TreeNode, type TreeOver } from '../../ui/tree/tree';
import type { ApiFailure } from '../http/api-failure';
import { watchMedia } from '../page/breakpoints';
import type { LoadStatus } from '../wallet/wallet-data';
import {
  type DeleteFolderData,
  DeleteFolderDialog,
  type DeleteLeaf,
  type LeafNoun,
} from './delete-folder-dialog';
import { FolderDialog, type FolderDialogData } from './folder-dialog';
import { folderFailureToast } from './folder-failure';
import type { FolderLeaves } from './folder-leaves';
import { MaxDepth } from './folder-tree';
import { FoldersStore } from './folders-store';
import { MoveFolderDialog, type MoveFolderData, type MoveFolderResult } from './move-folder-dialog';
import { MoveLeafDialog, type MoveLeafData, type MoveLeafResult } from './move-leaf-dialog';

/** Dragging needs room and a precise pointer; phones and touch screens use «Move…» instead. */
const WidePointer = '(min-width: 768px) and (hover: hover) and (pointer: fine)';

/** What the page needs of the store that holds the leaves. */
interface LeafStore {
  readonly status: Signal<LoadStatus>;
  readonly failure: Signal<ApiFailure<ApiError> | null>;
  load(): Promise<void>;
  reload(): Promise<void>;
}

/** A page with a tree of folders and the things in them: its state, and adding, renaming, moving and deleting folders. */
@Directive()
export abstract class FolderTreePage<L> {
  protected readonly folders = inject(FoldersStore);
  protected readonly dialogs = inject(Dialogs);
  protected readonly toasts = inject(Toasts);
  protected readonly tree = viewChild(Tree);

  protected abstract readonly store: LeafStore;
  protected abstract readonly tab: Signal<FolderLeaves<L>>;
  /** What the leaves are called when a folder that holds them cannot be deleted. */
  protected abstract readonly noun: LeafNoun;
  protected abstract deleteLeaf(leaf: L): DeleteLeaf;
  protected abstract moveLeaf(leaf: L, folder: FolderId | null, index: number): Promise<void>;

  protected readonly draggable = watchMedia(WidePointer);
  protected readonly nothingAtAll = computed(
    () => this.tab().folders.size === 0 && this.tab().leaves.length === 0,
  );
  protected readonly status = computed(() => {
    const parts = [this.folders.status(), this.store.status()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed(() => this.folders.failure() ?? this.store.failure());

  protected readonly canDrop = (move: TreeMove, over: TreeOver): boolean =>
    this.tab().allows(move, over);

  protected reload(): void {
    void this.folders.load();
    void this.store.load();
  }

  protected folder(node: TreeNode): FolderView | undefined {
    return this.tab().folders.get(node.id as FolderId);
  }

  protected leaf(node: TreeNode): L | undefined {
    return this.tab().leaf(node.id);
  }

  protected canAddSub(folder: FolderView): boolean {
    return this.tab().folders.depthOf(folder.id) < MaxDepth;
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

  protected moveFolderDialog(folder: FolderView): void {
    const data: MoveFolderData = { folder, tree: this.tab().folders };
    this.dialogs
      .open<MoveFolderResult, MoveFolderData>(MoveFolderDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveFolder(folder.id, to.parent, to.index);
        this.tree()?.focusRow(folder.id);
      });
  }

  protected moveLeafDialog(heading: string, leaf: L, nodeId: string): void {
    const data: MoveLeafData<L> = { heading, leaf, tree: this.tab() };
    this.dialogs
      .open<MoveLeafResult, MoveLeafData<L>>(MoveLeafDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveLeaf(leaf, to.folder, to.index);
        this.tree()?.focusRow(nodeId);
      });
  }

  protected drop(move: TreeMove): void {
    const tab = this.tab();
    if (tab.leaf(move.id)) {
      const place = tab.leafPlace(move);
      if (place) void this.moveLeaf(place.leaf, place.folder, place.index);
    } else {
      const place = tab.folderPlace(move);
      void this.moveFolder(place.id, place.parent, place.index);
    }
  }

  protected confirmDelete(folder: FolderView): void {
    const tab = this.tab();
    const data: DeleteFolderData = {
      folder,
      subfolders: tab.folders
        .children(folder.id)
        .map((f) => ({ folder: f, leaves: tab.leavesBelow(f.id) })),
      leaves: tab.leavesIn(folder.id).map((l) => this.deleteLeaf(l)),
      noun: this.noun,
    };
    this.dialogs
      .open<boolean, DeleteFolderData>(DeleteFolderDialog, data)
      .closed.subscribe((yes) => {
        if (yes) void this.deleteFolder(folder);
        else this.tree()?.focusRow(folder.id);
      });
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
}
