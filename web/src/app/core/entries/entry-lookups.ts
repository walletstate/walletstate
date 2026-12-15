import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type AccountId,
  AccountsApi,
  type AccountType,
  type AccountView,
  type ApiError,
  type AssetId,
  FoldersApi,
  type WalletId,
} from '../../api/generated';
import { FolderTree } from '../folders/folder-tree';
import type { AmountAsset } from '../format/amount';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import type { ApiFailure } from '../http/api-failure';
import { request } from '../http/api-result';
import type { AccountIndex } from './entry-shape';
import { systemName } from './entry-labels';

export type LookupStatus = 'loading' | 'ready' | 'failed';

type Trees = Readonly<Record<'Accounts' | 'Income' | 'Expense', FolderTree>>;

const noTrees: Trees = {
  Accounts: new FolderTree([]),
  Income: new FolderTree([]),
  Expense: new FolderTree([]),
};

/** The tree an account of this type lives in. */
export const treeKind = (type: AccountType): 'Accounts' | 'Income' | 'Expense' =>
  type === 'Income' ? 'Income' : type === 'Expense' ? 'Expense' : 'Accounts';

/**
 * The accounts of the current wallet with their folder trees, for naming accounts in entries and offering them in
 * the entry dialog (read only; the accounts screens keep their own stores).
 */
@Injectable({ providedIn: 'root' })
export class EntryLookups {
  private readonly accountsApi = inject(AccountsApi);
  private readonly foldersApi = inject(FoldersApi);
  private readonly walletAssets = inject(WalletAssetsStore);
  private wallet: WalletId | null | undefined;

  readonly accounts = signal<readonly AccountView[]>([]);
  readonly trees = signal<Trees>(noTrees);
  readonly status = signal<LookupStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  readonly index = computed<AccountIndex>(() => new Map(this.accounts().map((a) => [a.id, a])));

  /** Makes the lookups belong to `wallet`; loads again whenever a page asks, with a loading state for a new wallet only. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.accounts.set([]);
    this.trees.set(noTrees);
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  async reload(): Promise<void> {
    const wallet = this.wallet;
    const [accounts, ...folders] = await Promise.all([
      request(this.accountsApi.listAccounts()),
      ...(['Accounts', 'Income', 'Expense'] as const).map((kind) =>
        request(this.foldersApi.listFolders({ kind })),
      ),
    ]);
    if (wallet !== this.wallet) return;
    const failed = [accounts, ...folders].find((r) => !r.ok);
    if (failed && !failed.ok) {
      if (this.status() !== 'ready') {
        this.failure.set(failed.failure);
        this.status.set('failed');
      }
      return;
    }
    if (!accounts.ok) return;
    const [a, i, e] = folders.map((r) => new FolderTree(r.ok ? r.value : []));
    this.accounts.set(accounts.value);
    this.trees.set({
      Accounts: a ?? noTrees.Accounts,
      Income: i ?? noTrees.Income,
      Expense: e ?? noTrees.Expense,
    });
    this.status.set('ready');
  }

  /** Accounts in the order of their trees: folders in tree order, the accounts of a folder by position, top-level accounts last. */
  ordered(list: readonly AccountView[]): AccountView[] {
    const trees = this.trees();
    const positions = {
      Accounts: new Map(trees.Accounts.ordered().map((f, i) => [f.id, i] as const)),
      Income: new Map(trees.Income.ordered().map((f, i) => [f.id, i] as const)),
      Expense: new Map(trees.Expense.ordered().map((f, i) => [f.id, i] as const)),
    };
    const rank = (a: AccountView): number =>
      a.folder
        ? (positions[treeKind(a.type)].get(a.folder) ?? Number.MAX_SAFE_INTEGER)
        : Number.MAX_SAFE_INTEGER;
    return [...list].sort((a, b) => rank(a) - rank(b) || a.idx - b.idx);
  }

  /** How an amount of an asset is formatted; an asset the wallet does not know shows its id. */
  assetOf(id: AssetId): AmountAsset {
    return this.walletAssets.of(id)?.asset ?? { ticker: id };
  }

  /** The account's own name; system accounts by their localized role name. */
  nameOf(id: AccountId): string {
    const account = this.index().get(id);
    return account ? accountName(account) : '…';
  }

  /** «Банки › Monobank › Mono Black»: the folder path and the name; system accounts have no folders. */
  pathOf(id: AccountId): string {
    const account = this.index().get(id);
    return account ? this.pathOfAccount(account) : '…';
  }

  pathOfAccount(account: AccountView): string {
    const name = accountName(account);
    const folder = this.folderPath(account);
    return folder ? `${folder} › ${name}` : name;
  }

  /** The folders an account is in: «Банки › Monobank», empty at the top level. */
  folderPath(account: AccountView): string {
    return account.folder ? this.trees()[treeKind(account.type)].path(account.folder) : '';
  }
}

export const accountName = (a: AccountView): string => (a.role ? systemName(a.role) : a.name);
