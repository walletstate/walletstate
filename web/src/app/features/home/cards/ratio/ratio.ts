import type {
  AssetId,
  CardSide,
  LedgerFilterQuery,
  Ratio,
  RatioShow,
} from '../../../../api/generated';
import { periodDays } from '../../../../core/analytics/period-span';
import { spanText } from '../../../../core/analytics/span-text';
import { type Left, type Side, leftItems } from '../../../../core/analytics/unpriced';
import { signOf } from '../../../../core/entries/decimal';
import { dayKey } from '../../../../core/entries/entry-time';
import {
  type LedgerNames,
  periodName,
  periodText,
} from '../../../../core/ledger-filter/ledger-chips';
import {
  type LedgerFilter,
  emptyLedgerFilter,
  ledgerFilterQuery,
} from '../../../../core/ledger-filter/ledger-filter';
import type { CardData, Need, TotalsQuery } from '../../card-data';
import type { CardResult, ChartHead, RatioSum, RatioUnpriced } from '../card-result';
import {
  failedWith,
  filterGone,
  narrowingText,
  readFilter,
  readTotals,
  savedFilter,
} from '../filter';
import { sideWord } from '../income-expenses/income-expenses';
import { type SumFigure, onlyUnpriced, ratioFigures, subjectSum } from './figures';

export interface RatioFilters {
  readonly part: LedgerFilter;
  readonly whole: LedgerFilter;
}

/** A saved filter of a sum with the card's period, or the period alone; null when it cannot be read. */
export function ratioFilter(content: Ratio, saved?: LedgerFilterQuery): LedgerFilter | null {
  const period = {
    ...(content.period ? { period: content.period } : {}),
    ...(content.from ? { from: content.from } : {}),
    ...(content.to ? { to: content.to } : {}),
  };
  if (!saved) return readFilter({ ...savedFilter(emptyLedgerFilter), ...period });
  const { period: _period, from: _from, to: _to, ...rest } = saved;
  return readFilter({ ...rest, ...period });
}

/** The two filters with the card's period in each; null when a saved one cannot be read. */
export function ratioFilters(content: Ratio): RatioFilters | null {
  const part = ratioFilter(content, content.part.filter);
  const whole = ratioFilter(content, content.whole.filter);
  return part && whole ? { part, whole } : null;
}

export const narrowedBySubjects = (filter: LedgerFilter, names: LedgerNames): boolean =>
  filter.subjects.length > 0 || filter.folders.some((id) => names.folder(id)?.kind === 'Subjects');

/**
 * Whether nothing but subjects narrows the filter, so the expenses of those subjects are surely subtracted in its
 * result.
 */
export const onlyBySubjects = (filter: LedgerFilter, names: LedgerNames): boolean =>
  filter.q === null &&
  filter.amountMin === null &&
  filter.amountMax === null &&
  [filter.kinds, filter.accounts, filter.categories, filter.assets, filter.tags].every(
    (list) => list.length === 0,
  ) &&
  filter.folders.every((id) => names.folder(id)?.kind === 'Subjects');

/** Whether leaving out the expenses of the first sum's subjects can have an effect, by the sides of the two sums. */
const onSides = (part: RatioShow, whole: CardSide): boolean =>
  part === 'Result' && whole === 'Expenses';

/** Whether it has one: a result narrowed by subjects against expenses that are not. */
export const leavesOwnOut = (
  part: RatioShow,
  whole: CardSide,
  filters: RatioFilters,
  names: LedgerNames,
): boolean =>
  onSides(part, whole) &&
  narrowedBySubjects(filters.part, names) &&
  !narrowedBySubjects(filters.whole, names);

/** The chosen subjects and those of the chosen folders with every sub-folder, archived ones included. */
function subjectsOf(filter: LedgerFilter, data: CardData): ReadonlySet<string> {
  const tree = data.ledger.subjectTree();
  const folders = new Set<string>(
    filter.folders.flatMap((id) => tree.subtree(id as never).map((f) => f.id)),
  );
  return new Set([
    ...filter.subjects,
    ...data.ledger
      .subjectList()
      .filter((s) => s.folder && folders.has(s.folder))
      .map((s) => s.id as string),
  ]);
}

const queryOf = (filter: LedgerFilter, currency: AssetId): TotalsQuery => ({
  ...ledgerFilterQuery(filter),
  in: currency,
});

