import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { AnalyticsApi, type CategoryTotals, type WalletId } from '../../api/generated';
import { AnalyticsStore } from './analytics-store';

const wallet = '10' as WalletId;
const totals = (from: string): CategoryTotals => ({ period: { from, to: from }, rows: [] });

describe('AnalyticsStore', () => {
  const setUp = () => {
    const calls: { query: object; answer: Subject<CategoryTotals> }[] = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AnalyticsApi,
          useValue: {
            getCategoryTotals: (query: object) => {
              const answer = new Subject<CategoryTotals>();
              calls.push({ query, answer });
              return answer;
            },
          },
        },
      ],
    });
    return { store: TestBed.inject(AnalyticsStore), calls };
  };
  const answer = async (
    call: { answer: Subject<CategoryTotals> } | undefined,
    value: CategoryTotals,
  ) => {
    call?.answer.next(value);
    call?.answer.complete();
    await new Promise((resolve) => setTimeout(resolve));
  };

  it('never lets an older answer replace a newer one', async () => {
    const { store, calls } = setUp();
    store.enter(wallet, { period: 'this-month' });
    store.enter(wallet, { period: 'last-month' });
    await answer(calls[1], totals('2026-11-01'));
    await answer(calls[0], totals('2026-12-01'));
    expect(store.totals()?.period.from).toBe('2026-11-01');
    expect(store.status()).toBe('ready');
  });

  it('shows loading for another query or wallet, and refreshes quietly for the same one', async () => {
    const { store, calls } = setUp();
    store.enter(wallet, { period: 'this-month' });
    await answer(calls[0], totals('2026-12-01'));
    expect(store.status()).toBe('ready');

    store.enter(wallet, { period: 'this-month' });
    expect(store.status()).toBe('ready');
    expect(store.totals()).not.toBeNull();
    await answer(calls[1], totals('2026-12-02'));
    expect(store.totals()?.period.from).toBe('2026-12-02');

    store.enter(wallet, { period: 'last-month' });
    expect(store.status()).toBe('loading');
    expect(store.totals()).toBeNull();
    await answer(calls[2], totals('2026-11-01'));

    store.enter('11' as WalletId, { period: 'last-month' });
    expect(store.status()).toBe('loading');
  });

  it('drops the answer of a wallet or query that was left', async () => {
    const { store, calls } = setUp();
    store.enter(wallet, { period: 'this-month' });
    store.enter('11' as WalletId, { period: 'this-month' });
    await answer(calls[0], totals('2026-12-01'));
    expect(store.totals()).toBeNull();
    expect(store.status()).toBe('loading');
  });
});
