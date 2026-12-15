import { isIsoDate } from '../../core/ledger-filter/ledger-filter';

/** What the totals are compared with: the previous period (the default), two dates of the person's choice, or nothing. */
export type Compare =
  | { readonly kind: 'previous' }
  | { readonly kind: 'none' }
  | { readonly kind: 'dates'; readonly from: string; readonly to: string };

export const comparePrevious: Compare = { kind: 'previous' };

/** The parameters of the comparison in the screen's address; `null` removes one from it. */
export interface CompareAddress {
  readonly compare: string | null;
  readonly compareFrom: string | null;
  readonly compareTo: string | null;
}

export const CompareParams = ['compare', 'compareFrom', 'compareTo'] as const;

/** Anything that gives all the values of a query parameter (Angular's `ParamMap`). */
export interface ParamValues {
  getAll(name: string): readonly string[];
}

export interface ParsedCompare {
  readonly compare: Compare;
  /** The comparison in the address was no valid one; it is dropped from it and the default applies. */
  readonly invalid: boolean;
}

/**
 * The comparison in the values of an address: nothing is the previous period, `compare=none` no comparison, a pair of
 * dates (`compareFrom` ≤ `compareTo`, `YYYY-MM-DD`) a chosen one. Anything else is invalid as a whole, and so is a
 * comparison written next to another one.
 */
export function parseCompare(params: ParamValues): ParsedCompare {
  const [compare, ...moreCompare] = params.getAll('compare');
  const [from, ...moreFrom] = params.getAll('compareFrom');
  const [to, ...moreTo] = params.getAll('compareTo');
  const present = [compare, from, to].some((v) => v !== undefined);
  const invalid = { compare: comparePrevious, invalid: true };
  if (!present) return { compare: comparePrevious, invalid: false };
  if (moreCompare.length + moreFrom.length + moreTo.length > 0) return invalid;
  if (compare !== undefined) {
    if (from !== undefined || to !== undefined) return invalid;
    if (compare === 'none') return { compare: { kind: 'none' }, invalid: false };
    return invalid;
  }
  if (from === undefined || to === undefined) return invalid;
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return invalid;
  return { compare: { kind: 'dates', from, to }, invalid: false };
}

/** The comparison as the address holds it. */
export function compareParams(compare: Compare): CompareAddress {
  switch (compare.kind) {
    case 'previous':
      return { compare: null, compareFrom: null, compareTo: null };
    case 'none':
      return { compare: 'none', compareFrom: null, compareTo: null };
    case 'dates':
      return { compare: null, compareFrom: compare.from, compareTo: compare.to };
  }
}

/** The comparison as the server takes it: `none` is a web address's own word and is never sent. */
export function compareQuery(compare: Compare): {
  readonly compare?: string;
  readonly compareFrom?: string;
  readonly compareTo?: string;
} {
  switch (compare.kind) {
    case 'previous':
      return { compare: 'previous' };
    case 'none':
      return {};
    case 'dates':
      return { compareFrom: compare.from, compareTo: compare.to };
  }
}
