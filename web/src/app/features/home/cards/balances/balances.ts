import type {
  AccountBalance,
  AccountId,
  AccountView,
  AssetId,
  Balances,
  FolderId,
  Valuation,
} from '../../../../api/generated';
import { addAmounts, sumAmounts } from '../../../../core/entries/decimal';
import { accountName } from '../../../../core/entries/entry-lookups';
import type { FolderTree } from '../../../../core/folders/folder-tree';
import type { AmountAsset } from '../../../../core/format/amount';
import type { CardData, ValuationKey } from '../../card-data';
import type { BalanceLine, CardResult, Money } from '../card-result';
import { failedWith } from '../filter';
import { coverable, isChosen, onBalanceSheet, resolve } from '../selection';

/** What the lines of the card are built from. */
export interface Books {
  readonly accounts: readonly AccountView[];
  readonly tree: FolderTree;
  readonly balances: readonly AccountBalance[];
  readonly assetOf: (id: AssetId) => AmountAsset;
  readonly rankOf: (id: AssetId) => number;
}

/** The valuation the card needs: one in its currency, if it has one. */
export function balancesKeys(content: Balances): readonly ValuationKey[] {
  return content.currency ? [{ currency: content.currency, market: false }] : [];
}

/** The places of folders and accounts in the accounts tree, depth first: a folder, its subfolders, then its accounts. */
function treeOrder(
  tree: FolderTree,
  accounts: readonly AccountView[],
): ReadonlyMap<string, number> {
  const order = new Map<string, number>();
  const accountsIn = (folder: FolderId | null) =>
    accounts.filter((a) => (a.folder ?? null) === folder).sort((a, b) => a.idx - b.idx);
  const walk = (parent: FolderId | null): void => {
    for (const f of tree.children(parent)) {
      order.set(f.id, order.size);
      walk(f.id);
    }
    for (const a of accountsIn(parent)) order.set(a.id, order.size);
  };
  walk(null);
  return order;
}

/**
 * The lines of «Баланси»: a line per chosen folder and per chosen account in the order of the accounts tree, nothing
 * chosen meaning the top-level folders and the accounts outside folders. A folder sums everything below it per asset
 * and is named by its path, so «Картки» of two banks tell apart.
 * With a valuation each line also gets its value, unless its only balance is already in that currency or nothing in it
 * has a price. A retired account without a balance is left out unless it was chosen itself.
 */
export function balanceLines(
  content: Balances,
  books: Books,
  valuation: Valuation | null,
): readonly BalanceLine[] {
  const { accounts, tree } = books;
  const covered = accounts.filter(coverable);
  const heldBy = new Map<AccountId, AccountBalance[]>();
  for (const b of books.balances) heldBy.set(b.account, [...(heldBy.get(b.account) ?? []), b]);
  const valued = new Map((valuation?.accounts ?? []).map((a) => [a.account, a] as const));

  const folderIds = (folder: FolderId): ReadonlySet<FolderId> =>
    new Set(tree.subtree(folder).map((f) => f.id));
  const accountsOf = (folder: FolderId) => {
    const inside = folderIds(folder);
    return covered.filter((a) => a.folder && inside.has(a.folder));
  };

  let folders: readonly FolderId[];
  let singles: readonly AccountId[];
  if (isChosen(content)) {
    const roots = resolve(content, accounts, tree).roots;
    folders = roots.folders;
    singles = roots.accounts;
  } else {
    folders = tree.children(null).map((f) => f.id);
    singles = covered.filter((a) => !a.folder && onBalanceSheet(a)).map((a) => a.id);
  }
  const chosen = new Set(content.accounts);
  const byId = new Map(covered.map((a) => [a.id, a] as const));
  const order = treeOrder(tree, covered);

  const line = (
    id: string,
    name: string,
    folder: boolean,
    retired: boolean,
    members: readonly AccountView[],
    zero: AssetId | undefined,
  ): BalanceLine => {
    const sums = new Map<AssetId, string>();
    for (const a of members)
      for (const b of heldBy.get(a.id) ?? [])
        sums.set(b.asset, addAmounts(sums.get(b.asset) ?? '0', b.amount));
    const held = [...sums]
      .filter(([, amount]) => amount !== '0')
      .sort(([x], [y]) => books.rankOf(x) - books.rankOf(y));
    const balances: Money[] = held.length
      ? held.map(([asset, amount]) => ({ amount, asset: books.assetOf(asset) }))
      : zero
        ? [{ amount: '0', asset: books.assetOf(zero) }]
        : [];
    let value: Money | null = null;
    const currency = valuation?.asset;
    if (currency && held.some(([asset]) => asset !== currency)) {
      const unpriced = new Set(
        members.flatMap((a) => valued.get(a.id)?.unconverted.map((u) => u.asset) ?? []),
      );
      if (held.some(([asset]) => asset !== currency && !unpriced.has(asset)))
        value = {
          amount: sumAmounts(members.map((a) => valued.get(a.id)?.total ?? '0')),
          asset: books.assetOf(currency),
        };
    }
    return {
      id,
      name,
      folder,
      retired,
      link: folder ? null : ['/accounts', id],
      balances,
      value,
    };
  };

  const folderLines = folders.flatMap((id) => {
    const f = tree.get(id);
    return f
      ? [
          {
            at: order.get(id) ?? 0,
            line: line(id, tree.path(id), true, false, accountsOf(id), undefined),
          },
        ]
      : [];
  });
  const accountLines = singles.flatMap((id) => {
    const a = byId.get(id);
    if (!a) return [];
    const own = line(id, accountName(a), false, !a.isActive, [a], a.supportedAssets[0]);
    const idle = !heldBy.has(id);
    if (!a.isActive && idle && !chosen.has(id)) return [];
    return [{ at: order.get(id) ?? 0, line: own }];
  });
  return [...folderLines, ...accountLines].sort((x, y) => x.at - y.at).map((x) => x.line);
}

/** «Баланси» as it can be shown now. */
export function presentBalances(content: Balances, data: CardData): CardResult {
  const base = data.status(['assets', 'accounts', 'balances']);
  const key = balancesKeys(content)[0];
  const entry = key ? data.valuation(key) : undefined;
  if (entry?.status === 'failed' && failedWith(entry.failure, 'AssetNotFound'))
    return { kind: 'currencyGone' };
  if (base === 'failed' || entry?.status === 'failed') return { kind: 'failed', failure: null };
  if (base === 'loading') return { kind: 'loading' };
  const accounts = data.lookups.accounts();
  const tree = data.tree();
  if (isChosen(content) && !resolve(content, accounts, tree).exists) return { kind: 'gone' };
  if (key && entry?.status !== 'ready' && entry?.status !== 'none') return { kind: 'loading' };
  const lines = balanceLines(
    content,
    {
      accounts,
      tree,
      balances: data.balances.list(),
      assetOf: (id) => data.assetOf(id),
      rankOf: (id) => data.rankOf(id),
    },
    entry?.status === 'ready' ? entry.valuation : null,
  );
  return lines.length === 0 ? { kind: 'empty' } : { kind: 'lines', lines };
}
