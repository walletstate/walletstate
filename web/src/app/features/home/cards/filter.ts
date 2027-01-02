import type {
  ApiError,
  AssetId,
  CategoryTotals,
  FolderKind,
  LedgerFilterBody,
  LedgerFilterQuery,
} from '../../../api/generated';
import { spanText } from '../../../core/analytics/span-text';
import type { Left } from '../../../core/analytics/unpriced';
import type { ApiFailure } from '../../../core/http/api-failure';
import { type TotalsView, totalsView } from '../../../core/analytics/totals-view';
import { itemIds } from '../../../core/ledger-filter/check-nodes';
import {
  type LedgerNames,
  ledgerActiveFilters,
  periodName,
  periodText,
} from '../../../core/ledger-filter/ledger-chips';
import {
  type IdDimension,
  type LedgerFilter,
  emptyLedgerFilter,
  ledgerFilterQuery,
  parseLedgerFilter,
} from '../../../core/ledger-filter/ledger-filter';
import { tagFilterText } from '../../../core/tags/tag-filter';
import type { CardData, Need, TotalsQuery } from '../card-data';
import type { CardResult, FilterHead } from './card-result';

/** The filter of a new card: this month, nothing else. */
export const newFilter: LedgerFilter = { ...emptyLedgerFilter, period: 'this-month' };

/** How many values of the filter a card names before «ще N». */
const NamedValues = 2;

/** The names of the saved filter as the parameters of the address hold them, so one parser reads both. */
function paramsOf(saved: LedgerFilterQuery): { getAll(name: string): readonly string[] } {
  const values: Record<string, readonly string[]> = {
    q: saved.q != null ? [saved.q] : [],
    period: saved.period != null ? [saved.period] : [],
    from: saved.from != null ? [saved.from] : [],
    to: saved.to != null ? [saved.to] : [],
    kind: saved.kind,
    account: saved.account,
    category: saved.category,
    asset: saved.asset,
    subject: saved.subject,
    folder: saved.folder,
    tag: saved.tag,
    amountMin: saved.amountMin != null ? [saved.amountMin] : [],
    amountMax: saved.amountMax != null ? [saved.amountMax] : [],
  };
  return { getAll: (name) => values[name] ?? [] };
}

/**
 * The saved filter as the ledger filter. A filter that no longer passes the rules of the address (a rule narrowed since
 * it was saved) is null, so the card says its filter is gone and never shows a wider selection.
 */
export function readFilter(saved: LedgerFilterQuery): LedgerFilter | null {
  const { filter, invalid } = parseLedgerFilter(paramsOf(saved));
  return invalid.length > 0 ? null : filter;
}

/** The ledger filter as a card saves it: every list is sent, an unset single value is left out. */
export function savedFilter(filter: LedgerFilter): LedgerFilterBody {
  return {
    ...(filter.q !== null ? { q: filter.q } : {}),
    ...(filter.period !== null ? { period: filter.period } : {}),
    ...(filter.from !== null ? { from: filter.from } : {}),
    ...(filter.to !== null ? { to: filter.to } : {}),
    kind: filter.kinds,
    account: filter.accounts,
    category: filter.categories,
    asset: filter.assets,
    subject: filter.subjects,
    folder: filter.folders,
    tag: filter.tags.map(tagFilterText),
    ...(filter.amountMin !== null ? { amountMin: filter.amountMin } : {}),
    ...(filter.amountMax !== null ? { amountMax: filter.amountMax } : {}),
  };
}

/** The totals of a filter in a currency, or with each asset on its own. */
export const totalsQuery = (
  filter: LedgerFilter,
  currency: AssetId | null | undefined,
  compare: { readonly compare?: string } = {},
): TotalsQuery => ({
  ...ledgerFilterQuery(filter),
  ...compare,
  ...(currency ? { in: currency } : {}),
});

/** The one currency a card adds its sums up in: its own, else the reporting one. */
export const sumsCurrency = (
  content: { readonly currency?: AssetId | null },
  data: CardData,
): AssetId | null => content.currency ?? data.reporting() ?? null;

/** The totals a card with this filter asks for; none when the saved filter cannot be read. */
export function totalsNeeds(
  saved: LedgerFilterQuery,
  compare: { readonly compare?: string },
  currency?: AssetId | null,
): readonly Need[] {
  const filter = readFilter(saved);
  return filter
    ? [
        {
          kind: 'totals',
          query: totalsQuery(filter, currency, compare),
        },
      ]
    : [];
}

type Names = LedgerNames;

const dimensions: readonly IdDimension[] = ['accounts', 'categories', 'assets', 'subjects'];

const known = (names: Names, dimension: IdDimension, id: string): boolean =>
  dimension === 'accounts'
    ? names.account(id) !== undefined
    : dimension === 'categories'
      ? names.category(id) !== undefined
      : dimension === 'assets'
        ? names.asset(id) !== undefined
        : names.subject(id) !== undefined;

/**
 * Whether the filter can match nothing because of what no longer exists: one of its folders is gone, or all the values
 * of a dimension (its ids and folders of that kind) are.
 */
