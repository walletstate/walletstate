import type { Entries } from '../../../../api/generated';
import { entryLine } from '../../../../core/entries/entry-line';
import { kindName } from '../../../../core/entries/entry-labels';
import { dayKey, dayLabel } from '../../../../core/entries/entry-time';
import {
  type LedgerNames,
  periodName,
  periodText,
} from '../../../../core/ledger-filter/ledger-chips';
import {
  type LedgerFilter,
  isLedgerFilterEmpty,
  ledgerFilterQuery,
} from '../../../../core/ledger-filter/ledger-filter';
import type { CardData, EntriesAsk, Need } from '../../card-data';
import type { CardResult, EntryRow, FilterHead } from '../card-result';
import { filterGone, narrowingText, readFilter } from '../filter';

const askOf = (filter: LedgerFilter, content: Entries): EntriesAsk => ({
  query: ledgerFilterQuery(filter),
  limit: content.limit,
});

/** The newest entries «Операції» asks for; none when the saved filter cannot be read. */
export function entriesNeeds(content: Entries): readonly Need[] {
  const filter = readFilter(content.filter);
  return filter ? [{ kind: 'entries', ...askOf(filter, content) }] : [];
}

/** The period by its name alone (the entries of a preset are not bounded by dates the page knows), and what narrows it. */
function entriesHead(filter: LedgerFilter, names: LedgerNames): FilterHead {
  return {
    period: filter.period
      ? periodName(filter.period)
      : filter.from || filter.to
        ? periodText(filter)
        : $localize`:@@dash.allTime:All time`,
    dates: null,
    narrowing: narrowingText(filter, names),
    analytics: null,
    entries: ledgerFilterQuery(filter),
  };
}

/** «Операції» as it can be shown now. */
export function presentEntries(content: Entries, data: CardData): CardResult {
  const filter = readFilter(content.filter);
  if (!filter) return { kind: 'filterGone' };
  const base = data.status(['assets', 'accounts', 'ledger']);
  const answer = data.newestEntries(askOf(filter, content));
  if (base === 'failed' || answer?.status === 'failed')
    return { kind: 'failed', failure: answer?.status === 'failed' ? answer.failure : null };
  if (base === 'loading') return { kind: 'loading' };
  const names = data.ledger.names();
  if (filterGone(filter, names)) return { kind: 'filterGone' };
  if (answer?.status !== 'ready') return { kind: 'loading' };
  const { items, more } = answer.value;
  if (items.length === 0)
    return {
      kind: 'noEntries',
      head: isLedgerFilterEmpty(filter) ? null : entriesHead(filter, names),
    };
  const zone = data.zone();
  const year = Number(dayKey(Date.now(), zone).slice(0, 4));
  const index = data.lookups.index();
  const rows = items.map((e): EntryRow => {
    const line = entryLine(e, index, (id) => data.lookups.nameOf(id));
    return {
      id: line.id,
      title: line.title,
      sub: [line.route, dayLabel(dayKey(e.datetime, zone), year)].join(' · '),
      icon: line.icon,
      kind: e.description ? kindName(e.kind) : '',
      amounts: line.amounts.map((a) => ({ ...a, asset: data.assetOf(a.asset) })),
    };
  });
  return { kind: 'entries', head: entriesHead(filter, names), rows, more };
}
