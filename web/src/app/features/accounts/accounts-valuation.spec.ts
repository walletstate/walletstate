import { TestBed } from '@angular/core/testing';

import type { AssetId, Valuation } from '../../api/generated';
import { $, all, entry, ledger, must, text } from '../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import { EntriesStore } from '../../core/entries/entries-store';

function books() {
  const l = ledger((f) => [
    entry([
      [f.monoBlack, f.uah.id, '4189.26'],
      [f.salary, f.uah.id, '-4189.26'],
    ]),
    entry([
      [f.bankUsd, f.usd.id, '2000'],
      [f.salary, f.usd.id, '-2000'],
    ]),
  ]);
  l.state.displayAsset = l.uah.id;
  return l;
}

function valuation(
  asset: AssetId,
  total: string,
  accounts: Valuation['accounts'],
  unconverted: Valuation['unconverted'] = [],
): Valuation {
  return { asset, at: '2026-11-27T10:00:00Z', total, unconverted, ownPriced: [], accounts };
}

const row = (name: string) =>
  must(
    all('.scroll-area .tree-item').find(
      (r) => r.querySelector('.tree-label')?.textContent === name,
    ),
    name,
  );
const balance = (name: string) => text([row(name).querySelector<HTMLElement>('.tree-balance')!]);

describe('net worth on the accounts screen', () => {
  afterEach(cleanUp);

  it('shows the total, what a foreign balance is worth and the sum of a folder', async () => {
    const { state, uah, monoBlack, bankUsd } = books();
    state.valuation = valuation(uah.id, '87189.26', [
      { account: monoBlack.id, total: '4189.26', unconverted: [], ownPriced: [], assets: [] },
      { account: bankUsd.id, total: '83000', unconverted: [], ownPriced: [], assets: [] },
    ]);
    await startApp(state, '/accounts');
    expect(text([$('.balance-figure')])).toEqual(['87 189,26 ₴']);
    expect($('.stat-label').textContent).toBe('Чиста вартість');
    expect(balance('Bank USD')).toEqual(['2 000,00 $≈83 000,00 ₴']);
    expect(balance('Mono Black')).toEqual(['4 189,26 ₴']);
    expect(balance('Банки')).toEqual(['≈87 189,26 ₴']);
    expect(all('.pill-link')).toHaveLength(0);
  });

  it('keeps what has no price apart, linking to the asset to price', async () => {
    const { state, uah, usd, monoBlack, bankUsd } = books();
    state.valuation = valuation(
      uah.id,
      '4189.26',
      [
        { account: monoBlack.id, total: '4189.26', unconverted: [], ownPriced: [], assets: [] },
        {
          account: bankUsd.id,
          total: '0',
          unconverted: [{ asset: usd.id, amount: '2000' }],
          ownPriced: [],
          assets: [],
        },
      ],
      [{ asset: usd.id, amount: '2000' }],
    );
    await startApp(state, '/accounts');
    expect(text([$('.balance-figure')])).toEqual(['4 189,26 ₴']);
    const chip = $<HTMLAnchorElement>('.pill-link');
    expect(chip.getAttribute('href')).toBe(`/assets/${usd.id}`);
    expect(text([chip])).toEqual(['2 000,00 $ · додати ціну ›']);
    expect(balance('Bank USD')).toEqual(['2 000,00 $≈ немає ціни']);
    expect(balance('Банки')).toEqual(['4 189,26 ₴· частково']);
  });

  it('says a folder is not counted when nothing in it has a price', async () => {
    const { state, uah, usd, monoBlack, bankUsd } = books();
    state.accounts = state.accounts.map((a) =>
      a.id === monoBlack.id ? { ...a, folder: null } : a,
    );
    state.valuation = valuation(
      uah.id,
      '4189.26',
      [
        { account: monoBlack.id, total: '4189.26', unconverted: [], ownPriced: [], assets: [] },
        {
          account: bankUsd.id,
          total: '0',
          unconverted: [{ asset: usd.id, amount: '2000' }],
          ownPriced: [],
          assets: [],
        },
      ],
      [{ asset: usd.id, amount: '2000' }],
    );
    await startApp(state, '/accounts');
    expect(balance('Банки')).toEqual(['не враховано']);
  });

  it('offers to choose a reporting currency instead when there is none', async () => {
    const { state } = books();
    state.displayAsset = null;
    await startApp(state, '/accounts');
    expect(all('.balance-figure')).toHaveLength(0);
    const link = $<HTMLAnchorElement>('.scroll-area a[href="/settings"]');
    expect(link.textContent?.trim()).toBe('Обрати на сторінці «Налаштування»');
    expect(text(all('.tree-balance'))).toEqual(['4 189,26 ₴', '2 000,00 $']);
  });

  it('refreshes after an entry changes', async () => {
    const { state, uah, monoBlack, bankUsd } = books();
    state.valuation = valuation(uah.id, '87189.26', [
      { account: monoBlack.id, total: '4189.26', unconverted: [], ownPriced: [], assets: [] },
      { account: bankUsd.id, total: '83000', unconverted: [], ownPriced: [], assets: [] },
    ]);
    await startApp(state, '/accounts');
    state.valuation = valuation(uah.id, '4189.26', [
      { account: monoBlack.id, total: '4189.26', unconverted: [], ownPriced: [], assets: [] },
    ]);
    const second = must(state.entries[1]);
    await TestBed.inject(EntriesStore).remove(second.id, second.version);
    await settle();
    expect(text([$('.balance-figure')])).toEqual(['4 189,26 ₴']);
  });

  it('leaves categories and the other trees without a net worth', async () => {
    const { state } = books();
    await startApp(state, '/categories/expenses');
    expect(all('.balance-figure')).toHaveLength(0);
    expect(state.calls).not.toContain('GET /api/valuation');
  });
});
