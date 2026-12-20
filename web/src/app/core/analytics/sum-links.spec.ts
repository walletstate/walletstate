import type { AccountId, AssetId, FolderKind } from '../../api/generated';
import { type LedgerFilter, emptyLedgerFilter } from '../ledger-filter/ledger-filter';
import { groupSumQuery, sumQuery } from './sum-links';

const category = '31' as AccountId;
const uah = '41' as AssetId;
const kinds: Record<string, FolderKind> = {
  '11': 'Accounts',
  '12': 'Expense',
  '13': 'Income',
  '14': 'Assets',
  '15': 'Subjects',
};
const kindOf = (id: string) => kinds[id];
const filter = (more: Partial<LedgerFilter> = {}): LedgerFilter => ({
  ...emptyLedgerFilter,
  period: 'this-month',
  ...more,
});

describe('sum links', () => {
  it('puts the category and asset of the sum in place of the filter’s categories and assets', () => {
    expect(
      sumQuery(
        filter({ accounts: ['5'], categories: ['7', '8'], assets: ['9'] }),
        kindOf,
        category,
        uah,
      ),
    ).toEqual({ period: 'this-month', account: ['5'], category: ['31'], asset: ['41'] });
  });

  it('drops the folders of categories and assets and keeps those of accounts and subjects', () => {
    const query = sumQuery(
      filter({ folders: ['11', '12', '13', '14', '15', '99'] }),
      kindOf,
      category,
      uah,
    );
    expect(query.folder).toEqual(['11', '15', '99']);
  });

  it('keeps the rest of the filter and the screen’s own period explicit', () => {
    const query = sumQuery(
      filter({
        period: null,
        from: '2026-01-01',
        to: null,
        q: 'кава',
        tags: [{ key: 'trip', value: 'lviv' }],
        amountMin: '10',
      }),
      kindOf,
      category,
      uah,
    );
    expect(query).toEqual({
      from: '2026-01-01',
      q: 'кава',
      tag: ['trip=lviv'],
      amountMin: '10',
      category: ['31'],
      asset: ['41'],
    });
  });

  it('takes the dates of the compared period for a compared sum and carries no comparison', () => {
    const query = sumQuery(filter(), kindOf, category, uah, {
      from: '2026-11-01',
      to: '2026-11-13',
    });
    expect(query).toEqual({
      from: '2026-11-01',
      to: '2026-11-13',
      category: ['31'],
      asset: ['41'],
    });
    expect(Object.keys(query).some((k) => k.startsWith('compare'))).toBe(false);
  });

  it('Entries behind a converted sum: keeps the filter’s assets and their folders', () => {
    const query = sumQuery(
      filter({ assets: ['9'], folders: ['11', '12', '14'] }),
      kindOf,
      category,
      uah,
      null,
      true,
    );
    expect(query).toEqual({
      period: 'this-month',
      category: ['31'],
      asset: ['9'],
      folder: ['11', '14'],
    });
    expect(sumQuery(filter(), kindOf, category, uah, null, true).asset).toBeUndefined();
  });

  it('Entries of an account: the account replaces the filter’s accounts and their folders, the categories stay', () => {
    const query = groupSumQuery(
      filter({
        accounts: ['5'],
        categories: ['7'],
        subjects: ['6'],
        assets: ['9'],
        folders: ['11', '12', '14', '15'],
      }),
      kindOf,
      'accounts',
      '77',
      uah,
    );
    expect(query).toEqual({
      period: 'this-month',
      account: ['77'],
      category: ['7'],
      subject: ['6'],
      asset: ['41'],
      folder: ['12', '15'],
    });
  });

  it('puts a subject in place of the filter’s subjects and keeps accounts and their folders', () => {
    const query = groupSumQuery(
      filter({ accounts: ['5'], subjects: ['6'], folders: ['11', '15'] }),
      kindOf,
      'subjects',
      '78',
      uah,
      { from: '2026-11-01', to: '2026-11-30' } as never,
    );
    expect(query).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      account: ['5'],
      subject: ['78'],
      asset: ['41'],
      folder: ['11'],
    });
  });

  it('keeps the filter’s assets and their folders for a converted sum', () => {
    const query = groupSumQuery(
      filter({ assets: ['9'], folders: ['14'] }),
      kindOf,
      'accounts',
      '77',
      uah,
      null,
      true,
    );
    expect(query).toMatchObject({ account: ['77'], asset: ['9'], folder: ['14'] });
  });
});
