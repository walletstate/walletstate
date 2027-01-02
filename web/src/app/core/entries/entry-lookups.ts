import { Injectable, computed, inject } from '@angular/core';

import {
  type AccountId,
  AccountsApi,
  type AccountType,
  type AccountView,
  type ApiError,
  type AssetId,
  FoldersApi,
} from '../../api/generated';
import { FolderTree } from '../folders/folder-tree';
import type { AmountAsset } from '../format/amount';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import { type ApiResult, request } from '../http/api-result';
import type { AccountIndex } from './entry-shape';
import { systemName } from './entry-labels';
import { WalletData } from '../wallet/wallet-data';

type Trees = Readonly<Record<'Accounts' | 'Income' | 'Expense', FolderTree>>;

interface AccountLookups {
  readonly accounts: readonly AccountView[];
  readonly trees: Trees;
}

const noTrees: Trees = {
  Accounts: new FolderTree([]),
  Income: new FolderTree([]),
  Expense: new FolderTree([]),
};

/** An account offered in a select: its folder path and name. */
export interface AccountChoice {
  readonly id: string;
  readonly label: string;
}

/** The tree an account of this type lives in. */
export const treeKind = (type: AccountType): 'Accounts' | 'Income' | 'Expense' =>
  type === 'Income' ? 'Income' : type === 'Expense' ? 'Expense' : 'Accounts';

/**
 * The accounts of the current wallet with their folder trees, for naming accounts in entries and offering them in
 * the entry dialog (read only; the accounts screens keep their own stores).
 */
@Injectable({ providedIn: 'root' })
export class EntryLookups extends WalletData<AccountLookups> {
  private readonly accountsApi = inject(AccountsApi);
  private readonly foldersApi = inject(FoldersApi);
  private readonly walletAssets = inject(WalletAssetsStore);

  readonly accounts = computed(() => this.data().accounts);
  readonly trees = computed(() => this.data().trees);

  readonly index = computed<AccountIndex>(() => new Map(this.accounts().map((a) => [a.id, a])));

  constructor() {
    super({ accounts: [], trees: noTrees });
  }

  protected async fetch(): Promise<ApiResult<AccountLookups, ApiError>> {
    const folders = (kind: keyof Trees) => request(this.foldersApi.listFolders({ kind }));
    const [accounts, tree, income, expense] = await Promise.all([
      request(this.accountsApi.listAccounts()),
      folders('Accounts'),
      folders('Income'),
      folders('Expense'),
    ]);
    if (!accounts.ok) return accounts;
    if (!tree.ok) return tree;
    if (!income.ok) return income;
    if (!expense.ok) return expense;
    return {
      ok: true,
      value: {
        accounts: accounts.value,
        trees: {
          Accounts: new FolderTree(tree.value),
          Income: new FolderTree(income.value),
          Expense: new FolderTree(expense.value),
        },
      },
    };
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

  /** The accounts a select offers, in the order of the tree. */
  choices(offered: (account: AccountView) => boolean): AccountChoice[] {
    return this.ordered(this.accounts())
      .filter(offered)
      .map((a) => ({ id: a.id, label: this.pathOfAccount(a) }));
  }

  /** The active categories of a type; those in `kept` stay choosable after they are archived. */
  categoryChoices(type: 'Income' | 'Expense', kept: readonly string[]): AccountChoice[] {
    return this.choices((a) => a.type === type && !a.role && (a.isActive || kept.includes(a.id)));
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
