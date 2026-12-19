import { emptyLedgerFilter } from '../../../core/ledger-filter/ledger-filter';
import { savedFilter as saved } from '../../../../testing/home-fixture';
import { newFilter, readFilter, savedFilter } from './filter';

describe('the saved filter of a card', () => {
  it('goes to the ledger filter and back, lists always sent', () => {
    const filter = {
      ...emptyLedgerFilter,
      period: 'last-month' as const,
      accounts: ['12'],
      folders: ['5'],
      tags: [{ key: 'trip', value: 'lviv' }],
      amountMin: '10',
    };
    const body = savedFilter(filter);
    expect(body).toEqual({
      period: 'last-month',
      kind: [],
      account: ['12'],
      category: [],
      asset: [],
      subject: [],
      folder: ['5'],
      tag: ['trip=lviv'],
      amountMin: '10',
    });
    expect(readFilter(body)).toEqual(filter);
  });

  it('starts as this month', () => {
    expect(savedFilter(newFilter)).toEqual(saved({}));
  });

  it('is nothing when it breaks a rule of the ledger filter', () => {
    expect(readFilter(saved({ from: '2026-11-01' }))).toBeNull();
    expect(readFilter(saved({ account: ['x'] }))).toBeNull();
  });
});
