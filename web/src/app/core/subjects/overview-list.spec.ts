import { Injectable, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import type { ApiCall, SubjectView, WalletId } from '../../api/generated';
import { EntriesStore } from '../entries/entries-store';
import { request } from '../http/api-result';
import { OverviewList } from './overview-list';

interface Overview {
  readonly subject: SubjectView;
}

const wallet = '1' as WalletId;
const failure = { kind: 'unknown', status: 500, requestId: null };
const overview = (id: string) => ({ subject: { id, isActive: true } }) as unknown as Overview;
const tick = () => new Promise((resolve) => setTimeout(resolve));

@Injectable()
class Overviews extends OverviewList<Overview> {
  readonly answers: Subject<readonly Overview[]>[] = [];

  protected fetch() {
    const answer = new Subject<readonly Overview[]>();
    this.answers.push(answer);
    return request(answer as ApiCall<readonly Overview[]>);
  }

  async answer(n: number, ...ids: string[]): Promise<void> {
    this.answers[n]?.next(ids.map(overview));
    this.answers[n]?.complete();
    await tick();
  }
}

describe('OverviewList', () => {
  const setUp = () => {
    const written = signal(0);
    TestBed.configureTestingModule({
      providers: [Overviews, { provide: EntriesStore, useValue: { written } }],
    });
    return { store: TestBed.inject(Overviews), written };
  };
  const ids = (store: Overviews) => store.list().map((o) => o.subject.id);

  it('loads again after an entry was written, once a page entered', async () => {
    const { store, written } = setUp();
    written.set(1);
    TestBed.tick();
    expect(store.answers.length).toBe(0);

    store.enter(wallet);
    await store.answer(0, 'a');
    written.set(2);
    TestBed.tick();
    await store.answer(1, 'a', 'b');
    expect(ids(store)).toEqual(['a', 'b']);
  });

  it('says why a refresh failed and keeps the list, until one succeeds', async () => {
    const { store } = setUp();
    store.enter(wallet);
    await store.answer(0, 'a');
    store.enter(wallet);
    store.answers[1]?.error(failure);
    await tick();
    expect(ids(store)).toEqual(['a']);
    expect(store.status()).toBe('ready');
    expect(store.failure()).toEqual(failure);

    store.enter(wallet);
    await store.answer(2, 'b');
    expect(store.failure()).toBeNull();
  });

  it('never lets an older answer replace a newer one', async () => {
    const { store } = setUp();
    store.enter(wallet);
    store.enter(wallet);
    await store.answer(1, 'new');
    await store.answer(0, 'old');
    expect(ids(store)).toEqual(['new']);
  });
});
