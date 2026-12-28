import type { AssetId, CardContent } from '../../api/generated';
import {
  balances,
  entriesCard,
  entriesFilter,
  incomeExpenses,
  incomeExpensesTrend,
  netWorthTrend,
  paymentsCard,
  savedFilter,
  topCategories,
} from '../../../testing/home-fixture';
import { type ViewChoice, followers, shownContent } from './dashboard-view';

const lastMonth: ViewChoice = {
  period: { period: 'last-month', from: null, to: null },
  step: null,
  currency: null,
};

const periodOf = (content: CardContent) =>
  'filter' in content
    ? content.filter.period
    : content.type === 'NetWorthTrend'
      ? content.period
      : undefined;

const stepOf = (content: CardContent) => ('step' in content ? content.step : undefined);

describe('the card to show under a common choice', () => {
  it('Last month on every card: the period is replaced, the rest of the filter stays', () => {
    const cards = [
      incomeExpenses(),
      netWorthTrend(),
      topCategories({ filter: savedFilter({ account: ['42'] }) }),
    ];
    const shown = cards.map((c) => shownContent(c.content, lastMonth));
    expect(shown.map(periodOf)).toEqual(['last-month', 'last-month', 'last-month']);
    expect(shown[2]).toMatchObject({ filter: { account: ['42'] } });
    expect(periodOf(cards[0]!.content)).toBe('this-month');
  });

  it('Cards without a period: they stay the same', () => {
    for (const card of [balances(), paymentsCard()])
      expect(shownContent(card.content, lastMonth)).toBe(card.content);
  });

  it('Entries of all dates stay, those of a period follow', () => {
    const all = entriesCard();
    const month = entriesCard({ filter: entriesFilter({ period: 'this-month' }) });
    expect(shownContent(all.content, lastMonth)).toBe(all.content);
    expect(periodOf(shownContent(month.content, lastMonth))).toBe('last-month');
  });

  it('Card with its own period: neither the period nor the step is replaced', () => {
    const card = netWorthTrend({ ownPeriod: true, step: 'month' });
    expect(shownContent(card.content, { ...lastMonth, step: 'day' })).toBe(card.content);
  });

  it('Period without a step: the chart leaves the step to the server', () => {
    const card = incomeExpensesTrend({ step: 'month' });
    const shown = shownContent(card.content, lastMonth);
    expect(periodOf(shown)).toBe('last-month');
    expect(stepOf(shown)).toBeUndefined();
  });

  it('Step without a period: charts keep their periods', () => {
    const cards = [
      netWorthTrend(),
      incomeExpensesTrend({ filter: savedFilter({ period: 'this-year' }), step: 'month' }),
    ];
    const shown = cards.map((c) =>
      shownContent(c.content, { period: null, step: 'quarter', currency: null }),
    );
    expect(shown.map(periodOf)).toEqual(['last-12-months', 'this-year']);
    expect(shown.map(stepOf)).toEqual(['quarter', 'quarter']);
  });

  it('a chosen currency goes to every card with one, also one with its own period', () => {
    const currency = '7' as AssetId;
    const choice: ViewChoice = { period: null, step: null, currency };
    const own = netWorthTrend({ ownPeriod: true });
    expect(shownContent(own.content, choice)).toMatchObject({ currency });
    const entries = entriesCard();
    expect(shownContent(entries.content, choice)).toBe(entries.content);
  });

  it('counts the cards each choice changes', () => {
    const counts = followers([
      incomeExpenses(),
      netWorthTrend({ ownPeriod: true }),
      balances(),
      entriesCard(),
    ]);
    expect(counts).toEqual({ period: 1, step: 0, currency: 3, total: 4 });
  });
});
