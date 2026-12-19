import type { AccountId, EntryView } from '../../api/generated';
import type { IconName } from '../../ui/icon/icons';
import { kindIcon, kindName } from './entry-labels';
import { type AccountIndex, type ShownAmount, entryAmounts } from './entry-shape';
import { entryRoute } from './entry-text';

/** What «Операції» and the dashboard card agree on for an entry: its name, the accounts it goes through, its icon and amounts. */
export interface EntryLine {
  readonly id: string;
  readonly title: string;
  readonly route: string;
  readonly icon: IconName;
  readonly tone: 'pos' | 'neutral';
  readonly amounts: readonly ShownAmount[];
}

export function entryLine(
  entry: EntryView,
  accounts: AccountIndex,
  name: (id: AccountId) => string,
): EntryLine {
  return {
    id: entry.id,
    title: entry.description || kindName(entry.kind),
    route: entryRoute(entry, accounts, name),
    icon: kindIcon(entry.kind),
    tone: entry.kind === 'Income' ? 'pos' : 'neutral',
    amounts: entryAmounts(entry, accounts),
  };
}
