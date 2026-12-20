import { convertToParamMap } from '@angular/router';

import type { EntriesApi } from '../../api/generated';

import {
  type LedgerFilter,
  emptyLedgerFilter,
  isLedgerFilterEmpty,
  ledgerFilterCount,
  ledgerFilterParams,
  ledgerFilterQuery,
  mergeScoped,
  parseLedgerFilter,
  readAmountBound,
  sameLedgerFilter,
  scopedFilter,
  withTag,
} from './ledger-filter';

const parse = (query: Record<string, string | string[]>) =>
  parseLedgerFilter(convertToParamMap(query));

const full: LedgerFilter = {
  q: 'кава',
  period: null,
  from: '2026-11-01',
  to: '2026-11-30',
  kinds: ['Spending', 'Transfer'],
  accounts: ['11', '12'],
  categories: ['21'],
  assets: ['31'],
  subjects: ['41'],
  folders: ['51', '52'],
  tags: [
    { key: 'trip', value: 'lviv' },
    { key: 'owner', value: null },
  ],
  amountMin: '1000',
  amountMax: '5000.50',
};

describe('ledger filter in the address', () => {
  it('is empty without parameters', () => {
    expect(parse({})).toEqual({ filter: emptyLedgerFilter, invalid: [] });
  });

  it('round-trips through the address, every value of a repeated key', () => {
    const address = ledgerFilterParams(full);
    expect(address['account']).toEqual(['11', '12']);
    expect(address['tag']).toEqual(['trip=lviv', 'owner']);
    const back = parseLedgerFilter(
      convertToParamMap(
        Object.fromEntries(
          Object.entries(address)
            .filter(([, v]) => v !== null)
            .map(([k, v]) => [k, v as string | string[]]),
        ),
      ),
    );
    expect(back.invalid).toEqual([]);
    expect(back.filter).toEqual(full);
  });

  it('writes null for what is not set, so a merge removes it', () => {
    const address = ledgerFilterParams({ ...emptyLedgerFilter, period: 'this-month' });
    expect(address.period).toBe('this-month');
    expect(address.q).toBeNull();
    expect(address.kind).toBeNull();
    expect(address.tag).toBeNull();
  });

  it('reads a period', () => {
    expect(parse({ period: 'last-30-days' }).filter.period).toBe('last-30-days');
    expect(parse({ period: 'last-12-months' }).filter.period).toBe('last-12-months');
  });

  it('drops an unknown period and keeps the rest', () => {
    const parsed = parse({ period: 'next-decade', kind: 'Spending' });
    expect(parsed.invalid).toEqual(['period']);
    expect(parsed.filter).toEqual({ ...emptyLedgerFilter, kinds: ['Spending'] });
  });

  it('drops a whole parameter when one of its values is invalid', () => {
    const parsed = parse({ kind: ['Spending', 'Gift'], account: ['11', 'x'] });
    expect(parsed.invalid).toEqual(['kind', 'account']);
    expect(parsed.filter.kinds).toEqual([]);
    expect(parsed.filter.accounts).toEqual([]);
  });

  it('drops dates that are not dates, and a range the wrong way round', () => {
    expect(parse({ from: '2026-02-30' }).invalid).toEqual(['from']);
    expect(parse({ to: '01.11.2026' }).invalid).toEqual(['to']);
    const reversed = parse({ from: '2026-12-01', to: '2026-11-01' });
    expect(reversed.invalid).toEqual(['from', 'to']);
    expect(reversed.filter.from).toBeNull();
  });

  it('keeps an open-ended range', () => {
    expect(parse({ from: '2026-01-01' }).filter).toEqual({
      ...emptyLedgerFilter,
      from: '2026-01-01',
    });
  });

  it('lets a period win over a range next to it', () => {
    const parsed = parse({ period: 'this-month', from: '2026-11-01' });
    expect(parsed.invalid).toEqual(['from']);
    expect(parsed.filter.period).toBe('this-month');
    expect(parsed.filter.from).toBeNull();
  });

  it('drops a search that is blank or too long', () => {
    expect(parse({ q: '   ' }).invalid).toEqual(['q']);
    expect(parse({ q: 'x'.repeat(101) }).invalid).toEqual(['q']);
    expect(parse({ q: ' кава ' }).filter.q).toBe('кава');
  });

  it('drops too many values and invalid tags', () => {
    const ids = Array.from({ length: 51 }, (_, i) => String(i + 1));
    expect(parse({ account: ids }).invalid).toEqual(['account']);
    expect(parse({ tag: '=mono' }).invalid).toEqual(['tag']);
    const tags = Array.from({ length: 21 }, (_, i) => `k${i}`);
    expect(parse({ tag: tags }).invalid).toEqual(['tag']);
  });

  it('drops an id above the largest 64-bit one and keeps that one', () => {
    expect(parse({ account: '9223372036854775808' }).invalid).toEqual(['account']);
    expect(parse({ account: '9999999999999999999' }).invalid).toEqual(['account']);
    expect(parse({ account: '9223372036854775807' }).filter.accounts).toEqual([
      '9223372036854775807',
    ]);
  });

  it('adds no tag beyond the limit', () => {
    const tags = Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, value: 'v' }));
    const full = { ...emptyLedgerFilter, tags };
    expect(withTag(full, { key: 'extra', value: 'v' })).toBe(full);
  });

  it('drops amounts that are negative, not decimals, or the wrong way round', () => {
    expect(parse({ amountMin: '-5' }).invalid).toEqual(['amountMin']);
    expect(parse({ amountMax: 'много' }).invalid).toEqual(['amountMax']);
    const reversed = parse({ amountMin: '5000', amountMax: '1000' });
    expect(reversed.invalid).toEqual(['amountMin', 'amountMax']);
    expect(parse({ amountMin: '10.5', amountMax: '10.50' }).invalid).toEqual([]);
  });

  it('reads the typed bound of an amount', () => {
    expect(readAmountBound('1 000,5')).toBe('1000.5');
    expect(readAmountBound('007')).toBe('7');
    expect(readAmountBound('0')).toBe('0');
    expect(readAmountBound('')).toBeNull();
    expect(readAmountBound('-1')).toBeNull();
    expect(readAmountBound('1.1234567890123456789')).toBeNull();
  });
});

