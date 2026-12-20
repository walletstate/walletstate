import { dottedDay, isDay, pastDay } from './as-of-date';

describe('the date of the figures', () => {
  it('knows real calendar days', () => {
    expect(['2026-11-30', '2024-02-29'].map(isDay)).toEqual([true, true]);
    expect(
      ['2026-02-30', '2026-13-01', '2026-00-10', 'abc', '', '2026-1-1', undefined].map(isDay),
    ).toEqual(Array(7).fill(false));
  });

  it('shows only a day before today in the wallet’s zone', () => {
    const now = Date.parse('2026-12-19T22:30:00Z');
    expect(pastDay('2026-12-19', 'UTC', now)).toBeNull();
    expect(pastDay('2026-12-19', 'Europe/Kyiv', now)).toBe('2026-12-19');
    expect(pastDay('2026-12-20', 'Europe/Kyiv', now)).toBeNull();
    expect(pastDay('2026-12-18', 'Europe/Kyiv', now)).toBe('2026-12-18');
    expect(pastDay('2027-01-01', 'Europe/Kyiv', now)).toBeNull();
    expect(pastDay('abc', 'Europe/Kyiv', now)).toBeNull();
  });

  it('writes a day the way the screens do', () => {
    expect(dottedDay('2026-11-30')).toBe('30.11.2026');
  });
});
