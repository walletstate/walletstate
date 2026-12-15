import type { AccountId, EntryView } from '../../api/generated';
import { kindName } from './entry-labels';
import { type AccountIndex, routeOf } from './entry-shape';

/** The kind of an entry as a word. */
export const kindText = (entry: EntryView): string => kindName(entry.kind);

/** How the accounts of an entry read in a list: «Mono Black → Продукти», or the count of postings and the accounts. */
export function entryRoute(
  entry: EntryView,
  accounts: AccountIndex,
  name: (id: AccountId) => string,
): string {
  const route = routeOf(entry, accounts);
  if (route.kind === 'path') return `${name(route.from)} → ${name(route.to)}`;
  const count = route.count;
  return [
    $localize`:@@entry.postingsCount:Postings: ${count}:count:`,
    route.accounts.map(name).join(', '),
  ].join(' · ');
}
