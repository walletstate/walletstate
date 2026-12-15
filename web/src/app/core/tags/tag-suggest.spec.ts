import type { TagSummary } from '../../api/generated';
import { matchingKeys, mergeTags, suggest } from './tag-suggest';

const tags: TagSummary[] = [
  {
    key: 'bank',
    values: [
      { value: 'mono', count: 3 },
      { value: 'privat', count: 1 },
    ],
  },
  { key: 'type', values: [{ value: 'card', count: 4 }] },
  { key: 'trip', values: [] },
];

describe('tag suggestions', () => {
  it('suggests the keys that contain the text, the ones not yet on the entity first', () => {
    const r = suggest(tags, 't', ['trip']);
    expect(r.mode).toBe('key');
    expect(r.items.map((i) => (i.kind === 'key' ? [i.key, i.present] : null))).toEqual([
      ['type', false],
      ['trip', true],
    ]);
  });

  it('hints a few values of each key', () => {
    const [first] = suggest(tags, 'ban', []).items;
    expect(first).toMatchObject({ kind: 'key', key: 'bank', hint: 'mono, privat' });
  });

  it('suggests the values of the key after =, with their counts', () => {
    const r = suggest(tags, 'bank=p', []);
    expect(r).toMatchObject({ mode: 'value', key: 'bank' });
    expect(r.items).toEqual([{ kind: 'value', key: 'bank', value: 'privat', count: 1 }]);
  });

  it('suggests nothing for a key the wallet does not use', () => {
    expect(suggest(tags, 'nothing=x', []).items).toEqual([]);
  });

  it('finds keys by their content for the filter', () => {
    expect(matchingKeys(tags, 'TR').map((s) => s.key)).toEqual(['trip']);
  });

  it('merges lists of several kinds, adding the counts', () => {
    const merged = mergeTags([
      [{ key: 'trip', values: [{ value: 'lviv', count: 2 }] }],
      [
        {
          key: 'trip',
          values: [
            { value: 'lviv', count: 1 },
            { value: 'kyiv', count: 1 },
          ],
        },
        { key: 'a', values: [] },
      ],
    ]);
    expect(merged).toEqual([
      { key: 'a', values: [] },
      {
        key: 'trip',
        values: [
          { value: 'kyiv', count: 1 },
          { value: 'lviv', count: 3 },
        ],
      },
    ]);
  });
});
