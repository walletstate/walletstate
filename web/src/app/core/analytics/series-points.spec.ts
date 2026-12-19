import { dayBefore, pointCount, stepsFor } from './series-points';

describe('points of a series', () => {
  it('counts the calendar steps a period touches', () => {
    expect(pointCount('day', '2026-12-01', '2026-12-13')).toBe(13);
    expect(pointCount('week', '2026-12-07', '2026-12-13')).toBe(1);
    expect(pointCount('week', '2026-12-06', '2026-12-07')).toBe(2);
    expect(pointCount('month', '2026-01-01', '2026-12-13')).toBe(12);
    expect(pointCount('month', '2025-12-31', '2026-01-01')).toBe(2);
    expect(pointCount('quarter', '2026-03-31', '2026-04-01')).toBe(2);
    expect(pointCount('quarter', '2026-01-01', '2026-12-31')).toBe(4);
    expect(pointCount('year', '2024-03-10', '2026-12-13')).toBe(3);
  });

  it('offers only the steps that give at most 400 points', () => {
    expect(stepsFor({ from: '2020-01-01', to: '2026-12-31' })).toEqual([
      'week',
      'month',
      'quarter',
      'year',
    ]);
    expect(stepsFor({ from: '2026-12-01', to: '2026-12-13' })).toHaveLength(5);
  });

  it('offers every step when the period is not known', () => {
    expect(stepsFor(null)).toHaveLength(5);
    expect(stepsFor({ from: '2020-01-01', to: null })).toHaveLength(5);
  });
});

describe('the day before a period', () => {
  it('is the date the opening value is of', () => {
    expect(dayBefore('2026-01-01')).toBe('2025-12-31');
    expect(dayBefore('2026-03-01')).toBe('2026-02-28');
  });
});
