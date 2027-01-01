import type { AssetId, Card, CardContent, SeriesStep } from '../../api/generated';
import type { PeriodValue } from '../../ui/ledger-filter/period-choice';

/**
 * The period, step and currency a member chose for the open dashboard, over those of its cards. It is only how the
 * dashboard is looked at: nothing of it is saved. `period` is null unless a preset or a date is chosen.
 */
export interface ViewChoice {
  readonly period: PeriodValue | null;
  readonly step: SeriesStep | null;
  readonly currency: AssetId | null;
}

export const isChosen = (choice: ViewChoice): boolean =>
  !!(choice.period || choice.step || choice.currency);

/** A card's own period as it saves it. */
interface Dated {
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
}

const hasPeriod = (of: Dated): boolean => !!(of.period || of.from || of.to);

export const keepsOwnPeriod = (content: CardContent): boolean =>
  'ownPeriod' in content && content.ownPeriod === true;

/** Whether the card takes the common period: it has one of its own and does not keep it. */
export function followsPeriod(content: CardContent): boolean {
  if (keepsOwnPeriod(content)) return false;
  if (content.type === 'NetWorthTrend' || content.type === 'Ratio') return hasPeriod(content);
  return 'filter' in content && hasPeriod(content.filter);
}

const isChartContent = (content: CardContent) =>
  content.type === 'NetWorthTrend' || content.type === 'IncomeExpensesTrend';

export const followsStep = (content: CardContent): boolean =>
  isChartContent(content) && followsPeriod(content);

const WithCurrency: readonly CardContent['type'][] = [
  'NetWorth',
  'Balances',
  'IncomeExpenses',
  'TopCategories',
  'NetWorthTrend',
  'IncomeExpensesTrend',
  'Allocation',
  'MoneyFlow',
  'Ratio',
];

export const hasCurrencySetting = (content: CardContent): boolean =>
  WithCurrency.includes(content.type);

/** The period, or the filter that has one, with the chosen period in place of its own. */
function withPeriod<T extends object>(of: T, chosen: PeriodValue): T {
  const {
    period: _period,
    from: _from,
    to: _to,
    ...rest
  } = of as T & Partial<Record<keyof PeriodValue, unknown>>;
  return {
    ...rest,
    ...(chosen.period ? { period: chosen.period } : {}),
    ...(chosen.from ? { from: chosen.from } : {}),
    ...(chosen.to ? { to: chosen.to } : {}),
  } as T;
}

/**
 * The content a card shows under the choice; the stored one itself when nothing applies to it. What the card asks for,
 * its figures, name, states and links are all made of this, so they cannot disagree.
 */
export function shownContent(content: CardContent, choice: ViewChoice | null): CardContent {
  if (!choice || !isChosen(choice)) return content;
  let shown = content;
  const { period, step, currency } = choice;
  if (period && followsPeriod(content)) {
    if (shown.type === 'NetWorthTrend' || shown.type === 'Ratio') shown = withPeriod(shown, period);
    else if ('filter' in shown) shown = { ...shown, filter: withPeriod(shown.filter, period) };
  }
  if (
    followsStep(content) &&
    (shown.type === 'NetWorthTrend' || shown.type === 'IncomeExpensesTrend')
  ) {
    if (step) shown = { ...shown, step };
    else if (period) {
      // A step chosen for the card's own period means nothing for another: the server picks one.
      const { step: _step, ...rest } = shown;
      shown = rest as typeof shown;
    }
  }
  if (currency && hasCurrencySetting(shown)) {
    shown =
      shown.type === 'NetWorth'
        ? { ...shown, currencies: [currency] }
        : ({ ...shown, currency } as CardContent);
  }
  return shown;
}

/** How many cards of a dashboard each choice changes. */
export function followers(cards: readonly Card[]) {
  const count = (of: (content: CardContent) => boolean) =>
    cards.filter((c) => of(c.content)).length;
  return {
    period: count(followsPeriod),
    step: count(followsStep),
    currency: count(hasCurrencySetting),
    total: cards.length,
  };
}
