import type { AssetId } from '../../api/generated';
import { account } from '../../../testing/fake-api';
import { entry } from '../../../testing/fake-entries';
import { blankModel, headerOf, modelOf } from './entry-form';

const uah = '1' as AssetId;

describe('entry form', () => {
  it('keeps the instant, seconds included, while the date and time are not changed', () => {
    const e = entry([], { datetime: '2026-11-26T10:00:37.250Z' });
    const m = modelOf(e, null, '2026-11-26T12:00:00Z', 'UTC');
    expect(m.datetime).toBe('2026-11-26T10:00');
    expect(headerOf(m, 'UTC', { instant: e.datetime }).datetime).toBe('2026-11-26T10:00:37.250Z');
    expect(
      headerOf({ ...m, datetime: '2026-11-26T10:05' }, 'UTC', { instant: e.datetime }).datetime,
    ).toBe('2026-11-26T10:05:00.000Z');
    expect(headerOf(m, 'UTC').datetime).toBe('2026-11-26T10:00:00.000Z');
  });

  it('keeps the tags of postings on the advanced lines', () => {
    const a = account('A');
    const b = account('B');
    const e = entry(
      [
        [a, uah, '-5'],
        [b, uah, '5'],
      ],
      {},
    );
    const tagged = {
      ...e,
      postings: e.postings.map((p, i) =>
        i === 0 ? { ...p, tags: [{ key: 'trip', value: 'oslo' }] } : p,
      ),
    };
    const m = modelOf(tagged, null, '2026-11-26T12:00:00Z', 'UTC');
    expect(m.lines.map((l) => l.tags)).toEqual([[{ name: 'trip', value: 'oslo' }], []]);
    expect(blankModel('UTC', '2026-11-26T12:00:00Z').lines.map((l) => l.tags)).toEqual([[], []]);
  });
});
