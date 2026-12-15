import {
  dayBefore,
  dayKey,
  dayText,
  dateOf,
  dateTimeOf,
  endOfDay,
  instantToLocal,
  localToInstant,
  shortDateTimeOf,
  timeOf,
} from './entry-time';

describe('entry times', () => {
  it('turns a local time in a zone into an instant and back', () => {
    expect(localToInstant('2026-11-26T14:32', 'Europe/Kyiv')).toBe('2026-11-26T12:32:00.000Z');
    expect(localToInstant('2026-07-01T14:32', 'Europe/Kyiv')).toBe('2026-07-01T11:32:00.000Z');
    expect(instantToLocal('2026-11-26T12:32:00Z', 'Europe/Kyiv')).toBe('2026-11-26T14:32');
    expect(instantToLocal('2026-11-26T12:32:00Z', 'America/New_York')).toBe('2026-11-26T07:32');
  });

  it('puts the end of a day in the zone it is asked in', () => {
    expect(endOfDay('2026-03-05', 'Europe/Kyiv')).toBe('2026-03-05T21:59:59.999Z');
    expect(endOfDay('2026-03-05', 'UTC')).toBe('2026-03-05T23:59:59.999Z');
  });

  it('finds the day an instant falls on in the zone asked', () => {
    const late = '2026-11-26T22:30:00Z';
    expect(dayKey(late, 'Europe/Kyiv')).toBe('2026-11-27');
    expect(dayKey(late, 'UTC')).toBe('2026-11-26');
    expect(timeOf(late, 'Europe/Kyiv')).toBe('00:30');
  });

  it('adds the year to a short date that is not of the current year', () => {
    expect(shortDateTimeOf('2026-11-26T12:32:00Z', 'Europe/Kyiv', 2026)).toBe('26.11 14:32');
    expect(shortDateTimeOf('2025-11-26T07:10:00Z', 'Europe/Kyiv', 2026)).toBe('26.11.2025 09:10');
    expect(shortDateTimeOf('2020-01-02T10:00:00Z', 'UTC')).toBe('02.01.2020 10:00');
  });

  it('formats dates the way the glossary says', () => {
    expect(dateOf('2026-11-26T23:05:00Z', 'Europe/Kyiv')).toBe('27.11.2026');
    expect(dateTimeOf('2026-11-26T09:05:00Z', 'Europe/Kyiv')).toBe('26.11.2026, 11:05');
    expect(dayText('2026-11-26', 2026)).toBe('26 листопада');
    expect(dayText('2025-11-26', 2026)).toContain('2025');
    expect(dayBefore('2026-03-01')).toBe('2026-02-28');
  });
});
