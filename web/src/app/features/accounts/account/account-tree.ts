import type { AccountId, AccountView, AssetId } from '../../../api/generated';
import { FolderLeaves, type LeafOps } from '../../../core/folders/folder-leaves';
import type { FolderTree } from '../../../core/folders/folder-tree';
import type { TreeBalance, TreeNode } from '../../../ui/tree/tree';
import { retiredPill, typeIcon, typePill, typeTone } from './account-labels';
import { accountOrder } from './account-order';

/** The id of an account's row; folders use their own ids. */
export const accountNodeId = (id: AccountId): string => `account-${id}`;

const dot = ' · ';

function accountOps(
  tickers: ReadonlyMap<AssetId, string>,
  balances: ReadonlyMap<AccountId, readonly TreeBalance[]>,
  date: string | null,
  shownRetired: ReadonlySet<AccountId>,
): LeafOps<AccountView> {
  return {
    ...accountOrder,
    isHidden: (a) => !a.isActive && !shownRetired.has(a.id),
    node: (a): TreeNode => {
      const balance = balances.get(a.id);
      const shown = balance?.length
        ? ''
        : a.supportedAssets
            .map((id) => tickers.get(id))
            .filter((t): t is string => !!t)
            .join(dot);
      const pills = [typePill(a.type), a.isActive ? undefined : retiredPill()].filter(
        (p): p is string => !!p,
      );
      const tone = typeTone(a.type);
      return {
        id: accountNodeId(a.id),
        label: a.name,
        icon: typeIcon(a.type),
        ...(a.icon ? { iconId: a.icon } : {}),
        account: true,
        link: ['/accounts', a.id],
        ...(date ? { linkQuery: { date } } : {}),
        ...(balance?.length ? { balances: balance } : {}),
        ...(tone ? { iconTone: tone } : {}),
        ...(pills.length ? { pills } : {}),
        ...(shown ? { tickers: shown } : {}),
        ...(a.tags.length ? { tags: a.tags } : {}),
        ...(a.isActive ? {} : { dimmed: true }),
      };
    },
  };
}

/** One tab: the folders of its tree with the accounts inside. */
export type TabTree = FolderLeaves<AccountView>;

/**
 * `accounts` are the tab's accounts, retired ones included, system accounts not. With a `date` the links of the rows
 * carry it; `shownRetired` are retired accounts that show also when retired ones are hidden (they held a balance then).
 */
export function tabTree(
  folders: FolderTree,
  accounts: readonly AccountView[],
  showRetired: boolean,
  tickers: ReadonlyMap<AssetId, string> = new Map(),
  balances: ReadonlyMap<AccountId, readonly TreeBalance[]> = new Map(),
  date: string | null = null,
  shownRetired: ReadonlySet<AccountId> = new Set(),
): TabTree {
  return new FolderLeaves(
    folders,
    accounts,
    accountOps(tickers, balances, date, shownRetired),
    showRetired,
  );
}
