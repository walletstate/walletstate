import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import {
  type AccountTotals,
  AnalyticsApi,
  type SubjectTotals,
  type WalletId,
} from '../../api/generated';
import { GroupedStore } from './grouped-store';

const wallet = '10' as WalletId;
const accounts = (from: string): AccountTotals => ({ period: { from, to: from }, rows: [] });
const subjects = (from: string): SubjectTotals => ({ period: { from, to: from }, rows: [] });

describe('GroupedStore', () => {
  const setUp = () => {
    const calls: { kind: string; answer: Subject<never> }[] = [];
    const ask = (kind: string) => () => {
      const answer = new Subject<never>();
      calls.push({ kind, answer });
      return answer;
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AnalyticsApi,
          useValue: { getAccountTotals: ask('accounts'), getSubjectTotals: ask('subjects') },
        },
      ],
    });
    return { store: TestBed.inject(GroupedStore), calls };
  };
  const answer = async (call: { answer: Subject<never> } | undefined, value: unknown) => {
    call?.answer.next(value as never);
    call?.answer.complete();
    await new Promise((resolve) => setTimeout(resolve));
  };

  it('asks nothing for the categories and drops the answer of a grouping that was left', async () => {
    const { store, calls } = setUp();
    store.enter(wallet, 'accounts', { period: 'this-month' });
    store.enter(wallet, null, { period: 'this-month' });
    await answer(calls[0], accounts('2026-12-01'));
    expect(store.totals()).toBeNull();
    expect(calls.length).toBe(1);
  });

  it('never shows the figures of one grouping under another', async () => {
    const { store, calls } = setUp();
    store.enter(wallet, 'accounts', { period: 'this-month' });
    store.enter(wallet, 'subjects', { period: 'this-month' });
    expect(store.totals()).toBeNull();
    await answer(calls[0], accounts('2026-12-01'));
    expect(store.totals()).toBeNull();
    await answer(calls[1], subjects('2026-12-02'));
    expect(store.totals()?.grouping).toBe('subjects');
    expect(store.status()).toBe('ready');
  });

  it('never lets an older answer replace a newer one, and refreshes quietly for the same query', async () => {
    const { store, calls } = setUp();
    store.enter(wallet, 'accounts', { period: 'this-month' });
    store.enter(wallet, 'accounts', { period: 'last-month' });
    await answer(calls[1], accounts('2026-11-01'));
    await answer(calls[0], accounts('2026-12-01'));
    expect(store.totals()?.value.period.from).toBe('2026-11-01');
    store.enter(wallet, 'accounts', { period: 'last-month' });
    expect(store.status()).toBe('ready');
    expect(store.totals()).not.toBeNull();
  });

  it('keeps a failure for its own grouping and loads again on retry', async () => {
    const { store, calls } = setUp();
    store.enter(wallet, 'accounts', { period: 'this-month' });
    calls[0]?.answer.error({ kind: 'unknown', status: 500, requestId: null });
    await new Promise((resolve) => setTimeout(resolve));
    expect(store.status()).toBe('failed');
    expect(store.asked()).toBe('accounts');
    expect(store.totals()).toBeNull();

    const retried = store.retry();
    expect(store.status()).toBe('loading');
    await answer(calls[1], accounts('2026-12-01'));
    await retried;
    expect(store.status()).toBe('ready');
    expect(store.totals()?.grouping).toBe('accounts');
  });
});
