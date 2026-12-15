import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { type EntryId, type EntryPage, type EntryView, EntriesApi } from '../../api/generated';
import { emptyLedgerFilter } from '../ledger-filter/ledger-filter';
import { EntriesStore } from './entries-store';

const wallet = '10' as never;

const trip = { ...emptyLedgerFilter, tags: [{ key: 'trip', value: null }] };

const view = (id: string): EntryView => ({ id: id as EntryId }) as EntryView;
const page = (...ids: string[]): EntryPage => ({ items: ids.map(view), next: 'more', prev: null });

interface Call {
  readonly query: Record<string, string | undefined>;
  readonly answer: Subject<EntryPage>;
}

function setup() {
  const calls: Call[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      {
        provide: EntriesApi,
        useValue: {
          listEntries: (query: Record<string, string | undefined> = {}) => {
            const answer = new Subject<EntryPage>();
            calls.push({ query, answer });
            return answer;
          },
        },
      },
    ],
  });
  return { store: TestBed.inject(EntriesStore), calls };
}

const answer = async (call: Call | undefined, items: EntryPage) => {
  call?.answer.next(items);
  call?.answer.complete();
  await new Promise((r) => setTimeout(r));
};

describe('entries store filter', () => {
  it('asks for the next page with the same filter and the cursor', async () => {
    const { store, calls } = setup();
    store.enter(wallet, { ...trip, q: 'кава' });
    await answer(calls[0], page('1'));
    void store.more();
    expect(calls[1]?.query).toEqual({ cursor: 'more', q: 'кава', tag: ['trip'] });
  });

  it('only refreshes for the same filter in another order', async () => {
    const { store, calls } = setup();
    store.enter(wallet, { ...emptyLedgerFilter, accounts: ['1', '2'] });
    store.enter(wallet, { ...emptyLedgerFilter, accounts: ['2', '1'] });
    await answer(calls[0], page('1'));
    expect(store.list().map((e) => e.id)).toEqual(['1']);
    expect(calls).toHaveLength(2);
  });

  it('drops a late unfiltered answer after a filter was applied', async () => {
    const { store, calls } = setup();
    store.enter(wallet);
    store.enter(wallet, trip);
    expect(calls.map((c) => c.query)).toEqual([{}, { tag: ['trip'] }]);
    await answer(calls[1], page('1'));
    await answer(calls[0], page('1', '2', '3'));
    expect(store.list().map((e) => e.id)).toEqual(['1']);
  });

  it('drops a next page that was in flight when the filter changed', async () => {
    const { store, calls } = setup();
    store.enter(wallet);
    await answer(calls[0], page('1', '2'));
    const more = store.more();
    expect(store.loadingMore()).toBe(true);
    store.enter(wallet, trip);
    expect(store.loadingMore()).toBe(false);
    await answer(calls[2], page('9'));
    await answer(calls[1], page('3', '4'));
    await more;
    expect(store.list().map((e) => e.id)).toEqual(['9']);
    expect(store.loadingMore()).toBe(false);
  });
});
