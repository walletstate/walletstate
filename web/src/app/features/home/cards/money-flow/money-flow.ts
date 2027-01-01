import type { Params } from '@angular/router';

import type { AccountId, AssetId, MoneyFlow } from '../../../../api/generated';
import { sumsQuery } from '../../../../core/analytics/sum-links';
import { spanText } from '../../../../core/analytics/span-text';
import { periodDays } from '../../../../core/analytics/period-span';
import { dayKey } from '../../../../core/entries/entry-time';
import { periodName, periodText } from '../../../../core/ledger-filter/ledger-chips';
import { type LedgerFilter, ledgerFilterQuery } from '../../../../core/ledger-filter/ledger-filter';
import type { CardData, Need, TotalsQuery } from '../../card-data';
import type { CardResult, FilterHead } from '../card-result';
import { failedWith, filterHead, narrowingText, readFilter, readTotals } from '../filter';
import { type FlowTarget, flowFigures } from './figures';

const currencyOf = (content: MoneyFlow, data: CardData): AssetId | null =>
  content.currency ?? data.reporting() ?? null;

const queryOf = (filter: LedgerFilter, currency: AssetId): TotalsQuery => ({
  ...ledgerFilterQuery(filter),
  in: currency,
});

export function moneyFlowNeeds(content: MoneyFlow, data: CardData): readonly Need[] {
  const filter = readFilter(content.filter);
  if (!filter) return [];
  const currency = currencyOf(content, data);
  if (!currency) return [{ kind: 'ledger' }];
  const query = queryOf(filter, currency);
  return [
    { kind: 'totals', query },
    { kind: 'placements', query },
  ];
}

function headWithoutSums(filter: LedgerFilter, data: CardData): FilterHead {
  const query = ledgerFilterQuery(filter);
  const span = periodDays(filter, dayKey(Date.now(), data.zone()));
  return {
    period: filter.period ? periodName(filter.period) : periodText(filter),
    dates: filter.period ? spanText(span) : null,
    narrowing: narrowingText(filter, data.ledger.names()),
    analytics: { ...query, compare: 'none' },
    entries: query,
  };
}

/** The filter of «Операції» behind a row: the card's, with the row's values in place of those of the same kind. */
function linkOf(
  target: FlowTarget,
  filter: LedgerFilter,
  folderKind: (id: string) => string | undefined,
  currency: AssetId,
): Params {
  if (target.dimension === 'categories')
    return sumsQuery(
      filter,
      (id) => folderKind(id) as never,
      target.ids as readonly AccountId[],
      currency,
      null,
      true,
    );
  const replaced = target.dimension === 'assets' ? 'Assets' : 'Accounts';
  return ledgerFilterQuery({
    ...filter,
    [target.dimension]: target.ids,
    // The limits are of the money paid; beside an asset they would be read as its units.
    ...(target.dimension === 'assets' ? { amountMin: null, amountMax: null } : {}),
    folders: filter.folders.filter((id) => folderKind(id) !== replaced),
  });
}

/** «Рух коштів» as it can be shown now. */
export function presentMoneyFlow(content: MoneyFlow, data: CardData): CardResult {
  const filter = readFilter(content.filter);
  if (!filter) return { kind: 'filterGone' };
  const currency = currencyOf(content, data);
  if (!currency) {
    const status = data.status(['assets', 'accounts', 'ledger']);
    if (status === 'failed') return { kind: 'failed', failure: null };
    if (status === 'loading') return { kind: 'loading' };
    return { kind: 'moneyFlowNoCurrency', head: headWithoutSums(filter, data) };
  }
  const placed = data.placements(queryOf(filter, currency));
  if (placed?.status === 'failed')
    return failedWith(placed.failure, 'AssetNotFound')
      ? { kind: 'currencyGone' }
      : { kind: 'failed', failure: placed.failure };
  const read = readTotals(content.filter, {}, data, currency);
  if (read.kind === 'result') return read.result;
  if (placed?.status !== 'ready') return { kind: 'loading' };
  const head = filterHead(read.filter, data.ledger.names(), read.totals, 'None', currency);
  const trees = data.lookups.trees();
  const ledger = data.ledger.trees();
  const figures = flowFigures({
    categories: read.totals.rows,
    placements: placed.value.rows,
    currency,
    accounts: data.lookups.index(),
    trees: { Income: trees.Income, Expense: trees.Expense },
    assetNodes: ledger.assets?.flatMap((g) => g.nodes) ?? [],
    accountNodes: ledger.accounts?.flatMap((g) => g.nodes) ?? [],
    assetName: (id) => data.nameOf(id),
    groupBy: content.groupBy,
    limit: content.limit,
    narrowed: narrowingText(read.filter, data.ledger.names()) !== null,
  });
  const links = new Map<string, Params>();
  for (const row of [...figures.from, ...figures.to])
    if (row.target) links.set(row.id, linkOf(row.target, read.filter, read.folderKind, currency));
  return {
    kind: 'moneyFlow',
    head,
    figures,
    links,
    asset: data.assetOf(currency),
    unpriced: figures.unpriced.map((u) => ({
      side: u.side,
      item: { id: u.asset, unit: data.assetOf(u.asset), amount: u.amount, note: null },
    })),
  };
}
