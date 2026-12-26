import type { Allocation, AllocationGrouping, AssetId } from '../../../../api/generated';
import { ownPricedItems } from '../../../../core/analytics/own-priced';
import type { CardData, ValuationKey } from '../../card-data';
import type { CardResult } from '../card-result';
import { failedWith } from '../filter';
import { isChosen, resolve } from '../selection';
import { splitBalance } from './split';

export const allocationGroupings: readonly {
  readonly value: AllocationGrouping;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    value: 'Types',
    label: $localize`:@@dash.alloc.byTypes:By asset types`,
    hint: $localize`:@@dash.alloc.byTypesHint:The inner ring is the asset types, the outer one the assets of each.`,
  },
  {
    value: 'Accounts',
    label: $localize`:@@dash.alloc.byAccounts:By accounts`,
    hint: $localize`:@@dash.alloc.byAccountsHint:The inner ring is the accounts, the outer one the assets on each of them.`,
  },
  {
    value: 'Folders',
    label: $localize`:@@dash.groupFolders:By folders`,
    hint: $localize`:@@dash.alloc.byFoldersHint:The inner ring is the folders, the outer one the assets in each of them.`,
  },
  {
    value: 'Assets',
    label: $localize`:@@dash.alloc.assetsOnly:Assets only`,
    hint: $localize`:@@dash.alloc.assetsOnlyHint:One ring: the assets alone.`,
  },
];

export function allocationKey(content: Allocation): ValuationKey {
  return { currency: content.currency ?? 'reporting', market: content.prices === 'Market' };
}

/** «Розподіл балансу» as it can be shown now. */
export function presentAllocation(content: Allocation, data: CardData): CardResult {
  const chosen = isChosen(content);
  const base = data.status(['assets', 'accounts']);
  const entry = data.valuation(allocationKey(content));
  if (entry?.status === 'failed' && failedWith(entry.failure, 'AssetNotFound'))
    return { kind: 'currencyGone' };
  if (base === 'failed' || entry?.status === 'failed') return { kind: 'failed', failure: null };
  if (base === 'loading') return { kind: 'loading' };
  const accounts = data.lookups.accounts();
  const tree = data.tree();
  if (chosen && !resolve(content, accounts, tree).exists) return { kind: 'gone' };
  if (entry?.status === 'none') return { kind: 'noSplitCurrency' };
  if (entry?.status !== 'ready') return { kind: 'loading' };
  const assetOf = (id: AssetId) => {
    const known = data.walletAssets.of(id);
    if (!known) return { type: 'Other' as const, label: id as string };
    const { type, ticker, name } = known.asset;
    const money = type === 'Fiat' || type === 'Crypto';
    return { type, label: money ? ticker : (known.displayName ?? name) };
  };
  const split = splitBalance(content, entry.valuation, { accounts, tree, assetOf });
  if (split.nothing) return { kind: 'nothingToSplit' };
  return {
    kind: 'allocation',
    split,
    asset: data.assetOf(entry.valuation.asset),
    unpriced: split.unpriced.map((u) => ({
      id: u.asset,
      amount: u.amount,
      asset: data.assetOf(u.asset),
    })),
    groupBy: content.groupBy,
    market: content.prices === 'Market',
    ownPriced: ownPricedItems(split.ownPriced, (id) => data.nameOf(id)),
  };
}
