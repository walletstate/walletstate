import { convertToParamMap } from '@angular/router';

import {
  emptyPriceFilter,
  parsePriceFilter,
  priceActiveFilters,
  priceFilterCount,
  priceFilterParams,
  priceQuery,
  priceRange,
  withoutPriceValue,
} from './market-prices-filter';

const parse = (params: Record<string, string | string[]>) =>
  parsePriceFilter(convertToParamMap(params));

describe('the filter of the market prices page', () => {
  it('reads the sides and the dates from the address', () => {
    const { filter, invalid } = parse({
      base: ['101', '102'],
      quote: '103',
      from: '2026-12-01',
      to: '2026-12-07',
    });
    expect(filter).toEqual({
      bases: ['101', '102'],
      quotes: ['103'],
      from: '2026-12-01',
      to: '2026-12-07',
    });
    expect(invalid).toEqual([]);
  });

  it('writes the same values back, and nothing for what is not set', () => {
    const { filter } = parse({ base: ['101', '102'], from: '2026-12-01' });
    expect(priceFilterParams(filter)).toEqual({
      base: ['101', '102'],
      quote: null,
      from: '2026-12-01',
      to: null,
    });
    expect(priceFilterParams(emptyPriceFilter)).toEqual({
      base: null,
      quote: null,
      from: null,
      to: null,
    });
  });

  it('drops what is no valid value and names it', () => {
    const { filter, invalid } = parse({ base: ['101', 'abc'], from: '2026-13-40', quote: '5' });
    expect(filter).toEqual({ bases: [], quotes: ['5'], from: null, to: null });
    expect(invalid).toEqual(['base', 'from']);
  });

  it('drops a range that ends before it starts', () => {
    const { filter, invalid } = parse({ from: '2026-12-07', to: '2026-12-01' });
    expect(filter.from).toBeNull();
    expect(filter.to).toBeNull();
    expect(invalid).toEqual(['from', 'to']);
  });

  it('counts the dates as one value', () => {
    expect(
      priceFilterCount(
        parse({ base: '1', quote: ['2', '3'], from: '2026-12-01', to: '2026-12-02' }).filter,
      ),
    ).toBe(4);
    expect(priceFilterCount(emptyPriceFilter)).toBe(0);
  });

  it('turns the dates into the instants [start of «Дата з», start of the day after «Дата по») in the zone', () => {
    const filter = { ...emptyPriceFilter, from: '2026-12-01', to: '2026-12-07' };
    expect(priceRange(filter, 'Europe/Kyiv')).toEqual({
      from: '2026-11-30T22:00:00.000Z',
      to: '2026-12-07T22:00:00.000Z',
    });
    expect(priceRange(filter, 'Etc/UTC')).toEqual({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-08T00:00:00.000Z',
    });
  });

  it('leaves out the side of the range that is empty, and the sides that are not picked', () => {
    expect(priceQuery({ ...emptyPriceFilter, to: '2026-12-31' }, 'Etc/UTC')).toEqual({
      to: '2027-01-01T00:00:00.000Z',
    });
    expect(priceQuery({ ...emptyPriceFilter, bases: ['1'], quotes: ['2'] }, 'Etc/UTC')).toEqual({
      base: ['1'],
      quote: ['2'],
    });
  });

  it('has a chip for the dates and one per picked asset, each removable', () => {
    const filter = parse({
      base: ['1', '2'],
      quote: '3',
      from: '2026-12-01',
      to: '2026-12-07',
    }).filter;
    const tickers: Record<string, string> = { '1': 'USD', '2': 'EUR', '3': 'UAH' };
    const chips = priceActiveFilters(filter, (id) => tickers[id]);
    expect(chips.map((c) => `${c.name}: ${c.text}`)).toEqual([
      'Дата: 01.12.2026 – 07.12.2026',
      'З активів: USD',
      'З активів: EUR',
      'В активи: UAH',
    ]);
    expect(withoutPriceValue(filter, 'base:1').bases).toEqual(['2']);
    expect(withoutPriceValue(filter, 'quote:3').quotes).toEqual([]);
    expect(withoutPriceValue(filter, 'date')).toMatchObject({ from: null, to: null });
  });

  it('writes one date as «з …» or «по …»', () => {
    const only = (f: object) =>
      priceActiveFilters({ ...emptyPriceFilter, ...f }, () => undefined)[0]?.text;
    expect(only({ from: '2026-12-01' })).toBe('з 01.12.2026');
    expect(only({ to: '2026-12-07' })).toBe('до 07.12.2026');
  });
});
