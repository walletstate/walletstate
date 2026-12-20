import { periodDays, presetDays } from './period-span';

describe('presetDays', () => {
  it('Last 12 months: the 11 whole months before the current one and the current one to today', () => {
    expect(presetDays('last-12-months', '2026-12-13')).toEqual({
      from: '2026-01-01',
      to: '2026-12-13',
    });
    expect(presetDays('last-12-months', '2027-01-05')).toEqual({
      from: '2026-02-01',
      to: '2027-01-05',
    });
    expect(presetDays('last-12-months', '2028-02-29')).toEqual({
      from: '2027-03-01',
      to: '2028-02-29',
    });
    expect(presetDays('last-12-months', '2026-12-31').from).toBe('2026-01-01');
  });

  it('keeps the other presets as the server resolves them', () => {
    expect(presetDays('this-week', '2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(presetDays('last-month', '2026-12-13')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(presetDays('last-30-days', '2026-12-13')).toEqual({
      from: '2026-11-14',
      to: '2026-12-13',
    });
    expect(presetDays('last-year', '2026-12-13')).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });
});

describe('periodDays', () => {
  it('takes the range of a filter without a preset, open ends included', () => {
    expect(periodDays({ period: null, from: '2026-11-01', to: null }, '2026-12-13')).toEqual({
      from: '2026-11-01',
      to: null,
    });
  });
});
