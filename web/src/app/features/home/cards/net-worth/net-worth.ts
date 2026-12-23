import type {
  AccountId,
  AccountView,
  AssetId,
  NetWorth,
  UnconvertedAmount,
  Valuation,
} from '../../../../api/generated';
import { ownPricedItems } from '../../../../core/analytics/own-priced';
import { sumAmounts } from '../../../../core/entries/decimal';
import type { FolderTree } from '../../../../core/folders/folder-tree';
import type { AmountAsset } from '../../../../core/format/amount';
import type { CardData, ValuationEntry, ValuationKey } from '../../card-data';
import type { CardResult, Money, Unpriced } from '../card-result';
import { failedWith } from '../filter';
import { isChosen, resolve } from '../selection';

/** The valuations the card shows, in the order of its currencies; none chosen means the reporting currency. */
export function netWorthKeys(content: NetWorth): readonly ValuationKey[] {
  const market = content.prices === 'Market';
  const currencies = content.currencies.length > 0 ? content.currencies : ['reporting' as const];
  return currencies.map((currency) => ({ currency, market }));
}

/** What the accounts are worth in the asset of `valuation`: its total, or the sum of the covered accounts. */
export function netWorthIn(
  valuation: Valuation,
  covered: ReadonlySet<AccountId> | null,
): {
  readonly total: string;
  readonly unpriced: readonly UnconvertedAmount[];
  readonly ownPriced: readonly AssetId[];
} {
  if (!covered)
    return {
      total: valuation.total,
      unpriced: valuation.unconverted,
      ownPriced: valuation.ownPriced,
    };
  const accounts = valuation.accounts.filter((a) => covered.has(a.account));
  const unpriced = new Map<AssetId, string[]>();
  for (const a of accounts)
    for (const u of a.unconverted)
      unpriced.set(u.asset, [...(unpriced.get(u.asset) ?? []), u.amount]);
  return {
    total: sumAmounts(accounts.map((a) => a.total)),
    unpriced: [...unpriced].map(([asset, amounts]) => ({ asset, amount: sumAmounts(amounts) })),
    ownPriced: accounts.flatMap((a) => a.ownPriced),
  };
}

/** The figures of the card from the valuations asked for (in the card's order) and the accounts it covers. */
export function netWorthFigures(
  content: NetWorth,
  valuations: readonly Valuation[],
  accounts: readonly AccountView[],
  tree: FolderTree,
  assetOf: (id: AssetId) => AmountAsset,
): {
  readonly figures: readonly Money[];
  readonly unpriced: readonly Unpriced[];
  /** The assets valued by own prices in any of the currencies; one may be listed more than once. */
  readonly ownPriced: readonly AssetId[];
} {
  const covered = isChosen(content) ? resolve(content, accounts, tree).ids : null;
  const figures: Money[] = [];
  const unpriced = new Map<AssetId, Unpriced & { readonly missingIn: readonly AmountAsset[] }>();
  const ownPriced: AssetId[] = [];
  for (const v of valuations) {
    const worth = netWorthIn(v, covered);
    figures.push({ amount: worth.total, asset: assetOf(v.asset) });
    ownPriced.push(...worth.ownPriced);
    for (const u of worth.unpriced)
      unpriced.set(u.asset, {
        id: u.asset,
        amount: u.amount,
        asset: assetOf(u.asset),
        missingIn: [...(unpriced.get(u.asset)?.missingIn ?? []), assetOf(v.asset)],
      });
  }
  return {
    figures,
    unpriced: [...unpriced.values()].map((u) =>
      u.missingIn.length === figures.length ? { ...u, missingIn: null } : u,
    ),
    ownPriced,
  };
}

/** «Чиста вартість» as it can be shown now. */
export function presentNetWorth(content: NetWorth, data: CardData): CardResult {
  const chosen = isChosen(content);
  const base = data.status(chosen ? ['assets', 'accounts'] : ['assets']);
  const entries = netWorthKeys(content).map((k) => data.valuation(k));
  if (entries.some((e) => e?.status === 'failed' && failedWith(e.failure, 'AssetNotFound')))
    return { kind: 'currencyGone' };
  if (base === 'failed' || entries.some((e) => e?.status === 'failed'))
    return { kind: 'failed', failure: null };
  if (base === 'loading') return { kind: 'loading' };
  if (chosen && !resolve(content, data.lookups.accounts(), data.tree()).exists)
    return { kind: 'gone' };
  if (entries.some((e) => e?.status === 'none')) return { kind: 'noCurrency' };
  const ready = entries.filter(
    (e): e is Extract<ValuationEntry, { status: 'ready' }> => e?.status === 'ready',
  );
  if (ready.length < entries.length) return { kind: 'loading' };
  const { ownPriced, ...figures } = netWorthFigures(
    content,
    ready.map((e) => e.valuation),
    data.lookups.accounts(),
    data.tree(),
    (id) => data.assetOf(id),
  );
  return {
    kind: 'figures',
    ...figures,
    market: content.prices === 'Market',
    ownPriced: ownPricedItems(ownPriced, (id) => data.nameOf(id)),
  };
}
