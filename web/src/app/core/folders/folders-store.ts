import { Injectable, InjectionToken, computed, inject } from '@angular/core';

import {
  type ApiError,
  type CreateFolderError,
  type DeleteFolderError,
  type FolderView,
  type FolderId,
  type FolderKind,
  FoldersApi,
  type MoveFolderError,
  type RenameFolderError,
  type WalletId,
} from '../../api/generated';
import { type ApiResult, request } from '../http/api-result';
import { FolderTree } from './folder-tree';
import { WalletData } from '../wallet/wallet-data';

/** Which folders a store keeps: one tree per «Рахунки» and each tab of «Категорії» (Accounts, Income, Expense) and one for the wallet assets (Assets). */
export const FOLDER_KIND = new InjectionToken<FolderKind>('folder kind');

/** The folder tree of the current wallet and one kind: loads it, applies changes and heals a stale tree. */
@Injectable()
export class FoldersStore extends WalletData<FolderTree> {
  private readonly api = inject(FoldersApi);
  readonly kind = inject(FOLDER_KIND);

  readonly tree = this.data;
  readonly nodes = computed(() => this.tree().nodes());

  constructor() {
    super(new FolderTree([]));
  }

  protected async fetch(): Promise<ApiResult<FolderTree, ApiError>> {
    const r = await request(this.api.listFolders({ kind: this.kind }));
    return r.ok ? { ok: true, value: new FolderTree(r.value) } : r;
  }

  /** Loads the first time and when another wallet is entered. */
  override enter(wallet: WalletId | null): void {
    if (wallet !== this.wallet) super.enter(wallet);
  }

  async create(
    parent: FolderId | null,
    name: string,
  ): Promise<ApiResult<FolderView, CreateFolderError>> {
    const r = await request(this.api.createFolder({ kind: this.kind, parent, name }));
    if (r.ok) this.tree.update((t) => t.added(r.value));
    else await this.heal(r.failure, ['FolderNameTaken']);
    return r;
  }

  async rename(id: FolderId, name: string): Promise<ApiResult<FolderView, RenameFolderError>> {
    const r = await request(this.api.renameFolder(id, { name }));
    if (r.ok) this.tree.update((t) => t.renamed(id, r.value.name));
    else await this.heal(r.failure, ['FolderNameTaken']);
    return r;
  }

  async move(
    id: FolderId,
    parent: FolderId | null,
    index: number,
  ): Promise<ApiResult<FolderView, MoveFolderError>> {
    return this.moved(this.tree().moved(id, parent, index), () =>
      request(this.api.moveFolder(id, { parent, index })),
    );
  }

  async remove(id: FolderId): Promise<ApiResult<void, DeleteFolderError>> {
    const r = await request(this.api.deleteFolder(id));
    if (r.ok) this.tree.update((t) => t.removed(id));
    else await this.heal(r.failure);
    return r;
  }
}
