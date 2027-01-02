import type { EntryKind } from '../../api/generated';
import { MaxFractionDigits, addAmounts, negateAmount, signOf } from '../entries/decimal';
import { type TagFilterValue, parseTagFilter, tagFilterText } from '../tags/tag-filter';

export const PeriodPresets = [
  'today',
  'this-week',
  'this-month',
  'last-month',
  'last-30-days',
  'last-12-months',
  'this-year',
  'last-year',
] as const;
export type PeriodPreset = (typeof PeriodPresets)[number];

export const EntryKinds: readonly EntryKind[] = [
  'Spending',
  'Income',
  'Transfer',
  'Exchange',
  'Opening',
  'Other',
];

export const MaxSearch = 100;
export const MaxIds = 50;
export const MaxTags = 20;
const MaxSignificantDigits = 38;

/** The dimensions that hold ids; a folder lands in the one of its kind. */
export type IdDimension = 'accounts' | 'categories' | 'assets' | 'subjects';

/** The sections a filter panel can offer, in the order it shows them. */
export type LedgerDimension = IdDimension | 'search' | 'period' | 'kind' | 'tags' | 'amount';

/**
 * One selection of entries, as `wallets-ledger-filter` defines it: the same in the API, the web address and (later)
 * saved queries. Ids are strings, a period is a preset or a date range (`YYYY-MM-DD`), amounts are decimal strings.
 */
export interface LedgerFilter {
  readonly q: string | null;
  readonly period: PeriodPreset | null;
  readonly from: string | null;
  readonly to: string | null;
  readonly kinds: readonly EntryKind[];
  readonly accounts: readonly string[];
  readonly categories: readonly string[];
  readonly assets: readonly string[];
  readonly subjects: readonly string[];
  readonly folders: readonly string[];
  readonly tags: readonly TagFilterValue[];
  readonly amountMin: string | null;
  readonly amountMax: string | null;
}

export const emptyLedgerFilter: LedgerFilter = {
  q: null,
  period: null,
  from: null,
  to: null,
  kinds: [],
  accounts: [],
  categories: [],
  assets: [],
  subjects: [],
  folders: [],
  tags: [],
  amountMin: null,
  amountMax: null,
};

/** The parameter names of the ledger filter, in address order. */
export const LedgerParams = [
  'q',
  'period',
  'from',
  'to',
  'kind',
  'account',
  'category',
  'asset',
  'subject',
  'folder',
  'tag',
  'amountMin',
  'amountMax',
] as const;
export type LedgerParam = (typeof LedgerParams)[number];

/** What a screen's address holds: every parameter, `null` when it is not set (so a merge removes it). */
export type LedgerAddress = Readonly<Record<LedgerParam, string | readonly string[] | null>>;

/** The query parameters of the list endpoints, named as in `wallets-ledger-filter`. */
export interface LedgerQuery {
  readonly q?: string;
  readonly period?: PeriodPreset;
  readonly from?: string;
  readonly to?: string;
  readonly kind?: readonly EntryKind[];
  readonly account?: readonly string[];
  readonly category?: readonly string[];
  readonly asset?: readonly string[];
  readonly subject?: readonly string[];
  readonly folder?: readonly string[];
  readonly tag?: readonly string[];
  readonly amountMin?: string;
  readonly amountMax?: string;
}

/** Anything that gives all the values of a query parameter (Angular's `ParamMap`). */
export interface ParamValues {
  getAll(name: string): readonly string[];
}

export interface ParsedLedgerFilter {
  readonly filter: LedgerFilter;
  /** The parameters that were no valid value; they are left out of the filter and dropped from the address. */
  readonly invalid: readonly LedgerParam[];
}

const IdPattern = /^\d{1,19}$/;
const MaxId = 9223372036854775807n;

/** A Snowflake id: digits that fit a signed 64-bit integer. */
export function isLedgerId(text: string): boolean {
  return IdPattern.test(text) && BigInt(text) <= MaxId;
}
const DatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date `YYYY-MM-DD`. */
export function isIsoDate(text: string): boolean {
  const m = DatePattern.exec(text);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Reads what a person typed as a bound of the amount (a decimal comma or point, spaces between thousands) as the
 * API's decimal string: non-negative, at most 38 significant digits and 18 decimal places. Zero is allowed.
 */
export function readAmountBound(text: string): string | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text.replace(/\s/g, '').replace(',', '.'));
  if (!m) return null;
  const whole = (m[1] ?? '').replace(/^0+(?=\d)/, '');
  const fraction = m[2] ?? '';
  if (fraction.length > MaxFractionDigits) return null;
  if ((whole === '0' ? 0 : whole.length) + fraction.length > MaxSignificantDigits) return null;
  return fraction ? `${whole}.${fraction}` : whole;
}

