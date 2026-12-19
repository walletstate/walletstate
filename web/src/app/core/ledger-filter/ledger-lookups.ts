import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type ApiError,
  type FolderId,
  FoldersApi,
  type FolderView,
  type WalletId,
} from '../../api/generated';
import { accountName, EntryLookups } from '../entries/entry-lookups';
import { FolderTree } from '../folders/folder-tree';
import type { ApiFailure } from '../http/api-failure';
import { request } from '../http/api-result';
import { SubjectsStore } from '../subjects/subjects-store';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import { type CheckLeaf, categoryGroups, checkNodes } from './check-nodes';
import type { LedgerNames } from './ledger-chips';
import type { LedgerTrees } from '../../ui/ledger-filter/ledger-filter';

const emptyTree = new FolderTree([]);

/**
 * What the filter panel and its chips need to know about the wallet: the trees of accounts, categories, assets and
 * subjects with their folders, and names for ids. The accounts and wallet assets come from the stores the ledger screens
 * already enter (`EntryLookups`, `WalletAssetsStore`); this one adds the subjects and the folders of assets and subjects.
 */
@Injectable({ providedIn: 'root' })
export class LedgerLookups {
  private readonly entries = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly subjects = inject(SubjectsStore);
  private readonly foldersApi = inject(FoldersApi);
  private wallet: WalletId | null | undefined;

  private readonly assetFolders = signal<FolderTree>(emptyTree);
  private readonly subjectFolders = signal<FolderTree>(emptyTree);
  private readonly loaded = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  /** The subjects of the wallet, the archived ones included. */
  readonly subjectList = computed(() => this.subjects.list());

  /** The folders of the subjects. */
  readonly subjectTree = computed(() => this.subjectFolders());

  /** The subjects and the folders of this one; call it with the stores of the screen entered. */
  readonly status = computed(() => {
    const parts = [this.loaded(), this.subjects.status()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });

  readonly names = computed<LedgerNames>(() => {
    const accounts = this.entries.index();
    const trees = [
      this.entries.trees().Accounts,
      this.entries.trees().Income,
      this.entries.trees().Expense,
    ];
    const folders = new Map<string, FolderView>();
    for (const tree of [...trees, this.assetFolders(), this.subjectFolders()])
      for (const f of tree.ordered()) folders.set(f.id, f);
    const accountOf = (id: string) => {
      const account = accounts.get(id as never);
      return account ? accountName(account) : undefined;
    };
    return {
      account: accountOf,
      category: accountOf,
      asset: (id) => this.walletAssets.of(id as never)?.asset.ticker,
      subject: (id) => this.subjects.of(id as never)?.name,
      folder: (id) => folders.get(id),
    };
  });

  readonly trees = computed<LedgerTrees>(() => {
    const entries = this.entries;
    const folderTrees = entries.trees();
    const leaf = (
      id: string,
      label: string,
      folder: FolderId | null | undefined,
      idx: number,
      retired: boolean,
    ): CheckLeaf => ({ id, label, folder, idx, retired });
    const inTree = (types: readonly string[]) =>
      entries
        .accounts()
        .filter((a) => !a.role && types.includes(a.type))
        .map((a) => leaf(a.id, accountName(a), a.folder, a.idx, !a.isActive));
    const categories = (type: 'Income' | 'Expense') =>
      entries
        .accounts()
        .filter((a) => a.type === type)
        .map((a) => leaf(a.id, accountName(a), a.folder, a.idx, !a.isActive));
    return {
      accounts: [
        {
          label: null,
          nodes: checkNodes(folderTrees.Accounts, inTree(['Asset', 'Liability', 'Equity'])),
        },
      ],
      categories: categoryGroups(
        checkNodes(folderTrees.Expense, categories('Expense')),
        checkNodes(folderTrees.Income, categories('Income')),
      ),
      assets: [
        {
          label: null,
          nodes: checkNodes(
            this.assetFolders(),
            this.walletAssets
              .list()
              .map((w) => leaf(w.asset.id, w.asset.ticker, w.folder, w.idx, !w.isActive)),
          ),
        },
      ],
      subjects: [
        {
          label: null,
          nodes: checkNodes(
            this.subjectFolders(),
            this.subjects.list().map((s) => leaf(s.id, s.name, s.folder, s.idx, !s.isActive)),
          ),
        },
      ],
    };
  });

  /** Makes the lookups belong to `wallet`; the accounts and wallet assets are entered by the screen itself. */
  enter(wallet: WalletId | null): void {
    this.subjects.enter(wallet);
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.assetFolders.set(emptyTree);
    this.subjectFolders.set(emptyTree);
    this.loaded.set('loading');
    this.failure.set(null);
    void this.reload();
  }

  /** Loads again what failed. */
  async retry(): Promise<void> {
    const subjects = this.subjects.status() === 'failed' ? this.subjects.load() : null;
    if (this.loaded() === 'failed') await this.reload();
    await subjects;
  }

  async reload(): Promise<void> {
    const wallet = this.wallet;
    const [assets, subjects] = await Promise.all([
      request(this.foldersApi.listFolders({ kind: 'Assets' })),
      request(this.foldersApi.listFolders({ kind: 'Subjects' })),
    ]);
    if (wallet !== this.wallet) return;
    if (assets.ok && subjects.ok) {
      this.assetFolders.set(new FolderTree(assets.value));
      this.subjectFolders.set(new FolderTree(subjects.value));
      this.loaded.set('ready');
    } else if (this.loaded() !== 'ready') {
      const failed = !assets.ok ? assets : subjects;
      if (!failed.ok) this.failure.set(failed.failure);
      this.loaded.set('failed');
    }
  }
}
