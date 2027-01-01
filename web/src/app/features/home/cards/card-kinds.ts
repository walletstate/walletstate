import type { Card, CardContent } from '../../../api/generated';
import type { IconName } from '../../../ui/icon/icons';
import type { CardData, Need } from '../card-data';
import { allocationKey, presentAllocation } from './allocation/allocation';
import { balancesKeys, presentBalances } from './balances/balances';
import type { CardResult } from './card-result';
import type { CardType } from './card-model';
import { ChartPeriod, DefaultDays, DefaultRows, typeOf } from './card-model';
import { entriesNeeds, presentEntries } from './entries/entries';
import { emptyLedgerFilter } from '../../../core/ledger-filter/ledger-filter';
import { savedFilter, newFilter } from './filter';
import { incomeExpensesNeeds, presentIncomeExpenses } from './income-expenses/income-expenses';
import { netWorthKeys, presentNetWorth } from './net-worth/net-worth';
import {
  incomeExpensesTrendNeeds,
  presentIncomeExpensesTrend,
} from './income-expenses-trend/income-expenses-trend';
import { netWorthTrendNeeds, presentNetWorthTrend } from './net-worth-trend/net-worth-trend';
import { presentTopCategories, topCategoriesNeeds } from './top-categories/top-categories';
import { moneyFlowNeeds, presentMoneyFlow } from './money-flow/money-flow';
import { presentRatio, ratioNeeds } from './ratio/ratio';
import { presentUnsorted, unsortedNeeds } from './unsorted/unsorted';
import { paymentsNeeds, presentUpcomingPayments } from './upcoming-payments/upcoming-payments';

/** What the page knows about a type of card: how it is named, drawn and started. */
export interface CardKind {
  readonly type: CardType;
  readonly name: string;
  readonly summary: string;
  readonly icon: IconName;
  /** The size of a new card. */
  readonly width: number;
  readonly height: number;
  readonly start: () => CardContent;
  /** The valuations and totals the card reads, asked for once the card is on the screen. */
  readonly needs: (content: CardContent, data: CardData) => readonly Need[];
  readonly present: (content: CardContent, data: CardData) => CardResult;
}

function kind<T extends CardType>(
  def: Omit<CardKind, 'needs' | 'present' | 'start'> & { readonly type: T } & {
    readonly start: () => Extract<CardContent, { type: T }>;
    readonly needs: (content: Extract<CardContent, { type: T }>, data: CardData) => readonly Need[];
    readonly present: (content: Extract<CardContent, { type: T }>, data: CardData) => CardResult;
  },
): CardKind {
  const is = (c: CardContent): c is Extract<CardContent, { type: T }> => c.type === def.type;
  return {
    ...def,
    needs: (c, data) => (is(c) ? def.needs(c, data) : []),
    present: (c, data) => (is(c) ? def.present(c, data) : { kind: 'unknown' }),
  };
}

