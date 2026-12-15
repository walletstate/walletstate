import type { Tag } from '../../api/generated';

/** The tag filter of a list: a key alone matches any value, with a value only that one. */
export interface TagFilterValue {
  readonly key: string;
  readonly value: string | null;
}

export const MaxTagText = 50;

/** The kinds of tagged things `GET /api/tags` can be limited to. */
export type TagKind = 'Account' | 'Subject' | 'Entry' | 'Posting';

/**
 * `?tag=` as a filter: `key` or `key=value`, the first `=` splits. A blank key, or a key or value that is blank or
 * over 50 characters, is no filter at all (not a wider one).
 */
export function parseTagFilter(text: string | null | undefined): TagFilterValue | null {
  if (!text) return null;
  const at = text.indexOf('=');
  const key = (at < 0 ? text : text.slice(0, at)).trim();
  const value = at < 0 ? null : text.slice(at + 1).trim();
  if (key === '' || key.length > MaxTagText) return null;
  if (value !== null && (value === '' || value.length > MaxTagText)) return null;
  return { key, value };
}

/** The filter as `?tag=` writes it, and as the chip shows it. */
export function tagFilterText(filter: TagFilterValue): string {
  return filter.value === null ? filter.key : `${filter.key}=${filter.value}`;
}

/** The query parameters of the list endpoints for a filter. */
export function tagQuery(filter: TagFilterValue | null): { tagKey?: string; tagValue?: string } {
  if (!filter) return {};
  return filter.value === null
    ? { tagKey: filter.key }
    : { tagKey: filter.key, tagValue: filter.value };
}

export function hasTag(tags: readonly Tag[], filter: TagFilterValue): boolean {
  return tags.some(
    (t) => t.key === filter.key && (filter.value === null || t.value === filter.value),
  );
}

export function sameFilter(a: TagFilterValue | null, b: TagFilterValue | null): boolean {
  return a === b || (!!a && !!b && a.key === b.key && a.value === b.value);
}