describe('ledger filter for the API', () => {
  it('is what the generated client takes', () => {
    const entries: Parameters<EntriesApi['listEntries']>[0] = ledgerFilterQuery(full);
    const register: Parameters<EntriesApi['listAccountPostings']>[1] = ledgerFilterQuery(full);
    expect([entries, register]).toEqual([ledgerFilterQuery(full), ledgerFilterQuery(full)]);
  });

  it('has the names of wallets-ledger-filter and no zone', () => {
    expect(ledgerFilterQuery(full)).toEqual({
      q: 'кава',
      from: '2026-11-01',
      to: '2026-11-30',
      kind: ['Spending', 'Transfer'],
      account: ['11', '12'],
      category: ['21'],
      asset: ['31'],
      subject: ['41'],
      folder: ['51', '52'],
      tag: ['trip=lviv', 'owner'],
      amountMin: '1000',
      amountMax: '5000.50',
    });
  });

  it('is empty for an empty filter', () => {
    expect(ledgerFilterQuery(emptyLedgerFilter)).toEqual({});
  });
});

describe('ledger filter values', () => {
  it('counts a period and an amount range as one value each', () => {
    expect(ledgerFilterCount(emptyLedgerFilter)).toBe(0);
    expect(isLedgerFilterEmpty(emptyLedgerFilter)).toBe(true);
    // q, range, 2 kinds, 2 + 1 + 1 + 1 ids, 2 folders, 2 tags, amount
    expect(ledgerFilterCount(full)).toBe(1 + 1 + 2 + 5 + 2 + 2 + 1);
  });

  it('compares filters regardless of the order of values', () => {
    expect(sameLedgerFilter(full, { ...full, accounts: ['12', '11'] })).toBe(true);
    expect(sameLedgerFilter(full, { ...full, accounts: ['11'] })).toBe(false);
  });

  it('adds a tag once', () => {
    const tag = { key: 'trip', value: 'lviv' };
    const once = withTag(emptyLedgerFilter, tag);
    expect(once.tags).toEqual([tag]);
    expect(withTag(once, tag)).toBe(once);
  });
});

describe('a filter scoped to the sections a screen offers', () => {
  const kinds: Record<string, string> = { '11': 'Accounts', '12': 'Expense' };
  const kindOf = (id: string) => kinds[id];
  const scope = ['period', 'accounts'] as const;
  const wide: LedgerFilter = {
    ...emptyLedgerFilter,
    period: 'last-year',
    accounts: ['5'],
    categories: ['7'],
    folders: ['11', '12', '99'],
  };

  it('holds only the offered sections, and the folders of their kinds or of no known kind', () => {
    expect(scopedFilter(wide, scope, kindOf)).toEqual({
      ...emptyLedgerFilter,
      period: 'last-year',
      accounts: ['5'],
      folders: ['11', '99'],
    });
  });

  it('Filter kept between the tabs: a change keeps what the screen does not offer', () => {
    const changed = { ...emptyLedgerFilter, period: 'this-year' as const, folders: ['11'] };
    expect(mergeScoped(wide, changed, scope, kindOf)).toEqual({
      ...emptyLedgerFilter,
      period: 'this-year',
      accounts: [],
      categories: ['7'],
      folders: ['12', '11'],
    });
  });

  it('merges as the whole filter when every section is offered', () => {
    const all = [
      'search',
      'period',
      'kind',
      'accounts',
      'categories',
      'assets',
      'subjects',
      'tags',
      'amount',
    ] as const;
    const changed = { ...wide, categories: [], folders: ['12'] };
    expect(mergeScoped(wide, changed, all, kindOf)).toEqual(changed);
  });
});
