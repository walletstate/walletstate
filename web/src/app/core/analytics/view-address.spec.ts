import { currencyOf, parseView, viewParams } from './view-address';

const params = (query: string) => {
  const search = new URLSearchParams(query);
  return { getAll: (name: string) => search.getAll(name) };
};

describe('currency and step in the address', () => {
  it('is the reporting currency and the step the server picks when the address says nothing', () => {
    expect(parseView(params('period=this-month'))).toEqual({
      currency: { kind: 'default' },
      step: null,
      invalid: false,
    });
  });

  it('reads `in=own`, an asset id and a step', () => {
    expect(parseView(params('in=own')).currency).toEqual({ kind: 'own' });
    expect(parseView(params('in=1004&step=month'))).toEqual({
      currency: { kind: 'asset', asset: '1004' },
      step: 'month',
      invalid: false,
    });
  });

  it.each([
    'in=usd',
    'in=1&in=2',
    'in=',
    'step=hour',
    'step=month&step=week',
    'in=99999999999999999999',
  ])('drops %s as invalid', (query) => {
    expect(parseView(params(query)).invalid).toBe(true);
  });

  it('writes nothing for the default and the picked step', () => {
    expect(viewParams({ kind: 'default' }, null)).toEqual({ in: null, step: null });
    expect(viewParams({ kind: 'own' }, 'week')).toEqual({ in: 'own', step: 'week' });
    expect(viewParams({ kind: 'asset', asset: '1004' as never }, null)).toEqual({
      in: '1004',
      step: null,
    });
  });

  it('converts into the chosen asset, else the reporting one, else nothing', () => {
    const uah = '1' as never;
    expect(currencyOf({ kind: 'default' }, uah)).toBe(uah);
    expect(currencyOf({ kind: 'default' }, null)).toBeNull();
    expect(currencyOf({ kind: 'own' }, uah)).toBeNull();
    expect(currencyOf({ kind: 'asset', asset: '2' as never }, uah)).toBe('2');
  });
});
