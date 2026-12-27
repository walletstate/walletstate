import type {
  AccountId,
  AccountView,
  Allocation,
  AssetId,
  AssetType,
  FolderId,
  Valuation,
} from '../../../../api/generated';
import { typeLabel } from '../../../../core/assets/asset-types';
import { addAmounts, signOf, sumAmounts } from '../../../../core/entries/decimal';
import { accountName } from '../../../../core/entries/entry-lookups';
import type { FolderTree } from '../../../../core/folders/folder-tree';
import { netWorthIn } from '../net-worth/net-worth';
import { isChosen, onBalanceSheet, resolve } from '../selection';
import {
  type LevelGroup,
  type LevelItem,
  type LevelRow,
  compareAmounts as compare,
  levelRow,
  partRows,
  restRow,
} from '../two-levels/levels';

export type SplitRow = LevelRow;
export type SplitGroup = LevelGroup;

/** The groups of two rings, and the assets of a ring alone. */
const MaxGroups = 8;
const MaxAssets = 8;

export interface SplitAsset {
  readonly type: AssetType;
  readonly label: string;
}

export interface SplitBooks {
  readonly accounts: readonly AccountView[];
  readonly tree: FolderTree;
  readonly assetOf: (id: AssetId) => SplitAsset;
}

export interface SplitBelow {
  readonly key: string;
  readonly group: string | null;
  readonly asset: string;
  readonly amount: string;
}

export interface Split {
  readonly groups: readonly SplitGroup[];
  readonly below: readonly SplitBelow[];
  readonly total: string;
  readonly sectors: string;
  readonly unpriced: ReturnType<typeof netWorthIn>['unpriced'];
  readonly ownPriced: readonly AssetId[];
  /** The covered accounts hold nothing at all. */
  readonly nothing: boolean;
}

type Named = Omit<LevelItem, 'amount' | 'query'>;

const largestFirst = <T extends { readonly amount: string } & Pick<Named, 'key' | 'name'>>(
  items: readonly T[],
): T[] =>
  [...items].sort(
    (a, b) =>
      compare(b.amount, a.amount) ||
      a.name.localeCompare(b.name, 'uk') ||
      a.key.localeCompare(b.key),
  );

/** The folders from the top level down to the folder. */
function chain(tree: FolderTree, folder: FolderId | null | undefined): readonly FolderId[] {
  const out: FolderId[] = [];
  for (let at = folder ? tree.get(folder) : undefined; at;) {
    out.unshift(at.id);
    at = at.parent ? tree.get(at.parent) : undefined;
  }
  return out;
}

function commonDepth(chains: readonly (readonly FolderId[])[]): number {
  const [first = [], ...others] = chains;
  let depth = 0;
  while (depth < first.length && others.every((c) => c[depth] === first[depth])) depth++;
  return depth;
}

/** How the group of a balance is named, by the grouping of the card. */
function grouper(
  content: Allocation,
  books: SplitBooks,
  covered: ReadonlySet<AccountId> | null,
): (account: AccountId, asset: AssetId) => Named {
  const byId = new Map(books.accounts.map((a) => [a.id, a] as const));
  const ofAccount = (id: AccountId): Named => {
    const account = byId.get(id);
    return {
      key: id,
      name: account ? accountName(account) : '…',
      link: ['/accounts', id],
      retired: account ? !account.isActive : false,
    };
  };
  if (content.groupBy === 'Types')
    return (_, asset) => {
      const { type } = books.assetOf(asset);
      return { key: type, name: typeLabel(type), link: null, retired: false };
    };
  if (content.groupBy === 'Accounts') return ofAccount;
  // The choice, not the balances, decides the folder, so an account that empties does not change the split.
  const chosen = books.accounts.filter((a) => onBalanceSheet(a) && (!covered || covered.has(a.id)));
  const depth = commonDepth(chosen.map((a) => chain(books.tree, a.folder)));
  return (id) => {
    const folder = chain(books.tree, byId.get(id)?.folder)[depth];
    const found = folder ? books.tree.get(folder) : undefined;
    return found ? { key: found.id, name: found.name, link: null, retired: false } : ofAccount(id);
  };
}

interface Sum extends Named {
  amount: string;
}

/** The balances of the covered accounts split into groups and their assets, in the valuation's asset. */
export function splitBalance(content: Allocation, valuation: Valuation, books: SplitBooks): Split {
  const covered = isChosen(content) ? resolve(content, books.accounts, books.tree).ids : null;
  const worth = netWorthIn(valuation, covered);
  const accounts = valuation.accounts.filter((a) => !covered || covered.has(a.account));
  const flat = content.groupBy === 'Assets';
  const groupOf = flat ? null : grouper(content, books, covered);

  const groups = new Map<string, { readonly group: Named; readonly assets: Map<AssetId, Sum> }>();
  const alone: Named = { key: '', name: '', link: null, retired: false };
  for (const account of accounts)
    for (const held of account.assets) {
      if (held.value === null || held.value === undefined) continue;
      const group = groupOf ? groupOf(account.account, held.asset) : alone;
      let entry = groups.get(group.key);
      if (!entry) groups.set(group.key, (entry = { group, assets: new Map() }));
      const sum = entry.assets.get(held.asset);
      if (sum) sum.amount = addAmounts(sum.amount, held.value);
      else
        entry.assets.set(held.asset, {
          key: held.asset,
          name: books.assetOf(held.asset).label,
          link: ['/assets', held.asset],
          retired: false,
          amount: held.value,
        });
    }

  const below: (SplitBelow & { readonly name: string })[] = [];
  const positive = [...groups.values()].flatMap(({ group, assets }) => {
    const sums = [...assets.values()];
    for (const a of sums)
      if (signOf(a.amount) < 0)
        below.push({
          key: `${group.key}/${a.key}`,
          group: flat ? null : group.name,
          name: `${group.name} ${a.name}`,
          asset: a.name,
          amount: a.amount,
        });
    const parts = largestFirst(sums.filter((a) => signOf(a.amount) > 0));
    return parts.length
      ? [{ ...group, amount: sumAmounts(parts.map((p) => p.amount)), parts }]
      : [];
  });
  const sectors = sumAmounts(positive.map((g) => g.amount));
  const row = (item: LevelItem) => levelRow(item, sectors);

  let drawn: readonly SplitGroup[];
  if (flat) {
    const assets = positive[0]?.parts ?? [];
    const kept = assets.slice(0, MaxAssets).map(row);
    const left = assets.slice(MaxAssets);
    drawn = [...kept, ...(left.length ? [restRow(left, sectors)] : [])].map((r) => ({
      ...r,
      retired: false,
      parts: [],
    }));
  } else {
    const ordered = largestFirst(positive);
    const left = ordered.slice(MaxGroups);
    drawn = [
      ...ordered.slice(0, MaxGroups).map((g) => ({
        ...row(g),
        retired: g.retired,
        parts: partRows(g.parts, sectors),
      })),
      ...(left.length ? [{ ...restRow(left, sectors), retired: false, parts: [] }] : []),
    ];
  }

  return {
    groups: drawn,
    below: below.sort((a, b) => compare(a.amount, b.amount) || a.name.localeCompare(b.name, 'uk')),
    total: worth.total,
    sectors,
    unpriced: worth.unpriced,
    ownPriced: worth.ownPriced,
    nothing: accounts.every((a) => a.assets.length === 0),
  };
}
