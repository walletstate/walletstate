import type { NetWorthQuery } from '../../card-data';
import type { NetWorthTrend } from '../../../../api/generated';
import { periodDays } from '../../../../core/analytics/period-span';
import { dayKey } from '../../../../core/entries/entry-time';
import { type LedgerFilter, ledgerFilterQuery } from '../../../../core/ledger-filter/ledger-filter';
import type { CardData, Need } from '../../card-data';
import { chartFailure, chartPeriod } from '../chart';
import type { CardResult, ChartHead } from '../card-result';
import { narrowingText, readFilter } from '../filter';
import { isChosen, resolve } from '../selection';

/** The filter a chart of net worth is: its period and accounts, as the ledger filter reads them. */
export function trendFilter(content: NetWorthTrend): LedgerFilter | null {
  return readFilter({
    period: content.period ?? null,
    from: content.from ?? null,
    to: content.to ?? null,
    kind: [],
    account: content.accounts,
    category: [],
    asset: [],
    subject: [],
    folder: content.folders,
    tag: [],
  });
}

/** The question the card asks: its period and accounts, the step, the currency and market prices, when it has them. */
export function netWorthQuery(content: NetWorthTrend, filter: LedgerFilter): NetWorthQuery {
  const q = ledgerFilterQuery(filter);
  return {
    ...(q.period ? { period: q.period } : {}),
    ...(q.from ? { from: q.from } : {}),
    ...(q.to ? { to: q.to } : {}),
    ...(q.account ? { account: q.account } : {}),
    ...(q.folder ? { folder: q.folder } : {}),
    ...(content.step ? { step: content.step } : {}),
    ...(content.currency ? { in: content.currency } : {}),
    ...(content.prices === 'Market' ? { prices: 'market' } : {}),
  };
}

/** The series «Чиста вартість у часі» asks for. */
export function netWorthTrendNeeds(content: NetWorthTrend): readonly Need[] {
  const filter = trendFilter(content);
  return filter ? [{ kind: 'netWorth', query: netWorthQuery(content, filter) }] : [];
}

/** «Чиста вартість у часі» as it can be shown now. */
export function presentNetWorthTrend(content: NetWorthTrend, data: CardData): CardResult {
  const filter = trendFilter(content);
  if (!filter) return { kind: 'unknown' };
  const chosen = isChosen(content);
  const base = data.status(['assets', 'accounts', 'ledger']);
  if (base === 'failed') return { kind: 'failed', failure: null };
  if (base === 'loading') return { kind: 'loading' };
  if (chosen && !resolve(content, data.lookups.accounts(), data.tree()).exists)
    return { kind: 'gone' };
  if (!content.currency && !data.reporting()) return { kind: 'noChartCurrency' };
  const query = netWorthQuery(content, filter);
  const entry = data.netWorthOf(query);
  const head = (answered?: { from: string; to: string } | null): ChartHead => ({
    ...chartPeriod(filter, answered, data),
    narrowing: narrowingText(filter, data.ledger.names()),
    analytics: { ...query },
    analyticsPath: '/analytics/net-worth',
    entries: null,
    market: content.prices === 'Market',
  });
  if (entry?.status === 'failed') return chartFailure(entry.failure, content.step);
  if (entry?.status !== 'ready') return { kind: 'chartLoading', head: head() };
  const series = entry.value;
  const shown = head(series.period);
  if (series.points.length === 0) {
    const days = periodDays(filter, dayKey(Date.now(), data.zone()));
    const notStarted =
      !filter.period && days.from !== null && days.from > dayKey(Date.now(), data.zone());
    return { kind: 'chartNothing', head: shown, started: !notStarted };
  }
  return {
    kind: 'netWorthChart',
    head: shown,
    series,
    unitOf: (id) => data.assetOf(id),
    nameOf: (id) => data.nameOf(id),
  };
}
