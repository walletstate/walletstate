import type { AccountId, AssetId, DaySpan, FolderKind } from '../../api/generated';
import {
  type LedgerFilter,
  type LedgerQuery,
  ledgerFilterQuery,
} from '../ledger-filter/ledger-filter';

/** The kinds of folder a sum's own category and asset replace: a folder of any of them is dropped from the filter. */
const replaced: readonly FolderKind[] = ['Income', 'Expense', 'Assets'];

/**
 * The address of «Операції» for the entries behind a category's sum in an asset: the screen's filter with this
 * category and asset in place of its categories and assets (and their folders; folders of accounts and subjects stay),
 * and the period of the sum: the screen's own (explicit, as the screen holds it) or, for the compared sum, the dates
 * of the compared period. The comparison itself is not carried.
 *
 * `folderKind` tells the kind of a folder id; a folder it does not know stays. A sum converted into a chosen currency
 * (`converted`) is made of any of the assets, so the filter's own assets stay instead of the sum's.
 */
export function sumQuery(
  filter: LedgerFilter,
  folderKind: (id: string) => FolderKind | undefined,
  category: AccountId,
  asset: AssetId,
  compared: DaySpan | null = null,
  converted = false,
): LedgerQuery {
  return sumsQuery(filter, folderKind, [category], asset, compared, converted);
}

/** `sumQuery` for the entries behind the sum of several categories (a folder's) in an asset. */
export function sumsQuery(
  filter: LedgerFilter,
  folderKind: (id: string) => FolderKind | undefined,
  categories: readonly AccountId[],
  asset: AssetId,
  compared: DaySpan | null = null,
  converted = false,
): LedgerQuery {
  const period = compared
    ? { period: null, from: compared.from ?? null, to: compared.to ?? null }
    : {};
  return ledgerFilterQuery({
    ...filter,
    ...period,
    categories,
    assets: converted ? filter.assets : [asset],
    folders: filter.folders.filter((id) => {
      const kind = folderKind(id);
      if (converted && kind === 'Assets') return true;
      return kind === undefined || !replaced.includes(kind);
    }),
  });
}

/** The dimension of the ledger filter a grouping of the tables stands for, with the kind of folder it keeps. */
const groupings = {
  accounts: { kind: 'Accounts' },
  subjects: { kind: 'Subjects' },
} as const satisfies Record<string, { kind: FolderKind }>;

/**
 * The address of «Операції» for the entries behind the sum of an account or a subject in an asset: the screen's filter
 * with this account (or subject) in place of its accounts (or subjects) and their folders, the categories and their
 * folders kept, and the asset and period as `sumQuery` has them.
 */
export function groupSumQuery(
  filter: LedgerFilter,
  folderKind: (id: string) => FolderKind | undefined,
  grouping: keyof typeof groupings,
  id: string,
  asset: AssetId,
  compared: DaySpan | null = null,
  converted = false,
): LedgerQuery {
  const period = compared
    ? { period: null, from: compared.from ?? null, to: compared.to ?? null }
    : {};
  const own = groupings[grouping].kind;
  return ledgerFilterQuery({
    ...filter,
    ...period,
    [grouping]: [id],
    assets: converted ? filter.assets : [asset],
    folders: filter.folders.filter((folder) => {
      const kind = folderKind(folder);
      if (kind === undefined) return true;
      if (kind === own) return false;
      return kind === 'Assets' ? converted : true;
    }),
  });
}
