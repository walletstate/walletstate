import { oneYear, spanText } from './span-text';

describe('span text', () => {
  it('reads a span of days as people write it', () => {
    expect(spanText({ from: '2026-12-01', to: '2026-12-13' })).toBe('1–13 грудня 2026');
    expect(spanText({ from: '2026-12-13', to: '2026-12-13' })).toBe('13 грудня 2026');
    expect(spanText({ from: '2026-11-10', to: '2026-12-13' })).toBe(
      '10 листопада – 13 грудня 2026',
    );
    expect(spanText({ from: '2025-12-01', to: '2026-01-13' })).toBe(
      '1 грудня 2025 – 13 січня 2026',
    );
  });

  it('leaves the year out for a heading', () => {
    expect(spanText({ from: '2026-12-01', to: '2026-12-13' }, false)).toBe('1–13 грудня');
    expect(spanText({ from: '2026-11-10', to: '2026-12-13' }, false)).toBe(
      '10 листопада – 13 грудня',
    );
  });

  it('names an open end', () => {
    expect(spanText({ from: '2026-01-01', to: null })).toBe('з 1 січня 2026');
    expect(spanText({ from: null, to: '2026-11-30' })).toBe('до 30 листопада 2026');
    expect(spanText({ from: null, to: null })).toBe('увесь час');
  });

  it('tells whether the spans are of one year', () => {
    expect(
      oneYear({ from: '2026-12-01', to: '2026-12-13' }, { from: '2026-11-01', to: '2026-11-13' }),
    ).toBe(true);
    expect(
      oneYear({ from: '2026-01-01', to: '2026-01-13' }, { from: '2025-12-01', to: '2025-12-13' }),
    ).toBe(false);
    expect(oneYear({ from: '2026-01-01', to: null }, null)).toBe(true);
  });
});