/** Every type the server has: a new one without an entry here does not compile. */
export const cardKinds: Record<CardType, CardKind> = {
  NetWorth: kind({
    type: 'NetWorth',
    name: $localize`:@@dash.type.netWorth:Net worth`,
    summary: $localize`:@@dash.type.netWorthText:The sum of accounts in one or more currencies`,
    icon: 'coin',
    width: 4,
    height: 2,
    start: () => ({ type: 'NetWorth', accounts: [], folders: [], currencies: [] }),
    needs: (c) => netWorthKeys(c).map((key) => ({ kind: 'valuation', key })),
    present: presentNetWorth,
  }),
  NetWorthTrend: kind({
    type: 'NetWorthTrend',
    name: $localize`:@@dash.type.netWorthTrend:Net worth over time`,
    summary: $localize`:@@dash.type.netWorthTrendText:How the sum of the accounts changes`,
    icon: 'trend',
    width: 6,
    height: 4,
    start: () => ({
      type: 'NetWorthTrend',
      accounts: [],
      folders: [],
      period: ChartPeriod,
    }),
    needs: netWorthTrendNeeds,
    present: presentNetWorthTrend,
  }),
  Balances: kind({
    type: 'Balances',
    name: $localize`:@@dash.type.balances:Balances`,
    summary: $localize`:@@dash.type.balancesText:A line per folder or account`,
    icon: 'wallet',
    width: 4,
    height: 3,
    start: () => ({ type: 'Balances', accounts: [], folders: [] }),
    needs: (c) => balancesKeys(c).map((key) => ({ kind: 'valuation', key })),
    present: presentBalances,
  }),
  Allocation: kind({
    type: 'Allocation',
    name: $localize`:@@dash.type.allocation:Balance split`,
    summary: $localize`:@@dash.type.allocationText:What the sum is made of: a ring chart by types, accounts or folders`,
    icon: 'pie',
    width: 6,
    height: 5,
    start: () => ({ type: 'Allocation', accounts: [], folders: [], groupBy: 'Types' }),
    needs: (c) => [{ kind: 'valuation', key: allocationKey(c) }],
    present: presentAllocation,
  }),
  IncomeExpenses: kind({
    type: 'IncomeExpenses',
    name: $localize`:@@dash.type.incomeExpenses:Income and expenses`,
    summary: $localize`:@@dash.type.incomeExpensesText:A period's totals next to the previous one`,
    icon: 'cash',
    width: 4,
    height: 3,
    start: () => ({
      type: 'IncomeExpenses',
      filter: savedFilter(newFilter),
      compare: 'Previous',
    }),
    needs: incomeExpensesNeeds,
    present: presentIncomeExpenses,
  }),
  IncomeExpensesTrend: kind({
    type: 'IncomeExpensesTrend',
    name: $localize`:@@dash.type.incomeExpensesTrend:Income and expenses over time`,
    summary: $localize`:@@dash.type.incomeExpensesTrendText:Bars by days, months or years`,
    icon: 'analytics',
    width: 6,
    height: 4,
    start: () => ({
      type: 'IncomeExpensesTrend',
      filter: savedFilter({ ...newFilter, period: ChartPeriod }),
      show: 'Both',
    }),
    needs: incomeExpensesTrendNeeds,
    present: presentIncomeExpensesTrend,
  }),
  TopCategories: kind({
    type: 'TopCategories',
    name: $localize`:@@dash.type.topCategories:Top categories`,
    summary: $localize`:@@dash.type.topCategoriesText:Shares of categories as a list or a ring`,
    icon: 'cart',
    width: 4,
    height: 4,
    start: () => ({
      type: 'TopCategories',
      filter: savedFilter(newFilter),
      side: 'Expenses',
      groupBy: 'Categories',
      limit: 5,
    }),
    needs: topCategoriesNeeds,
    present: presentTopCategories,
  }),
  MoneyFlow: kind({
    type: 'MoneyFlow',
    name: $localize`:@@dash.type.moneyFlow:Money flow`,
    summary: $localize`:@@dash.type.moneyFlowText:Where the money came from and where it went`,
    icon: 'flow',
    width: 8,
    height: 6,
    start: () => ({
      type: 'MoneyFlow',
      filter: savedFilter(newFilter),
      groupBy: 'Folders',
      limit: DefaultRows,
    }),
    needs: moneyFlowNeeds,
    present: presentMoneyFlow,
  }),
  Ratio: kind({
    type: 'Ratio',
    name: $localize`:@@dash.type.ratio:Ratio`,
    summary: $localize`:@@dash.type.ratioText:One sum as a percentage of another`,
    icon: 'meter',
    width: 4,
    height: 4,
    start: () => ({
      type: 'Ratio',
      part: { show: 'Expenses', filter: savedFilter(emptyLedgerFilter) },
      whole: { show: 'Income', filter: savedFilter(emptyLedgerFilter) },
      period: ChartPeriod,
    }),
    needs: ratioNeeds,
    present: presentRatio,
  }),
  Entries: kind({
    type: 'Entries',
    name: $localize`:@@dash.type.entries:Entries`,
    summary: $localize`:@@dash.type.entriesText:The latest entries of a filter`,
    icon: 'entries',
    width: 4,
    height: 5,
    start: () => ({ type: 'Entries', filter: savedFilter(emptyLedgerFilter), limit: DefaultRows }),
    needs: entriesNeeds,
    present: presentEntries,
  }),
  Unsorted: kind({
    type: 'Unsorted',
    name: $localize`:@@dash.type.unsorted:Unsorted`,
    summary: $localize`:@@dash.type.unsortedText:How many entries wait in the queue`,
    icon: 'inbox',
    width: 3,
    height: 2,
    start: () => ({ type: 'Unsorted' }),
    needs: unsortedNeeds,
    present: presentUnsorted,
  }),
  UpcomingPayments: kind({
    type: 'UpcomingPayments',
    name: $localize`:@@dash.type.payments:Upcoming payments`,
    summary: $localize`:@@dash.type.paymentsText:Deposits, bonds, funds and stocks`,
    icon: 'calendar',
    width: 4,
    height: 5,
    start: () => ({
      type: 'UpcomingPayments',
      subjects: [],
      folders: [],
      days: DefaultDays,
      limit: DefaultRows,
    }),
    needs: paymentsNeeds,
    present: presentUpcomingPayments,
  }),
};

export const cardTypes = Object.keys(cardKinds) as readonly CardType[];

/** The kind of a card, or undefined for a type this page does not know (a newer server's). */
export const kindOf = (card: Card): CardKind | undefined => kindNamed(typeOf(card));

const kindNamed = (type: string): CardKind | undefined =>
  Object.hasOwn(cardKinds, type) ? cardKinds[type as CardType] : undefined;

/** What a card is called: its title, else its type's name; a placeholder goes by the stored type. */
export function cardName(card: Card): string {
  const title = card.title?.trim();
  const type = card.content.type === 'Unsupported' ? card.content.storedType : typeOf(card);
  return title || kindNamed(type ?? '')?.name || $localize`:@@dash.unknownCard:Card of a new type`;
}