export function filterGone(filter: LedgerFilter, names: Names): boolean {
  const folders = filter.folders.map((id) => names.folder(id));
  if (folders.some((f) => f === undefined)) return true;
  return dimensions.some((dimension) => {
    const ids = filter[dimension];
    if (ids.length === 0) return false;
    const folderKind: FolderKind =
      dimension === 'accounts'
        ? 'Accounts'
        : dimension === 'assets'
          ? 'Assets'
          : dimension === 'subjects'
            ? 'Subjects'
            : 'Expense';
    const folderOfDimension = folders.some(
      (f) =>
        f &&
        (dimension === 'categories'
          ? f.kind === 'Expense' || f.kind === 'Income'
          : f.kind === folderKind),
    );
    return !folderOfDimension && ids.every((id) => !known(names, dimension, id));
  });
}

/** What narrows a card besides its period: the first values as the chips name them and the number of the others. */
export function narrowingText(filter: LedgerFilter, names: Names): string | null {
  const chips = ledgerActiveFilters(filter, names)
    .filter((c) => c.id !== 'period')
    .map((c) => `${c.name}: ${c.text}`);
  const more = chips.length - NamedValues;
  const named = chips.slice(0, NamedValues);
  return chips.length === 0
    ? null
    : more > 0
      ? [...named, $localize`:@@dash.moreFilters:${more}:count: more`].join(' · ')
      : named.join(' · ');
}

/** The period and narrowing line of a card, with the links to the screens that show the same figures. */
export function filterHead(
  filter: LedgerFilter,
  names: Names,
  totals: CategoryTotals,
  comparison: 'Previous' | 'None',
  currency: AssetId | null = null,
): FilterHead {
  const query = ledgerFilterQuery(filter);
  const sums = { in: currency ?? 'own' };
  return {
    period: filter.period ? periodName(filter.period) : periodText(filter),
    dates: filter.period ? spanText(totals.period) : null,
    narrowing: narrowingText(filter, names),
    analytics:
      comparison === 'None' ? { ...query, compare: 'none', ...sums } : { ...query, ...sums },
    entries: query,
  };
}

/** What a card with a filter can show of its totals. */
export type Reading =
  | { readonly kind: 'result'; readonly result: CardResult }
  | {
      readonly kind: 'ready';
      readonly filter: LedgerFilter;
      readonly totals: CategoryTotals;
      /** The sums the card counts: those in its currency, or every asset's when it has none. */
      readonly view: TotalsView;
      /** Rows of other assets than the currency's: they have no price, so no figure counts them. */
      readonly left: readonly Left[];
      readonly folderKind: (id: string) => FolderKind | undefined;
    };

/**
 * Reads the totals of a card's filter from the shared data: loading and failure, a filter whose part is gone, and when
 * all is ready the totals as «Аналітика» builds them.
 */
export function readTotals(
  saved: LedgerFilterQuery,
  compare: { readonly compare?: string },
  data: CardData,
  currency: AssetId | null = null,
): Reading {
  const result = (r: CardResult): Reading => ({ kind: 'result', result: r });
  const filter = readFilter(saved);
  if (!filter) return result({ kind: 'filterGone' });
  const base = data.status(['assets', 'accounts', 'ledger']);
  const entry = data.totals(totalsQuery(filter, currency, compare));
  if (entry?.status === 'failed' && failedWith(entry.failure, 'AssetNotFound'))
    return result({ kind: 'currencyGone' });
  if (base === 'failed' || entry?.status === 'failed')
    return result({ kind: 'failed', failure: entry?.status === 'failed' ? entry.failure : null });
  if (base === 'loading') return result({ kind: 'loading' });
  const names = data.ledger.names();
  if (filterGone(filter, names)) return result({ kind: 'filterGone' });
  if (entry?.status !== 'ready') return result({ kind: 'loading' });
  const trees = data.lookups.trees();
  const viewOf = (rows: CategoryTotals['rows']): TotalsView =>
    totalsView({
      rows,
      accounts: data.lookups.index(),
      trees: { Income: trees.Income, Expense: trees.Expense },
      assetOrder: itemIds(data.ledger.trees().assets?.flatMap((g) => g.nodes) ?? []) as AssetId[],
      compared: !!entry.value.compared,
    });
  const rows = entry.value.rows;
  const counted = currency ? rows.filter((r) => r.asset === currency) : rows;
  const left = currency
    ? viewOf(rows.filter((r) => r.asset !== currency)).summary.map((r): Left => ({
        asset: r.asset,
        income: r.income.amount,
        expenses: r.expenses.amount,
      }))
    : [];
  return {
    kind: 'ready',
    filter,
    totals: entry.value,
    view: viewOf(counted),
    left,
    folderKind: (id) => names.folder(id)?.kind,
  };
}

/** Whether a failure is the server's named error. */
export const failedWith = (failure: ApiFailure<ApiError>, code: ApiError['error']): boolean =>
  failure.kind === 'api' && failure.body.error === code;