const unique = <T>(list: readonly T[]): T[] => [...new Set(list)];

/**
 * The filter in the values of an address, and the names of the parameters that are no valid value. A parameter with
 * any invalid value is dropped whole; so are the pairs that contradict each other (`period` with a date, `from`
 * after `to`, `amountMin` above `amountMax`), by the rules of `wallets-ledger-filter`.
 */
export function parseLedgerFilter(params: ParamValues): ParsedLedgerFilter {
  const invalid = new Set<LedgerParam>();
  const all = (name: LedgerParam): readonly string[] => params.getAll(name);
  const one = (name: LedgerParam, valid: (v: string) => boolean): string | null => {
    const [value, ...rest] = all(name);
    if (value === undefined) return null;
    if (rest.length > 0 || !valid(value)) {
      invalid.add(name);
      return null;
    }
    return value;
  };
  const many = <T>(name: LedgerParam, read: (v: string) => T | null, max: number): T[] => {
    const values = unique(all(name));
    const read_ = values.map(read);
    if (read_.some((v) => v === null) || values.length > max) {
      invalid.add(name);
      return [];
    }
    return read_ as T[];
  };
  const ids = (name: LedgerParam): string[] =>
    many(name, (v) => (isLedgerId(v) ? v : null), MaxIds);

  const [typed, ...more] = all('q');
  let q: string | null = null;
  if (typed !== undefined) {
    const text = typed.trim();
    if (more.length > 0 || text.length < 1 || text.length > MaxSearch) invalid.add('q');
    else q = text;
  }

  const period = one('period', (v) =>
    (PeriodPresets as readonly string[]).includes(v),
  ) as PeriodPreset | null;
  let from = one('from', isIsoDate);
  let to = one('to', isIsoDate);
  if (period && (all('from').length > 0 || all('to').length > 0)) {
    // A period beats a range written next to it.
    if (all('from').length > 0) invalid.add('from');
    if (all('to').length > 0) invalid.add('to');
    from = null;
    to = null;
  }
  if (from && to && from > to) {
    invalid.add('from');
    invalid.add('to');
    from = null;
    to = null;
  }

  let amountMin = one('amountMin', (v) => readAmountBound(v) === v);
  let amountMax = one('amountMax', (v) => readAmountBound(v) === v);
  if (amountMin && amountMax && signOf(addAmounts(amountMin, negateAmount(amountMax))) > 0) {
    invalid.add('amountMin');
    invalid.add('amountMax');
    amountMin = null;
    amountMax = null;
  }

  const filter: LedgerFilter = {
    q,
    period,
    from,
    to,
    kinds: many(
      'kind',
      (v) => ((EntryKinds as readonly string[]).includes(v) ? (v as EntryKind) : null),
      EntryKinds.length,
    ),
    accounts: ids('account'),
    categories: ids('category'),
    assets: ids('asset'),
    subjects: ids('subject'),
    folders: ids('folder'),
    tags: many('tag', parseTagFilter, MaxTags),
    amountMin,
    amountMax,
  };
  return { filter, invalid: LedgerParams.filter((name) => invalid.has(name)) };
}

const listOrNull = (list: readonly string[]): readonly string[] | null =>
  list.length ? list : null;

/** The filter as a screen's address holds it. */
export function ledgerFilterParams(filter: LedgerFilter): LedgerAddress {
  return {
    q: filter.q,
    period: filter.period,
    from: filter.from,
    to: filter.to,
    kind: listOrNull(filter.kinds),
    account: listOrNull(filter.accounts),
    category: listOrNull(filter.categories),
    asset: listOrNull(filter.assets),
    subject: listOrNull(filter.subjects),
    folder: listOrNull(filter.folders),
    tag: listOrNull(filter.tags.map(tagFilterText)),
    amountMin: filter.amountMin,
    amountMax: filter.amountMax,
  };
}

/** The filter as the list endpoints take it; periods are resolved by the server in the wallet's zone. */
export function ledgerFilterQuery(filter: LedgerFilter): LedgerQuery {
  const address = ledgerFilterParams(filter);
  const query: Record<string, unknown> = {};
  for (const name of LedgerParams) {
    const value = address[name];
    if (value !== null) query[name] = value;
  }
  return query as unknown as LedgerQuery;
}

/** Whether a preset or a date is chosen. */
export const hasPeriod = (of: {
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
}): boolean => !!(of.period || of.from || of.to);

