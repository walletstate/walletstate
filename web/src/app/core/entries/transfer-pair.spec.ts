import type { EntryView } from '../../api/generated';
import { entry } from '../../../testing/fake-entries';
import { ledger, must } from '../../../testing/entries-fixture';
import { halfOf, pairOf } from './transfer-pair';

function setup() {
  const l = ledger();
  const unsorted = must(l.system.find((a) => a.role === 'Unsorted'));
  const index = new Map(l.state.accounts.map((a) => [a.id, a] as const));
  const half = (
    account: typeof l.monoBlack,
    amount: string,
    asset = l.uah.id,
    more: Partial<EntryView> = {},
  ) =>
    entry(
      [
        [account, asset, amount],
        [unsorted, asset, amount.startsWith('-') ? amount.slice(1) : `-${amount}`],
      ],
      more,
    );
  return { l, unsorted, index, half };
}

describe('halves and pairs', () => {
  it('takes two halves that cancel on different accounts as a pair, the outgoing one first', () => {
    const { l, index, half } = setup();
    const out = half(l.monoBlack, '-500');
    const into = half(l.bankUah, '500');
    for (const [a, b] of [
      [out, into],
      [into, out],
    ] as const) {
      const v = pairOf(a, b, index);
      expect(v.pair && v.outgoing.entry.id).toBe(out.id);
      expect(v.pair && v.incoming.entry.id).toBe(into.id);
    }
  });

  it('does not mind how far apart the entries are in time', () => {
    const { l, index, half } = setup();
    const v = pairOf(
      half(l.monoBlack, '-500', l.uah.id, { datetime: '2026-12-01T10:00:00Z' }),
      half(l.bankUah, '500', l.uah.id, { datetime: '2026-12-09T10:00:00Z' }),
      index,
    );
    expect(v.pair).toBe(true);
  });

  it('says why two entries are not a pair', () => {
    const { l, unsorted, index, half } = setup();
    const out = half(l.monoBlack, '-500');
    expect(pairOf(out, half(l.monoBlack, '500'), index)).toMatchObject({
      pair: false,
      reason: 'account',
    });
    expect(pairOf(out, half(l.bankUah, '-500'), index)).toMatchObject({
      pair: false,
      reason: 'direction',
    });
    expect(pairOf(out, half(l.bankUah, '600'), index)).toMatchObject({
      pair: false,
      reason: 'amounts',
      asset: l.uah.id,
      first: '-500',
      second: '600',
    });
    expect(pairOf(out, half(l.bankUsd, '500', l.usd.id), index)).toMatchObject({
      pair: false,
      reason: 'assets',
    });
    const spending = entry([
      [l.bankUah, l.uah.id, '500'],
      [l.groceries, l.uah.id, '-500'],
    ]);
    expect(pairOf(out, spending, index)).toMatchObject({ pair: false, reason: 'half' });
    const twoOnUnsorted = entry([
      [l.bankUah, l.uah.id, '1000'],
      [unsorted, l.uah.id, '-500'],
      [unsorted, l.uah.id, '-500'],
    ]);
    expect(halfOf(twoOnUnsorted, index)).toBeNull();
    expect(pairOf(out, twoOnUnsorted, index)).toMatchObject({ pair: false, reason: 'half' });
  });

  it('does not pair entries that together have more than 102 postings', () => {
    const { l, unsorted, index, half } = setup();
    const many = (n: number) =>
      entry([
        [l.bankUah, l.uah.id, '500'],
        [unsorted, l.uah.id, '-500'],
        ...Array.from({ length: n }, () => [l.commission, l.uah.id, '0'] as const),
      ]);
    expect(pairOf(half(l.monoBlack, '-500'), many(98), index).pair).toBe(true);
    expect(pairOf(half(l.monoBlack, '-500'), many(99), index)).toMatchObject({
      pair: false,
      reason: 'size',
    });
  });
});
