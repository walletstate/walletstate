import { Subject } from 'rxjs';

import type { ApiCall, WalletId } from '../../api/generated';
import { request } from '../http/api-result';
import { WalletList } from './wallet-data';

const wallet = '1' as WalletId;
const failure = { kind: 'unknown', status: 500, requestId: null };
const tick = () => new Promise((resolve) => setTimeout(resolve));

class Names extends WalletList<string> {
  readonly answers: Subject<readonly string[]>[] = [];

  protected fetch() {
    const answer = new Subject<readonly string[]>();
    this.answers.push(answer);
    return request(answer as ApiCall<readonly string[]>);
  }

  show(next: readonly string[], write: Subject<string>) {
    return this.moved(next, () => request(write as ApiCall<string>));
  }

  async answer(n: number, value: readonly string[]): Promise<void> {
    this.answers[n]?.next(value);
    this.answers[n]?.complete();
    await tick();
  }

  async refuse(n: number): Promise<void> {
    this.answers[n]?.error(failure);
    await tick();
  }
}

describe('WalletData', () => {
  it('loads from scratch for another wallet and drops the answer of the one that was left', async () => {
    const names = new Names();
    names.enter(wallet);
    names.enter('2' as WalletId);
    await names.answer(0, ['first']);
    expect(names.list()).toEqual([]);
    expect(names.status()).toBe('loading');
    await names.answer(1, ['second']);
    expect(names.list()).toEqual(['second']);
    expect(names.status()).toBe('ready');
  });

  it('refreshes quietly for the same wallet and keeps the list when that fails', async () => {
    const names = new Names();
    names.enter(wallet);
    await names.answer(0, ['first']);
    names.enter(wallet);
    expect(names.status()).toBe('ready');
    await names.refuse(1);
    expect(names.list()).toEqual(['first']);
    expect(names.status()).toBe('ready');
    expect(names.failure()).toBeNull();
  });

  it('says why the first load failed, and loads again', async () => {
    const names = new Names();
    names.enter(wallet);
    await names.refuse(0);
    expect(names.status()).toBe('failed');
    expect(names.failure()).toEqual(failure);
    void names.load();
    expect(names.status()).toBe('loading');
    expect(names.failure()).toBeNull();
  });

  it('puts a refused move back, unless another one overlapped it', async () => {
    const names = new Names();
    names.enter(wallet);
    await names.answer(0, ['a', 'b']);

    const refused = new Subject<string>();
    void names.show(['b', 'a'], refused);
    expect(names.list()).toEqual(['b', 'a']);
    refused.error(failure);
    await tick();
    expect(names.list()).toEqual(['a', 'b']);

    const first = new Subject<string>();
    const second = new Subject<string>();
    void names.show(['b', 'a'], first);
    void names.show(['b', 'a', 'c'], second);
    first.error(failure);
    await tick();
    expect(names.list()).toEqual(['b', 'a', 'c']);
  });
});