/** The values the filter sets, per dimension; a period or an amount range counts as one. */
export function ledgerFilterCount(filter: LedgerFilter): number {
  return (
    (filter.q ? 1 : 0) +
    (hasPeriod(filter) ? 1 : 0) +
    filter.kinds.length +
    filter.accounts.length +
    filter.categories.length +
    filter.assets.length +
    filter.subjects.length +
    filter.folders.length +
    filter.tags.length +
    (filter.amountMin !== null || filter.amountMax !== null ? 1 : 0)
  );
}

export const isLedgerFilterEmpty = (filter: LedgerFilter): boolean =>
  ledgerFilterCount(filter) === 0;

/** Whether two filters select the same way (the order of values does not matter). */
export function sameLedgerFilter(a: LedgerFilter, b: LedgerFilter): boolean {
  const key = (f: LedgerFilter): string => {
    const address = ledgerFilterParams(f);
    return JSON.stringify(
      LedgerParams.map((n) => {
        const v = address[n];
        return Array.isArray(v) ? [...v].sort() : v;
      }),
    );
  };
  return key(a) === key(b);
}

/** The filter with one more tag (unchanged when it is on already or the filter holds `MaxTags`). */
export function withTag(filter: LedgerFilter, tag: TagFilterValue): LedgerFilter {
  const text = tagFilterText(tag);
  return filter.tags.length >= MaxTags || filter.tags.some((t) => tagFilterText(t) === text)
    ? filter
    : { ...filter, tags: [...filter.tags, tag] };
}

/** Which dimensions of the filter a screen offers; the others are not applied there and are kept as the address holds them. */
export type FilterScope = readonly LedgerDimension[];

const folderKinds: Readonly<Record<IdDimension, readonly string[]>> = {
  accounts: ['Accounts'],
  categories: ['Income', 'Expense'],
  assets: ['Assets'],
  subjects: ['Subjects'],
};

/** Whether a folder id belongs to the sections of the scope; a folder the lookups do not know is taken as theirs. */
function folderIn(scope: FilterScope, kind: string | undefined): boolean {
  if (kind === undefined) return true;
  return (Object.keys(folderKinds) as IdDimension[]).some(
    (d) => scope.includes(d) && folderKinds[d].includes(kind),
  );
}

/** What the sections of `scope` hold of a filter; everything else is empty. `folderKind` tells a folder's kind. */
export function scopedFilter(
  filter: LedgerFilter,
  scope: FilterScope,
  folderKind: (id: string) => string | undefined,
): LedgerFilter {
  const own = <T>(dimension: LedgerDimension, value: T, none: T): T =>
    scope.includes(dimension) ? value : none;
  return {
    q: own('search', filter.q, null),
    period: own('period', filter.period, null),
    from: own('period', filter.from, null),
    to: own('period', filter.to, null),
    kinds: own('kind', filter.kinds, []),
    accounts: own('accounts', filter.accounts, []),
    categories: own('categories', filter.categories, []),
    assets: own('assets', filter.assets, []),
    subjects: own('subjects', filter.subjects, []),
    folders: filter.folders.filter((id) => folderIn(scope, folderKind(id))),
    tags: own('tags', filter.tags, []),
    amountMin: own('amount', filter.amountMin, null),
    amountMax: own('amount', filter.amountMax, null),
  };
}

/** The address with the sections of `scope` taken from `changed`; what the screen does not offer stays as it is. */
export function mergeScoped(
  address: LedgerFilter,
  changed: LedgerFilter,
  scope: FilterScope,
  folderKind: (id: string) => string | undefined,
): LedgerFilter {
  const mine = scopedFilter(changed, scope, folderKind);
  const theirs = scopedFilter(address, scope, folderKind);
  const kept = address.folders.filter((id) => !theirs.folders.includes(id));
  const pick = <T>(dimension: LedgerDimension, value: T, was: T): T =>
    scope.includes(dimension) ? value : was;
  return {
    q: pick('search', mine.q, address.q),
    period: pick('period', mine.period, address.period),
    from: pick('period', mine.from, address.from),
    to: pick('period', mine.to, address.to),
    kinds: pick('kind', mine.kinds, address.kinds),
    accounts: pick('accounts', mine.accounts, address.accounts),
    categories: pick('categories', mine.categories, address.categories),
    assets: pick('assets', mine.assets, address.assets),
    subjects: pick('subjects', mine.subjects, address.subjects),
    folders: [...kept, ...mine.folders],
    tags: pick('tags', mine.tags, address.tags),
    amountMin: pick('amount', mine.amountMin, address.amountMin),
    amountMax: pick('amount', mine.amountMax, address.amountMax),
  };
}
