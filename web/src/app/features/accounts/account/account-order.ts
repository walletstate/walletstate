import type { AccountType, AccountView, FolderId, FolderKind } from '../../../api/generated';
import { type LeafOps, leavesIn, placed as placedIn } from '../../../core/folders/folder-leaves';

/** The tree an account of this type lives in. */
export function treeOf(type: AccountType): FolderKind {
  switch (type) {
    case 'Income':
      return 'Income';
    case 'Expense':
      return 'Expense';
    default:
      return 'Accounts';
  }
}

/** The ordering facts of accounts; the rows are added by `accountOps` in `account-tree.ts`. */
export const accountOrder: Omit<LeafOps<AccountView>, 'node'> = {
  key: (a) => a.id,
  nodeId: (a) => `account-${a.id}`,
  folder: (a) => a.folder ?? null,
  idx: (a) => a.idx,
  placeAt: (a, folder, idx) => ({ ...a, folder, idx }),
  isHidden: (a) => !a.isActive,
  label: (a) => a.name,
};

const inTree = (kind: FolderKind) => (a: AccountView) => !a.role && treeOf(a.type) === kind;

const ops: LeafOps<AccountView> = { ...accountOrder, node: (a) => ({ id: a.id, label: a.name }) };

/** The accounts a folder (null: the top level) of a tree holds, in order, retired ones included; system accounts are in no tree. */
export function inFolder(
  list: readonly AccountView[],
  kind: FolderKind,
  folder: FolderId | null,
): readonly AccountView[] {
  return leavesIn(list.filter(inTree(kind)), ops, folder);
}

/**
 * The list after `account` moved into `folder` at `index` among the accounts already there (retired ones count,
 * an index past the end places it last); both folders are renumbered like the server does.
 */
export function placed(
  list: readonly AccountView[],
  account: AccountView,
  folder: FolderId | null,
  index: number,
): readonly AccountView[] {
  return placedIn(list, account, folder, index, ops, inTree(treeOf(account.type)));
}
