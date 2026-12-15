import { hasTag, parseTagFilter, tagFilterText, tagQuery } from './tag-filter';

describe('tag filter', () => {
  it('splits at the first =', () => {
    expect(parseTagFilter('trip')).toEqual({ key: 'trip', value: null });
    expect(parseTagFilter('trip=lviv')).toEqual({ key: 'trip', value: 'lviv' });
    expect(parseTagFilter(' a = b=c ')).toEqual({ key: 'a', value: 'b=c' });
  });

  it('is no filter for a blank or over-long key', () => {
    expect(parseTagFilter(undefined)).toBeNull();
    expect(parseTagFilter('')).toBeNull();
    expect(parseTagFilter('=lviv')).toBeNull();
    expect(parseTagFilter('k'.repeat(51))).toBeNull();
  });

  it('is no filter for an empty or over-long value either', () => {
    expect(parseTagFilter('trip=')).toBeNull();
    expect(parseTagFilter(`trip=${'v'.repeat(51)}`)).toBeNull();
  });

  it('is written back the way it was typed', () => {
    expect(tagFilterText({ key: 'trip', value: null })).toBe('trip');
    expect(tagFilterText({ key: 'trip', value: 'lviv' })).toBe('trip=lviv');
  });

  it('becomes the list parameters', () => {
    expect(tagQuery(null)).toEqual({});
    expect(tagQuery({ key: 'trip', value: null })).toEqual({ tagKey: 'trip' });
    expect(tagQuery({ key: 'trip', value: 'lviv' })).toEqual({ tagKey: 'trip', tagValue: 'lviv' });
  });

  it('matches tags exactly, a key alone with any value', () => {
    const tags = [{ key: 'trip', value: 'lviv' }];
    expect(hasTag(tags, { key: 'trip', value: null })).toBe(true);
    expect(hasTag(tags, { key: 'trip', value: 'lviv' })).toBe(true);
    expect(hasTag(tags, { key: 'trip', value: 'Lviv' })).toBe(false);
    expect(hasTag(tags, { key: 'bank', value: null })).toBe(false);
  });
});
