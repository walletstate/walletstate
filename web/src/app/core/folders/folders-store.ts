import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';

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
import type { ApiFailure } from '../http/api-failure';
import { type ApiResult, request } from '../http/api-result';
import { FolderTree } from './folder-tree';

/** Which folders a store keeps: one tree per «Рахунки» and each tab of «Категорії» (Accounts, Income, Expense) and one for the wallet assets (Assets). */
export const FOLDER_KIND = new InjectionToken<FolderKind>('folder kind');

export type FoldersStatus = 'loading' | 'ready' | 'failed';

/** The folder tree of the current wallet and one kind: loads it, applies changes and heals a stale tree. */
@Injectable()
export class FoldersStore {
  private readonly api = inject(FoldersApi);
  readonly kind = inject(FOLDER_KIND);
  private wallet: WalletId | null | undefined;
  private moves = 0;
  private pending = 0;

  readonly tree = signal(new FolderTree([]));
  readonly status = signal<FoldersStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly nodes = computed(() => this.tree().nodes());

  /** Makes the tree belong to `wallet`: loads it the first time and again when another wallet is entered. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) return;
    this.wallet = wallet;
    this.tree.set(new FolderTree([]));
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.refresh();
  }

  /** Loads the tree again without showing a loading state. */
  reload(): Promise<void> {
    return this.refresh();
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

  /**
   * Shows the move at once. When the server refuses, the tree goes back to how it was, unless other moves
   * overlapped (their results are mixed into that snapshot), and it is reloaded to match the server.
   */
  async move(
    id: FolderId,
    parent: FolderId | null,
    index: number,
  ): Promise<ApiResult<FolderView, MoveFolderError>> {
    const before = this.tree();
    const turn = ++this.moves;
    this.pending++;
    this.tree.set(before.moved(id, parent, index));
    const r = await request(this.api.moveFolder(id, { parent, index }));
    this.pending--;
    if (!r.ok) {
      if (this.pending === 0 && this.moves === turn) this.tree.set(before);
      await this.refresh();
    }
    return r;
  }

  async remove(id: FolderId): Promise<ApiResult<void, DeleteFolderError>> {
    const r = await request(this.api.deleteFolder(id));
    if (r.ok) this.tree.update((t) => t.removed(id));
    else await this.heal(r.failure);
    return r;
  }

  private async refresh(): Promise<void> {
    const wallet = this.wallet;
    const r = await request(this.api.listFolders({ kind: this.kind }));
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.tree.set(new FolderTree(r.value));
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** After a 404 or 409 the screen is probably out of date, so the tree is loaded again. */
  private async heal(failure: ApiFailure<ApiError>, except: readonly string[] = []): Promise<void> {
    if (failure.kind !== 'api' || (failure.status !== 404 && failure.status !== 409)) return;
    if (except.includes(failure.body.error)) return;
    await this.refresh();
  }
}
