import type { IncomeExpenses } from '../../../../api/generated';
import { compareQuery } from '../../../../core/analytics/compare';
import {
  type SummaryFigure,
  type SummaryRow,
  percentText,
} from '../../../../core/analytics/totals-view';
import { type Side, leftItems } from '../../../../core/analytics/unpriced';
import { percentChange, signOf } from '../../../../core/entries/decimal';
import type { CardData, Need } from '../../card-data';
import type { CardResult, FlowFigure, FlowGroup } from '../card-result';
import { filterHead, readTotals, totalsNeeds } from '../filter';

const compareOf = (content: IncomeExpenses) =>
  compareQuery(content.compare === 'Previous' ? { kind: 'previous' } : { kind: 'none' });

/** The totals «Витрати й доходи» asks for. */
export function incomeExpensesNeeds(content: IncomeExpenses): readonly Need[] {
  return totalsNeeds(content.filter, compareOf(content), content.currency);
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

/** What is not counted, said with the plain word of its side beside it. */
export const sideWord = (side: Side): string =>
  side === 'income'
    ? $localize`:@@dash.unpricedIncome:income`
    : $localize`:@@dash.unpricedExpenses:expenses`;

/** «Витрати й доходи» as it can be shown now: the summary of «Аналітика» per asset, or in the card's currency. */
export function presentIncomeExpenses(content: IncomeExpenses, data: CardData): CardResult {
  const currency = content.currency ?? null;
  const read = readTotals(content.filter, compareOf(content), data, currency);
  if (read.kind === 'result') return read.result;
  const head = filterHead(read.filter, data.ledger.names(), read.totals, content.compare, currency);
  const unpriced = leftItems(
    read.left,
    (id) => data.assetOf(id),
    ['expenses', 'income'],
    sideWord,
    true,
  );
  const compared = !!read.totals.compared;
  const zero: SummaryFigure = { amount: '0', was: compared ? '0' : null };
  const summary: readonly SummaryRow[] =
    currency && read.view.summary.length === 0 && unpriced.length > 0
      ? [{ asset: currency, income: zero, expenses: zero, result: zero }]
      : read.view.summary;
  if (summary.length === 0) return { kind: 'noSums', head, side: 'both' };
  const groups = summary.map((row): FlowGroup => ({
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
    unpriced,
  };
}