const currencyOf = (content: Ratio, data: CardData): AssetId | null =>
  content.currency ?? data.reporting() ?? null;

export function ratioNeeds(content: Ratio, data: CardData): readonly Need[] {
  const filters = ratioFilters(content);
  if (!filters) return [];
  const currency = currencyOf(content, data);
  if (!currency) return [{ kind: 'ledger' }];
  const part: Need = { kind: 'totals', query: queryOf(filters.part, currency) };
  const mayLeave = !!content.withoutPartSubjects && onSides(content.part.show, content.whole.show);
  // Whether the folders are of subjects is known only once the lookups are loaded.
  if (mayLeave && data.status(['ledger']) !== 'ready') return [{ kind: 'ledger' }, part];
  const own =
    mayLeave && leavesOwnOut(content.part.show, content.whole.show, filters, data.ledger.names());
  return [
    part,
    { kind: own ? 'subjectTotals' : 'totals', query: queryOf(filters.whole, currency) },
  ];
}

interface SumRead extends SumFigure {
  readonly leftOut: string;
  readonly left: readonly Left[];
}

type Read =
  | { readonly kind: 'result'; readonly result: CardResult }
  | { readonly kind: 'ready'; readonly sum: SumRead; readonly dates: string | null };

const sidesOf = (show: RatioShow): readonly Side[] =>
  show === 'Income' ? ['income'] : show === 'Expenses' ? ['expenses'] : ['expenses', 'income'];

function readCategories(
  filter: LedgerFilter,
  show: RatioShow,
  data: CardData,
  currency: AssetId,
): Read {
  const read = readTotals(savedFilter(filter), {}, data, currency);
  if (read.kind === 'result') return read;
  const row = read.view.summary.find((r) => r.asset === currency);
  const figure =
    show === 'Income' ? row?.income : show === 'Expenses' ? row?.expenses : row?.result;
  const types =
    show === 'Income' ? ['Income'] : show === 'Expenses' ? ['Expense'] : ['Income', 'Expense'];
  const accounts = data.lookups.index();
  const sides = sidesOf(show);
  return {
    kind: 'ready',
    dates: spanText(read.totals.period),
    sum: {
      amount: figure?.amount ?? '0',
      counted: read.totals.rows.some(
        (r) => r.asset === currency && types.includes(accounts.get(r.category)?.type ?? ''),
      ),
      unpriced: read.left.some((l) => sides.some((s) => signOf(l[s]) !== 0)),
      leftOut: '0',
      left: read.left,
    },
  };
}

function readSubjects(
  filter: LedgerFilter,
  side: CardSide,
  excluded: LedgerFilter,
  data: CardData,
  currency: AssetId,
): Read {
  const result = (r: CardResult): Read => ({ kind: 'result', result: r });
  const base = data.status(['assets', 'accounts', 'ledger']);
  const entry = data.subjectTotals(queryOf(filter, currency));
  if (entry?.status === 'failed' && failedWith(entry.failure, 'AssetNotFound'))
    return result({ kind: 'currencyGone' });
  if (base === 'failed' || entry?.status === 'failed')
    return result({ kind: 'failed', failure: entry?.status === 'failed' ? entry.failure : null });
  if (base === 'loading') return result({ kind: 'loading' });
  if (filterGone(filter, data.ledger.names())) return result({ kind: 'filterGone' });
  if (entry?.status !== 'ready') return result({ kind: 'loading' });
  return {
    kind: 'ready',
    dates: spanText(entry.value.period),
    sum: subjectSum(entry.value.rows, subjectsOf(excluded, data), currency, side),
  };
}

const Precedence: readonly CardResult['kind'][] = [
  'currencyGone',
  'failed',
  'filterGone',
  'loading',
];

const sumName = (show: RatioShow): string =>
  show === 'Income'
    ? $localize`:@@dash.sideIncome:Income`
    : show === 'Expenses'
      ? $localize`:@@dash.sideExpenses:Expenses`
      : $localize`:@@chart.result:Result`;

/** The name a sum goes by: its own, else that of what it counts. */
export const ratioSumName = (show: RatioShow, name: string | null | undefined): string =>
  name?.trim() || sumName(show);

