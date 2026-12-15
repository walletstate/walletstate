import type { TagSummary } from '../../api/generated';

const MaxSuggestions = 8;
const HintValues = 3;

export type Suggestion =
  | {
      readonly kind: 'key';
      readonly key: string;
      /** A few of the key's values. */
      readonly hint: string;
      /** The entity already has this key: shown greyed and last, and cannot be chosen. */
      readonly present: boolean;
    }
  | {
      readonly kind: 'value';
      readonly key: string;
      readonly value: string;
      readonly count: number;
    };

export interface Suggestions {
  readonly mode: 'key' | 'value';
  /** The key whose values are suggested (value mode). */
  readonly key: string;
  readonly items: readonly Suggestion[];
}

const lower = (text: string) => text.toLocaleLowerCase('uk-UA');

/**
 * What to suggest for a draft tag: before `=` the keys that contain the text (keys the entity does not have yet
 * first, each with a few values), after `=` the values of that key that contain the text after it.
 */
export function suggest(
  summaries: readonly TagSummary[],
  draft: string,
  present: readonly string[],
): Suggestions {
  const at = draft.indexOf('=');
  if (at >= 0) {
    const key = draft.slice(0, at).trim();
    const typed = lower(draft.slice(at + 1).trim());
    const values = summaries.find((s) => s.key === key)?.values ?? [];
    return {
      mode: 'value',
      key,
      items: values
        .filter((v) => lower(v.value).includes(typed))
        .slice(0, MaxSuggestions)
        .map((v) => ({ kind: 'value', key, value: v.value, count: v.count })),
    };
  }
  const typed = lower(draft.trim());
  const has = new Set(present);
  const keys = summaries
    .filter((s) => lower(s.key).includes(typed))
    .map((s) => ({
      kind: 'key' as const,
      key: s.key,
      hint: s.values
        .slice(0, HintValues)
        .map((v) => v.value)
        .join(', '),
      present: has.has(s.key),
    }));
  const items = [...keys.filter((k) => !k.present), ...keys.filter((k) => k.present)];
  return { mode: 'key', key: '', items: items.slice(0, MaxSuggestions) };
}

/** The tags whose key contains `typed`, for the filter's key field. */
export function matchingKeys(
  summaries: readonly TagSummary[],
  typed: string,
): readonly TagSummary[] {
  const text = lower(typed.trim());
  return summaries.filter((s) => lower(s.key).includes(text));
}

/** Tag lists of several kinds as one: keys sorted, each key's values sorted with the counts of equal ones added. */
export function mergeTags(lists: readonly (readonly TagSummary[])[]): TagSummary[] {
  const keys = new Map<string, Map<string, number>>();
  for (const list of lists)
    for (const s of list) {
      const values = keys.get(s.key) ?? new Map<string, number>();
      for (const v of s.values) values.set(v.value, (values.get(v.value) ?? 0) + v.count);
      keys.set(s.key, values);
    }
  const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...keys.entries()]
    .sort(([a], [b]) => byCode(a, b))
    .map(([key, values]) => ({
      key,
      values: [...values.entries()]
        .sort(([a], [b]) => byCode(a, b))
        .map(([value, count]) => ({ value, count })),
    }));
}
