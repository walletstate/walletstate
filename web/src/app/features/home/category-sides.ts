import type { AccountId } from '../../api/generated';
import type { LedgerFilter } from '../../core/ledger-filter/ledger-filter';
import type { CardData } from './card-data';

/** Whether the filter names income and expense categories, by their ids or their folders. */
export function categorySides(
  { categories, folders }: LedgerFilter,
  data: CardData,
): { readonly income: boolean; readonly expenses: boolean } {
  const names = data.ledger.names();
  const accounts = data.lookups.index();
  const kinds = [
    ...categories.map((id) => accounts.get(id as AccountId)?.type),
    ...folders.map((id) => names.folder(id)?.kind),
  ];
  return { income: kinds.includes('Income'), expenses: kinds.includes('Expense') };
}
