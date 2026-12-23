import type { NetWorthSeries } from '../../api/generated';
import { lineSummary } from './line-summary';

const series = (more: Partial<NetWorthSeries> = {}): NetWorthSeries => ({
  asset: '1' as never,
  step: 'month',
  period: { from: '2026-01-01', to: '2026-12-13' },
  opening: { total: '200000', unconverted: [], ownPriced: [] },
  points: [
    {
      from: '2026-12-01',
      to: '2026-12-13',
      complete: false,
      total: '250000',
      unconverted: [],
      ownPriced: [],
    },
  ],
  ...more,
});

describe('the summary of a line', () => {
  it('A year of net worth: the last value, the change and the day before the period', () => {
    expect(lineSummary(series())).toEqual({
      total: '250000',
      change: { amount: '50000', percent: '+25 %', since: '31.12.2025' },
    });
  });

  it('has no change without an opening value, and nothing without points', () => {
    expect(lineSummary(series({ opening: null }))?.change).toBeNull();
    expect(lineSummary(series({ points: [] }))).toBeNull();
    expect(lineSummary(null)).toBeNull();
  });
});
