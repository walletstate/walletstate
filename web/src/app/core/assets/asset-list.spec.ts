import type { AssetPage, ListAssetsError } from '../../api/generated';
import type { ApiResult } from '../http/api-result';
import { AssetList, type AssetFilters, type AssetQuery } from './asset-list';

type Result = ApiResult<AssetPage, ListAssetsError>;
const page = (next: string | null, ...tickers: string[]): Result => ({
  ok: true,
  value: {
    next,
    items: tickers.map((t) => ({
      id: t as never,
      scope: 'Global',
      type: 'Fiat',
      ticker: t,
      name: t,
      identifiers: {},
      isActive: true,
    })),
  },
});

/** A loader whose answers the test gives, in the order of the requests. */
function controlled() {
  const pending: { query: AssetQuery; answer: (r: Result) => void }[] = [];
  const loader = (query: AssetQuery) =>
    new Promise<Result>((resolve) => pending.push({ query, answer: resolve }));
  return { loader, pending };
}

const base: AssetFilters = { q: '', types: [], scope: 'all', archived: false };

describe('AssetList', () => {
  it('can load more again after the filters changed while a page was loading', async () => {
    const { loader, pending } = controlled();
    const list = new AssetList(loader, base);
    const first = list.reload();
    pending[0]!.answer(page('1', 'A'));
    await first;

    const more = list.more();
    expect(list.loadingMore()).toBe(true);
    list.filter({ q: 'x' });
    expect(list.loadingMore()).toBe(false);
    pending[1]!.answer(page(null, 'stale'));
    await more;
    pending[2]!.answer(page('2', 'B'));
    await Promise.resolve();
    await Promise.resolve();

    const again = list.more();
    expect(pending[3]!.query.cursor).toBe('2');
    pending[3]!.answer(page(null, 'C'));
    await again;
    expect(list.items().map((a) => a.ticker)).toEqual(['B', 'C']);
  });

  it('counts archived changed from its default as a narrowing filter', () => {
    const { loader } = controlled();
    const admin = new AssetList(loader, { ...base, archived: true });
    expect(admin.narrowed()).toBe(false);
    admin.filters.update((f) => ({ ...f, archived: false }));
    expect(admin.narrowed()).toBe(true);

    const member = new AssetList(loader, base);
    expect(member.narrowed()).toBe(false);
    member.filters.update((f) => ({ ...f, archived: true }));
    expect(member.narrowed()).toBe(true);
  });
});
