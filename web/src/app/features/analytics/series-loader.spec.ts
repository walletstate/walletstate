import { Subject } from 'rxjs';

import type { ApiCall, ApiError, WalletId } from '../../api/generated';
import { SeriesLoader } from './series-loader';

const wallet = '1' as WalletId;

function loader() {
  const asked = new Map<string, Subject<string>>();
  const fetch = (query: string) => {
    const answer = new Subject<string>();
    asked.set(`${query}#${asked.size}`, answer);
    return answer as unknown as ApiCall<string, ApiError>;
  };
  const nth = (n: number) => [...asked.values()][n] as Subject<string>;
  return { series: new SeriesLoader<string, string>(fetch), nth };
}

const tick = () => new Promise((resolve) => setTimeout(resolve));

describe('SeriesLoader', () => {
  it('ignores a late answer to an earlier query', async () => {
    const { series, nth } = loader();
    series.enter(wallet, 'month');
    series.enter(wallet, 'week');
    nth(1).next('week figures');
    nth(1).complete();
    await tick();
    expect(series.data()).toBe('week figures');
    nth(0).next('month figures');
    nth(0).complete();
    await tick();
    expect(series.data()).toBe('week figures');
    expect(series.status()).toBe('ready');
  });

  it('shows nothing as loading while the same question is refreshed, and keeps the data until the answer', async () => {
    const { series, nth } = loader();
    series.enter(wallet, 'month');
    nth(0).next('first');
    nth(0).complete();
    await tick();
    series.enter(wallet, 'month');
    expect(series.status()).toBe('ready');
    expect(series.data()).toBe('first');
    nth(1).next('second');
    nth(1).complete();
    await tick();
    expect(series.data()).toBe('second');
  });

  it('asks nothing for no query and clears what was loaded for another one', async () => {
    const { series, nth } = loader();
    series.enter(wallet, 'month');
    nth(0).next('first');
    nth(0).complete();
    await tick();
    series.enter(wallet, null);
    expect(series.status()).toBe('idle');
    expect(series.data()).toBeNull();
  });
});
