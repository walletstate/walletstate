import { compareParams, compareQuery, parseCompare } from './compare';

const params = (query: string) => {
  const search = new URLSearchParams(query);
  return { getAll: (name: string) => search.getAll(name) };
};

describe('comparison in the address', () => {
  it('is the previous period when the address says nothing', () => {
    expect(parseCompare(params(''))).toEqual({ compare: { kind: 'previous' }, invalid: false });
    expect(parseCompare(params('period=this-month'))).toEqual({
      compare: { kind: 'previous' },
      invalid: false,
    });
  });

  it('reads `compare=none` and a pair of dates', () => {
    expect(parseCompare(params('compare=none')).compare).toEqual({ kind: 'none' });
    expect(parseCompare(params('compareFrom=2026-11-01&compareTo=2026-11-13'))).toEqual({
      compare: { kind: 'dates', from: '2026-11-01', to: '2026-11-13' },
      invalid: false,
    });
    expect(parseCompare(params('compareFrom=2026-11-13&compareTo=2026-11-13')).invalid).toBe(false);
  });

  it.each([
    'compare=previous',
    'compare=yesterday',
    'compare=none&compare=none',
    'compare=none&compareFrom=2026-11-01&compareTo=2026-11-13',
    'compareFrom=2026-11-01',
    'compareTo=2026-11-13',
    'compareFrom=2026-11-14&compareTo=2026-11-13',
    'compareFrom=2026-02-30&compareTo=2026-03-01',
    'compareFrom=26-11-01&compareTo=2026-11-13',
    'compareFrom=2026-11-01&compareFrom=2026-11-02&compareTo=2026-11-13',
  ])('drops %s whole and falls back to the previous period', (query) => {
    expect(parseCompare(params(query))).toEqual({ compare: { kind: 'previous' }, invalid: true });
  });

  it('writes nothing for the previous period, `none`, or the dates', () => {
    expect(compareParams({ kind: 'previous' })).toEqual({
      compare: null,
      compareFrom: null,
      compareTo: null,
    });
    expect(compareParams({ kind: 'none' }).compare).toBe('none');
    expect(compareParams({ kind: 'dates', from: '2026-11-01', to: '2026-11-13' })).toEqual({
      compare: null,
      compareFrom: '2026-11-01',
      compareTo: '2026-11-13',
    });
  });

  it('never sends `none` to the server', () => {
    expect(compareQuery({ kind: 'previous' })).toEqual({ compare: 'previous' });
    expect(compareQuery({ kind: 'none' })).toEqual({});
    expect(compareQuery({ kind: 'dates', from: '2026-11-01', to: '2026-11-13' })).toEqual({
      compareFrom: '2026-11-01',
      compareTo: '2026-11-13',
    });
  });
});
