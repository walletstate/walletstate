import type { IncomeExpenses } from '../../../../api/generated';
import { compareQuery } from '../../../../core/analytics/compare';
import { type SummaryFigure, percentText } from '../../../../core/analytics/totals-view';
import { percentChange, signOf } from '../../../../core/entries/decimal';
import type { CardData, Need } from '../../card-data';
import type { CardResult, FlowFigure, FlowGroup } from '../card-result';
import { filterHead, readTotals, totalsNeeds } from '../filter';

const compareOf = (content: IncomeExpenses) =>
  compareQuery(content.compare === 'Previous' ? { kind: 'previous' } : { kind: 'none' });

/** The totals «Витрати й доходи» asks for. */
export function incomeExpensesNeeds(content: IncomeExpenses): readonly Need[] {
  return totalsNeeds(content.filter, compareOf(content));
}

function figure(f: SummaryFigure, withChange: boolean): FlowFigure {
  return {
    amount: f.amount,
    was: f.was,
    change: withChange && f.was !== null ? percentText(percentChange(f.amount, f.was)) : null,
    positive: signOf(f.amount) > 0,
    negative: signOf(f.amount) < 0,
  };
}

/** «Витрати й доходи» as it can be shown now: the summary of «Аналітика» per asset. */
export function presentIncomeExpenses(content: IncomeExpenses, data: CardData): CardResult {
  const read = readTotals(content.filter, compareOf(content), data);
  if (read.kind === 'result') return read.result;
  const head = filterHead(read.filter, data.ledger.names(), read.totals, content.compare);
  if (read.view.summary.length === 0) return { kind: 'noSums', head, side: 'both' };
  const groups = read.view.summary.map((row): FlowGroup => ({
    asset: data.assetOf(row.asset),
    income: figure(row.income, true),
    expenses: figure(row.expenses, true),
    result: figure(row.result, false),
  }));
  return {
    kind: 'flow',
    head,
    noPrevious: content.compare === 'Previous' && !read.totals.compared,
    groups,
  };
}
