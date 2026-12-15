import { entry } from '../../../testing/fake-entries';
import { ledger, must } from '../../../testing/entries-fixture';
import { completionOf } from './entry-shape';

describe('completionOf', () => {
  const { state, monoBlack, uah, commission, groceries, system, flat } = ledger();
  const unsorted = must(system.find((a) => a.role === 'Unsorted'));
  const index = new Map(state.accounts.map((a) => [a.id, a] as const));

  it('reads money out as a spending and money in as an income', () => {
    expect(
      completionOf(
        entry([
          [monoBlack, uah.id, '-500'],
          [unsorted, uah.id, '500'],
        ]),
        index,
      ),
    ).toEqual({
      direction: 'out',
      account: monoBlack.id,
      asset: uah.id,
      amount: '500',
      subject: null,
    });
    expect(
      completionOf(
        entry([
          [monoBlack, uah.id, '120.5'],
          [unsorted, uah.id, '-120.5'],
        ]),
        index,
      ),
    ).toMatchObject({ direction: 'in', amount: '120.5' });
  });

  it('keeps the subject of the entry', () => {
    const e = entry([
      [monoBlack, uah.id, '-5', flat],
      [unsorted, uah.id, '5'],
    ]);
    expect(completionOf(e, index)?.subject).toBe(flat.id);
  });

  it('is nothing for an entry with a fee, a category or tags on a posting', () => {
    expect(
      completionOf(
        entry([
          [monoBlack, uah.id, '-505'],
          [unsorted, uah.id, '500'],
          [commission, uah.id, '5'],
        ]),
        index,
      ),
    ).toBeNull();
    expect(
      completionOf(
        entry([
          [monoBlack, uah.id, '-5'],
          [groceries, uah.id, '5'],
        ]),
        index,
      ),
    ).toBeNull();
    const tagged = entry([
      [monoBlack, uah.id, '-5'],
      [unsorted, uah.id, '5'],
    ]);
    expect(
      completionOf(
        {
          ...tagged,
          postings: tagged.postings.map((p) => ({ ...p, tags: [{ key: 'a', value: 'b' }] })),
        },
        index,
      ),
    ).toBeNull();
  });
});
