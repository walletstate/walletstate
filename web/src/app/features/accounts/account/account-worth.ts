import type { AccountBalance, AccountId, AccountView, Valuation } from '../../../api/generated';
import { sumAmounts } from '../../../core/entries/decimal';
import type { FolderTree } from '../../../core/folders/folder-tree';
import type { AmountAsset } from '../../../core/format/amount';
import type { TreeNode, TreeWorth } from '../../../ui/tree/tree';
import { accountNodeId } from './account-tree';

interface Held {
  readonly total: string;
  /** Part of the balance is in the reporting currency itself. */
  readonly own: boolean;
  readonly foreign: boolean;
  /** Some foreign balance was converted. */
  readonly converted: boolean;
  /** Some balance has no price. */
  readonly unpriced: boolean;
}

/**
 * What the rows are worth in the reporting currency: `≈ value` beside the balances of an account that holds another
 * asset, the balance itself (`exact`) of an account that holds only the reporting currency, and the sum of every account
 * below a folder. Rows with nothing to value get no entry.
 */
export function worthOf(
  valuation: Valuation,
  accounts: readonly AccountView[],
  balances: ReadonlyMap<AccountId, readonly AccountBalance[]>,
  folders: FolderTree,
  asset: AmountAsset,
): ReadonlyMap<string, TreeWorth> {
  const byAccount = new Map(valuation.accounts.map((a) => [a.account, a] as const));
  const held = new Map<AccountId, Held>();
  for (const account of accounts) {
    const list = balances.get(account.id) ?? [];
    if (list.length === 0) continue;
    const valued = byAccount.get(account.id);
    const unpriced = new Set(valued?.unconverted.map((u) => u.asset));
    const foreign = list.filter((b) => b.asset !== valuation.asset);
    held.set(account.id, {
      total: valued?.total ?? '0',
      own: foreign.length < list.length,
      foreign: foreign.length > 0,
      converted: foreign.some((b) => !unpriced.has(b.asset)),
      unpriced: unpriced.size > 0,
    });
  }

  const out = new Map<string, TreeWorth>();
  const worth = (items: readonly Held[]): TreeWorth => {
    const priced = items.filter((h) => h.own || h.converted);
    return {
      amount: priced.length ? sumAmounts(priced.map((h) => h.total)) : null,
      asset,
      approx: items.some((h) => h.converted),
      partial: priced.length > 0 && items.some((h) => h.unpriced),
    };
  };
  for (const [id, h] of held)
    out.set(
      accountNodeId(id),
      h.foreign
        ? worth([h])
        : { amount: h.total, asset, approx: false, partial: false, exact: true },
    );
  for (const folder of folders.ordered()) {
    const inside = new Set(folders.subtree(folder.id).map((f) => f.id));
    const items = accounts.flatMap((a) =>
      a.folder && inside.has(a.folder) && held.has(a.id) ? [held.get(a.id) as Held] : [],
    );
    if (items.length) out.set(folder.id, worth(items));
  }
  return out;
}

/** The rows with the worth of each that has one. */
export function withWorth(
  nodes: readonly TreeNode[],
  worth: ReadonlyMap<string, TreeWorth>,
): readonly TreeNode[] {
  if (worth.size === 0) return nodes;
  return nodes.map((n) => {
    const w = worth.get(n.id);
    return {
      ...n,
      ...(n.children ? { children: withWorth(n.children, worth) } : {}),
      ...(w ? { worth: w } : {}),
    };
  });
}
