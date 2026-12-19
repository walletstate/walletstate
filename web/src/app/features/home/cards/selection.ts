import type { AccountId, AccountView, FolderId } from '../../../api/generated';
import type { FolderTree } from '../../../core/folders/folder-tree';

/** The accounts dimension of a card: what is chosen, and with both lists empty, every account of the balance sheet. */
export interface Choice {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
}

export const isChosen = (c: Choice): boolean => c.accounts.length > 0 || c.folders.length > 0;

/** Accounts a card can cover: those of the accounts tree, system accounts not. */
export const coverable = (a: AccountView): boolean =>
  !a.role && a.type !== 'Income' && a.type !== 'Expense';

/** Accounts a card covers when nothing is chosen. */
export const onBalanceSheet = (a: AccountView): boolean =>
  coverable(a) && (a.type === 'Asset' || a.type === 'Liability');

export interface Resolved {
  /** Some chosen account or folder still exists. */
  readonly exists: boolean;
  /** The covered accounts that exist. */
  readonly ids: ReadonlySet<AccountId>;
  /** The chosen folders that exist and the chosen accounts that exist and no chosen folder covers. */
  readonly roots: {
    readonly folders: readonly FolderId[];
    readonly accounts: readonly AccountId[];
  };
}

/**
 * The accounts a non-empty choice stands for: the chosen accounts and everything in the chosen folders and their
 * subfolders. What no longer exists is dropped; when nothing is left `exists` is false, and the card must say so rather
 * than cover everything.
 */
export function resolve(
  choice: Choice,
  accounts: readonly AccountView[],
  tree: FolderTree,
): Resolved {
  const known = accounts.filter(coverable);
  const byId = new Map(known.map((a) => [a.id, a] as const));
  const folders = choice.folders.filter((f) => tree.get(f));
  const chosenFolders = new Set(folders);
  const covered = new Set<FolderId>();
  for (const f of folders) for (const s of tree.subtree(f)) covered.add(s.id);
  const ids = new Set<AccountId>();
  const rootAccounts: AccountId[] = [];
  for (const id of choice.accounts) {
    const account = byId.get(id);
    if (!account) continue;
    ids.add(id);
    if (!(account.folder && covered.has(account.folder))) rootAccounts.push(id);
  }
  for (const a of known) if (a.folder && covered.has(a.folder)) ids.add(a.id);
  const rootFolders = folders.filter((f) => {
    for (let up = tree.get(f)?.parent ?? null; up; up = tree.get(up)?.parent ?? null)
      if (chosenFolders.has(up)) return false;
    return true;
  });
  return {
    exists: folders.length > 0 || rootAccounts.length > 0 || ids.size > 0,
    ids,
    roots: { folders: rootFolders, accounts: rootAccounts },
  };
}