function unpricedNotes(
  content: Ratio,
  sums: readonly SumRead[],
  data: CardData,
): readonly RatioUnpriced[] {
  const shows = [content.part.show, content.whole.show] as const;
  const names = [content.part.name, content.whole.name] as const;
  // The side alone tells the sums apart, unless both count the same or one counts both.
  const bySide = shows[0] !== shows[1] && shows[0] !== 'Result';
  return sums.flatMap((sum, i) => {
    const show = shows[i] ?? 'Expenses';
    const sides = sidesOf(show);
    const items = leftItems(sum.left, (id) => data.assetOf(id), sides, sideWord, sides.length > 1);
    if (items.length === 0) return [];
    const name = ratioSumName(show, names[i]);
    const label = !bySide
      ? $localize`:@@dash.ratio.unpricedIn:Not counted in “${name}:name:”:`
      : show === 'Income'
        ? $localize`:@@dash.flow.unpriced.income:Not counted, income:`
        : $localize`:@@dash.flow.unpriced.expenses:Not counted, expenses:`;
    return [{ sum: i, label, items }];
  });
}

function head(filter: LedgerFilter, dates: string | null): ChartHead {
  return {
    period: filter.period ? periodName(filter.period) : periodText(filter),
    dates: filter.period ? dates : null,
    narrowing: null,
    analytics: null,
    entries: null,
  };
}

/** «Співвідношення» as it can be shown now. */
export function presentRatio(content: Ratio, data: CardData): CardResult {
  const filters = ratioFilters(content);
  if (!filters) return { kind: 'filterGone' };
  const currency = currencyOf(content, data);
  if (!currency) {
    const status = data.status(['assets', 'accounts', 'ledger']);
    if (status === 'failed') return { kind: 'failed', failure: null };
    if (status === 'loading') return { kind: 'loading' };
    const span = periodDays(filters.part, dayKey(Date.now(), data.zone()));
    return { kind: 'chooseCurrency', head: head(filters.part, spanText(span)) };
  }
  const names = data.ledger.names();
  const own =
    !!content.withoutPartSubjects &&
    data.status(['ledger']) === 'ready' &&
    leavesOwnOut(content.part.show, content.whole.show, filters, names);
  const part = readCategories(filters.part, content.part.show, data, currency);
  const whole = own
    ? readSubjects(filters.whole, content.whole.show, filters.part, data, currency)
    : readCategories(filters.whole, content.whole.show, data, currency);
  if (part.kind === 'result' || whole.kind === 'result') {
    const results = [part, whole].flatMap((r) => (r.kind === 'result' ? [r.result] : []));
    return (
      Precedence.flatMap((kind) => results.filter((r) => r.kind === kind))[0] ??
      ({ kind: 'loading' } as const)
    );
  }
  const cardHead = head(filters.part, part.dates);
  const figures = ratioFigures(part.sum, whole.sum, content.goal ?? null);
  const leftOut = signOf(whole.sum.leftOut) === 0 ? null : whole.sum.leftOut;
  if (figures.kind === 'nothing' && !leftOut)
    return { kind: 'noSums', head: cardHead, side: 'both' };
  const asset = data.assetOf(currency);
  const sumOf = (
    show: RatioShow,
    name: string | null | undefined,
    filter: LedgerFilter,
    sum: SumFigure,
  ): RatioSum => ({
    name: ratioSumName(show, name),
    narrowing: narrowingText({ ...filter, period: null, from: null, to: null }, names),
    money: onlyUnpriced(sum) ? null : { amount: sum.amount, asset },
    query: { ...ledgerFilterQuery(filter), compare: 'none', in: currency },
  });
  // Everything there is was left out: the sums are shown as zeros.
  const shown =
    figures.kind === 'ratio'
      ? figures
      : ratioFigures(part.sum, { ...whole.sum, counted: true }, content.goal ?? null);
  if (shown.kind !== 'ratio') return { kind: 'noSums', head: cardHead, side: 'both' };
  return {
    kind: 'ratio',
    head: cardHead,
    sums: [
      sumOf(content.part.show, content.part.name, filters.part, part.sum),
      sumOf(content.whole.show, content.whole.name, filters.whole, whole.sum),
    ],
    percent: shown.percent,
    value: shown.value,
    reason: shown.reason,
    wholeShow: content.whole.show,
    goal: content.goal ?? null,
    state: shown.state,
    partial: part.sum.unpriced || whole.sum.unpriced,
    leftOut: leftOut
      ? { amount: leftOut, asset, subtracted: onlyBySubjects(filters.part, names) }
      : null,
    unpriced: unpricedNotes(content, [part.sum, whole.sum], data),
  };
}
