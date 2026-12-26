import type { IncomeExpensesTrend } from '../../../../api/generated';
import { signOf } from '../../../../core/entries/decimal';
import { ledgerFilterQuery } from '../../../../core/ledger-filter/ledger-filter';
import type { CardData, FlowsQuery, Need } from '../../card-data';
import { chartFailure, chartPeriod } from '../chart';
import type { CardResult, FilterHead } from '../card-result';
import { filterGone, narrowingText, readFilter } from '../filter';

const hasStep = (content: IncomeExpensesTrend) => (content.step ? { step: content.step } : {});
const hasCurrency = (content: IncomeExpensesTrend) =>
  content.currency ? { in: content.currency } : {};

/** The question the card asks: its filter, step and currency; `show` is only how the answer is drawn. */
export function flowsQuery(content: IncomeExpensesTrend): FlowsQuery | null {
  const filter = readFilter(content.filter);
  return filter
    ? { ...ledgerFilterQuery(filter), ...hasStep(content), ...hasCurrency(content) }
    : null;
}

/** The series «Витрати й доходи в часі» asks for. */
export function incomeExpensesTrendNeeds(content: IncomeExpensesTrend): readonly Need[] {
  const query = flowsQuery(content);
  return query ? [{ kind: 'flows', query }] : [];
}

/** The sides of a point that count in what the card draws; the result is made of both. */
export const sidesOf = (show: IncomeExpensesTrend['show']): readonly ('income' | 'expenses')[] =>
  show === 'Income' ? ['income'] : show === 'Expenses' ? ['expenses'] : ['income', 'expenses'];

/** «Витрати й доходи в часі» as it can be shown now. */
export function presentIncomeExpensesTrend(
  content: IncomeExpensesTrend,
  data: CardData,
): CardResult {
  const filter = readFilter(content.filter);
  if (!filter) return { kind: 'filterGone' };
  const base = data.status(['assets', 'accounts', 'ledger']);
  if (base === 'failed') return { kind: 'failed', failure: null };
  if (base === 'loading') return { kind: 'loading' };
  const names = data.ledger.names();
  if (filterGone(filter, names)) return { kind: 'filterGone' };
  if (!content.currency && !data.reporting()) return { kind: 'noChartCurrency' };
  const query = flowsQuery(content);
  const entry = query ? data.flowsOf(query) : undefined;
  const q = ledgerFilterQuery(filter);
  const head = (answered?: { from: string; to: string } | null): FilterHead => ({
    ...chartPeriod(filter, answered, data),
    narrowing: narrowingText(filter, names),
    analytics: { ...q, compare: 'none', ...hasStep(content), ...hasCurrency(content) },
    entries: q,
  });
  if (entry?.status === 'failed') return chartFailure(entry.failure, content.step);
  if (entry?.status !== 'ready') return { kind: 'chartLoading', head: head() };
  const series = entry.value;
  const shown = head(series.period);
  const sides = sidesOf(content.show);
  const none = series.points.every((p) => sides.every((side) => signOf(p[side]) === 0));
  const left = series.points.some((p) =>
    p.unconverted.some((u) => sides.some((side) => signOf(u[side]) !== 0)),
  );
  if (none && !left) {
    const { show } = content;
    const side = show === 'Income' || show === 'Expenses' ? show : 'both';
    return { kind: 'noSums', head: shown, side };
  }
  return {
    kind: 'flowsChart',
    head: shown,
    series,
    show: content.show,
    unitOf: (id) => data.assetOf(id),
  };
}
