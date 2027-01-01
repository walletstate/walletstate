import type {
  AccountId,
  AllocationGrouping,
  AssetId,
  Card,
  CardContent,
  CardGrouping,
  CardSide,
  Comparison,
  FolderId,
  GoalKind,
  PriceScope,
  Ratio,
  RatioShow,
  SeriesStep,
  SubjectId,
  TopView,
  TrendShow,
} from '../../api/generated';
import {
  type LedgerFilter,
  type PeriodPreset,
  emptyLedgerFilter,
} from '../../core/ledger-filter/ledger-filter';
import { cardKinds, kindOf } from './cards/card-kinds';
import { ChartPeriod, DefaultDays, DefaultRows, MaxSlices } from './cards/card-model';
import { type CardType, typeOf } from './cards/card-model';
import { newFilter, readFilter, savedFilter } from './cards/filter';
import { ratioFilter } from './cards/ratio/ratio';
import { type RatioSet, isSetTitle, setTitle } from './cards/ratio/sets';
import { trendFilter } from './cards/net-worth-trend/net-worth-trend';

/** What the editor's controls hold: the settings of every type at once, so changing the type keeps the shared ones. */
export interface EditorModel {
  readonly type: CardType;
  readonly title: string;
  readonly width: string;
  readonly height: string;
  /** The accounts of a card without a filter; a card with one chooses them in its filter. */
  readonly accounts: readonly string[];
  readonly folders: readonly string[];
  readonly currencies: readonly string[];
  readonly currency: string;
  /**
   * The currency of a card of sums or a chart: an asset id, or none, which is each asset on its own for sums and the
   * reporting currency for a chart.
   */
  readonly sumsCurrency: string;
  /** A card of sums that has no currency was set to «Кожна окремо» (as opposed to a currency never chosen). */
  readonly own: boolean;
  /** «Чиста вартість» was the last type shown that has a currency, so «Розподіл балансу» takes its first one. */
  readonly worthShown: boolean;
  /** The step of a chart; none is the one the server picks. */
  readonly step: string;
  /** What the two cards of net worth are valued by. */
  readonly prices: PriceScope;
  /** What the bars of «Витрати й доходи в часі» draw. */
  readonly show: TrendShow;
  readonly filter: LedgerFilter;
  /** The period of the filter is the default of a card of sums, not a choice: a card that needs none drops it. */
  readonly periodAdded: boolean;
  /** `Previous` or `None`. */
  readonly compare: string;
  readonly side: CardSide;
  readonly groupBy: CardGrouping;
  /** The grouping was that of a card that has one, so «Топ категорій» and «Рух коштів» hand it over. */
  readonly grouped: boolean;
  /** What the rings of «Розподіл балансу» are grouped by. */
  readonly allocationBy: AllocationGrouping;
  /** How the ranked categories are drawn. */
  readonly view: TopView;
  /** 3 to 10, and to 8 as a ring. */
  readonly limit: string;
  /** The rows of «Операції» and «Найближчі виплати»: 3 to 20. */
  readonly rows: string;
  /** The days ahead of «Найближчі виплати»: 30, 90, 180 or 365. */
  readonly days: string;
  /** The deposits and holdings of «Найближчі виплати», and the folders of subjects. */
  readonly subjects: readonly string[];
  readonly subjectFolders: readonly string[];
  /** The card keeps its own period and step when a member chooses common ones. */
  readonly ownPeriod: boolean;
  /** «Співвідношення»: `filter` is its first sum's, with the card's period; the second has none of its own. */
  readonly wholeFilter: LedgerFilter;
  readonly partShow: RatioShow;
  readonly wholeShow: CardSide;
  readonly partName: string;
  readonly wholeName: string;
  /** Leave the expenses of the first sum's subjects out of the second. */
  readonly withoutOwn: boolean;
  /** None without a goal. */
  readonly goalKind: '' | GoalKind;
  readonly goalPercent: string;
  /** The saved filter could not be read, and the model holds this month instead. */
  readonly unreadable: boolean;
}

const RingWidth = 6;
export const MaxGoal = 1000;

/** What is wrong with a goal as typed; null for a whole number of percent from 1 to 1000. */
export function goalProblem(text: string): 'required' | 'pattern' | 'min' | 'max' | null {
  const percent = text.trim();
  if (percent === '') return 'required';
  if (!/^\d+$/.test(percent)) return 'pattern';
  if (Number(percent) < 1) return 'min';
  return Number(percent) > MaxGoal ? 'max' : null;
}
/** Two rings have a legend on two levels, so they are higher than one. */
const TwoRingsHeight = 5;

/** The types whose card saves a ledger filter. */
export const hasFilter = (type: CardType): boolean =>
  type === 'IncomeExpenses' ||
  type === 'TopCategories' ||
  type === 'Entries' ||
  type === 'IncomeExpensesTrend' ||
  type === 'MoneyFlow' ||
  type === 'Ratio';

/** The cards of sums, which are in one currency or in each asset on its own. */
export const isSums = (type: CardType): boolean =>
  type === 'IncomeExpenses' || type === 'TopCategories';

/** The cards that draw a chart, which needs one currency and a step. */
export const isChart = (type: CardType): boolean =>
  type === 'NetWorthTrend' || type === 'IncomeExpensesTrend';

/** The cards that are in exactly one currency, the reporting one unless chosen. */
export const needsOneCurrency = (type: CardType): boolean =>
  isChart(type) || type === 'Allocation' || type === 'MoneyFlow' || type === 'Ratio';

const hasGrouping = (type: CardType): boolean => type === 'TopCategories' || type === 'MoneyFlow';

/** The types whose figures are asked for a period: «Аналітика» reads an address without one as the default. */
export const requiresPeriod = (type: CardType): boolean =>
  isSums(type) || isChart(type) || type === 'MoneyFlow' || type === 'Ratio';

/** The period a new card of the type has, and that «Скинути» returns to. */
export const defaultPeriod = (type: CardType): PeriodPreset =>
  isChart(type) || type === 'Ratio' ? ChartPeriod : 'this-month';

/** The types that choose accounts and folders of accounts on their own, beside or without a filter. */
const hasAccounts = (type: CardType): boolean =>
  type === 'NetWorth' || type === 'Balances' || type === 'NetWorthTrend' || type === 'Allocation';

/** The model of a card; a new one starts as `type` with the size and settings of that type. */
export function editorModel(
  card: Card | null,
  type: CardType,
  reporting: string | null = null,
): EditorModel {
  const known = card && kindOf(card) ? (typeOf(card) as CardType) : type;
  const kind = cardKinds[known];
  const content = card ? card.content : kind.start();
  const ratio = content.type === 'Ratio' ? content : null;
  const saved = 'filter' in content || content.type === 'NetWorthTrend' || ratio !== null;
  const part = ratio && ratioFilter(ratio, ratio.part.filter);
  const whole = ratio && ratioFilter(ratio, ratio.whole.filter);
  // A first sum that cannot be read keeps the card's period, when that can be read on its own.
  const period = ratio && !part ? ratioFilter(ratio) : null;
  const read = ratio
    ? part
    : 'filter' in content
      ? readFilter(content.filter)
      : content.type === 'NetWorthTrend'
        ? withoutAccounts(trendFilter(content))
        : null;
  return {
    type: known,
    title: card?.title ?? (card === null && ratio ? setTitle(ratio.part.show) : ''),
    width: String(card?.width ?? kind.width),
    height: String(card?.height ?? kind.height),
    accounts: 'accounts' in content ? content.accounts : [],
    folders: 'folders' in content && hasAccounts(known) ? content.folders : [],
    currencies: content.type === 'NetWorth' ? content.currencies : [],
    currency: content.type === 'Balances' ? (content.currency ?? '') : '',
    sumsCurrency:
      isSums(known) || needsOneCurrency(known)
        ? ((content as { currency?: string | null }).currency ??
          (card === null && isSums(known) ? (reporting ?? '') : ''))
        : '',
    own: card !== null && isSums(known) && !(content as { currency?: string | null }).currency,
    worthShown: false,
    step: 'step' in content ? (content.step ?? '') : '',
    prices:
      content.type === 'NetWorth' ||
      content.type === 'NetWorthTrend' ||
      content.type === 'Allocation'
        ? (content.prices ?? 'All')
        : 'All',
    show: content.type === 'IncomeExpensesTrend' ? content.show : 'Both',
    filter:
      read ??
      period ??
      (saved && requiresPeriod(known) ? { ...newFilter, period: defaultPeriod(known) } : newFilter),
    periodAdded: card === null || !saved || (read === null && period === null),
    compare: content.type === 'IncomeExpenses' ? content.compare : 'Previous',
    side: content.type === 'TopCategories' ? content.side : 'Expenses',
    groupBy:
      content.type === 'TopCategories' || content.type === 'MoneyFlow'
        ? content.groupBy
        : 'Categories',
    grouped: card !== null && hasGrouping(known),
    allocationBy: content.type === 'Allocation' ? content.groupBy : 'Types',
    view: content.type === 'TopCategories' ? (content.view ?? 'Bars') : 'Bars',
    limit: String(
      content.type === 'TopCategories' || content.type === 'MoneyFlow'
        ? content.limit
        : DefaultRows,
    ),
    rows: String(
      content.type === 'Entries' || content.type === 'UpcomingPayments'
        ? content.limit
        : DefaultRows,
    ),
    days: String(content.type === 'UpcomingPayments' ? content.days : DefaultDays),
    subjects: content.type === 'UpcomingPayments' ? content.subjects : [],
    subjectFolders: content.type === 'UpcomingPayments' ? content.folders : [],
    ownPeriod: 'ownPeriod' in content && content.ownPeriod === true,
    ...ratioSettings(ratio, whole),
    unreadable: saved && (read === null || (ratio !== null && whole === null)),
  };
}

const withoutPeriod = (filter: LedgerFilter): LedgerFilter => ({
  ...filter,
  period: null,
  from: null,
  to: null,
});

function ratioSettings(ratio: Ratio | null, whole: LedgerFilter | null) {
  return {
    wholeFilter: whole ? withoutPeriod(whole) : emptyLedgerFilter,
    partShow: ratio?.part.show ?? 'Expenses',
    wholeShow: ratio?.whole.show ?? 'Income',
    partName: ratio?.part.name ?? '',
    wholeName: ratio?.whole.name ?? '',
    withoutOwn: ratio?.withoutPartSubjects === true,
    goalKind: ratio?.goal?.kind ?? '',
    goalPercent: ratio?.goal ? String(ratio.goal.percent) : '',
  } as const;
}

/** A new card is named by the set its sums stand for, and loses that name with the type, unless the member wrote one. */
export function retitled(m: EditorModel, isNew: boolean): EditorModel {
  if (!isNew || !isSetTitle(m.title)) return m;
  const title = m.type === 'Ratio' ? m.title || setTitle(m.partShow) : '';
  return title === m.title ? m : { ...m, title };
}

/** Both sums, their names and the card's title as the set has them; the period and the goal stay. */
export function withSet(m: EditorModel, set: RatioSet): EditorModel {
  const { period, from, to } = m.filter;
  return {
    ...m,
    partShow: set.partShow,
    partName: set.partName,
    wholeShow: set.wholeShow,
    wholeName: '',
    withoutOwn: set.withoutOwn,
    filter: { ...emptyLedgerFilter, period, from, to },
    wholeFilter: emptyLedgerFilter,
    title: isSetTitle(m.title) ? set.name : m.title,
  };
}

/** The filter of a sum as its panel shows it: without the card's period. */
export const sumFilter = (m: EditorModel, sum: 'part' | 'whole'): LedgerFilter =>
  sum === 'part' ? withoutPeriod(m.filter) : m.wholeFilter;

/** The model with the filter the panel of a sum reports; the card's period stays with the first one. */
export function withSumFilter(
  m: EditorModel,
  sum: 'part' | 'whole',
  filter: LedgerFilter,
): EditorModel {
  if (sum === 'whole') return { ...m, wholeFilter: withoutPeriod(filter) };
  const { period, from, to } = m.filter;
  return { ...m, filter: { ...filter, period, from, to } };
}

/** The size of a new card as the model stands: a ring has its list beside it, so it is wider than the list alone. */
export function newSize(m: EditorModel): Pick<EditorModel, 'width' | 'height'> {
  const { width, height } = cardKinds[m.type];
  const ring = m.type === 'TopCategories' && m.view === 'Pie';
  const two = ring && m.groupBy === 'FoldersAndCategories';
  return { width: String(ring ? RingWidth : width), height: String(two ? TwoRingsHeight : height) };
}

/** The model drawn the other way: a ring takes no more rows than it has colours for, and a list has one level. */
export const withView = (m: EditorModel, view: TopView): EditorModel => ({
  ...m,
  view,
  groupBy: view === 'Bars' && m.groupBy === 'FoldersAndCategories' ? 'Folders' : m.groupBy,
  limit: view === 'Pie' ? String(Math.min(Number(m.limit), MaxSlices)) : m.limit,
});

const withoutAccounts = (filter: LedgerFilter | null): LedgerFilter | null =>
  filter && { ...filter, accounts: [], folders: [] };

/**
 * The model after the type changed. The title, the size and every other setting stay. The chosen accounts and folders of
 * accounts are one choice, whether a type keeps them in its filter or on their own, so leaving either kind hands them to
 * the other and a type with neither changes nothing in between. A folder the wallet does not know counts as a folder of
 * accounts, so it is kept and the next type says it is gone instead of showing everything.
 */
export function switchType(
  m: EditorModel,
  type: CardType,
  isAccountFolder: (id: string) => boolean,
  reporting: string | null = null,
): EditorModel {
  const next = {
    ...m,
    ...sharedAccounts(m, isAccountFolder),
    type,
    ...currencyAfter(m, type, reporting),
    ...groupingAfter(m, type),
  };
  if (requiresPeriod(type)) {
    const filter = withPeriod(next.filter, type, next.periodAdded);
    return {
      ...next,
      filter,
      periodAdded: next.periodAdded || filter !== next.filter,
      // Coming from a card of one filter, both sums are narrowed by it.
      ...(type === 'Ratio' && m.type !== 'Ratio' ? { wholeFilter: withoutPeriod(filter) } : {}),
    };
  }
  return hasFilter(type) && next.periodAdded
    ? { ...next, filter: { ...next.filter, period: null }, periodAdded: false }
    : next;
}

/** A card that ranks keeps the grouping and rows of the other one, as far as it can draw them. */
function groupingAfter(m: EditorModel, type: CardType): Partial<EditorModel> {
  const grouped = m.grouped || hasGrouping(m.type);
  if (!hasGrouping(type)) return { grouped };
  const kept = grouped ? m.groupBy : type === 'MoneyFlow' ? 'Folders' : 'Categories';
  const pie = type === 'TopCategories' && m.view === 'Pie';
  return {
    grouped,
    groupBy: kept === 'FoldersAndCategories' && !pie ? 'Folders' : kept,
    limit: pie ? String(Math.min(Number(m.limit), MaxSlices)) : m.limit,
  };
}

/**
 * The currencies after the type changed. «Кожна окремо» is no currency for a chart, and a currency that came from
 * nowhere is the reporting one for sums, as in a new card. «Чиста вартість» shares its first one with «Розподіл балансу»,
 * also through a type that has no currency, so the one shown last is the one that counts.
 */
function currencyAfter(
  m: EditorModel,
  type: CardType,
  reporting: string | null,
): Partial<EditorModel> {
  const left = m.type === 'Allocation' ? { currencies: worthCurrencies(m, reporting) } : {};
  const worthShown =
    m.type === 'NetWorth' || (m.worthShown && !isSums(m.type) && !needsOneCurrency(m.type));
  if (type === 'Allocation' && worthShown) {
    const first = m.currencies[0];
    const other = first && first !== reporting ? first : '';
    return { worthShown, sumsCurrency: other, own: other ? false : m.own };
  }
  if (isSums(type) && m.sumsCurrency === '' && !m.own)
    return { ...left, worthShown, sumsCurrency: reporting ?? '' };
  return { ...left, worthShown };
}

/** The currencies of «Чиста вартість» with the one of the split first, unless it is their first already. */
function worthCurrencies(m: EditorModel, reporting: string | null): readonly string[] {
  const chosen = m.sumsCurrency || reporting;
  return !chosen || chosen === (m.currencies[0] ?? reporting)
    ? m.currencies
    : [chosen, ...m.currencies.slice(1).filter((c) => c !== chosen)];
}

function sharedAccounts(
  m: EditorModel,
  isAccountFolder: (id: string) => boolean,
): Partial<EditorModel> {
  if (hasFilter(m.type))
    return { accounts: m.filter.accounts, folders: m.filter.folders.filter(isAccountFolder) };
  if (hasAccounts(m.type))
    return {
      filter: {
        ...m.filter,
        accounts: m.accounts,
        folders: [...m.filter.folders.filter((id) => !isAccountFolder(id)), ...m.folders],
      },
    };
  return {};
}

/** A filter without a period means the default one of the type, which is also what a period not chosen turns into. */
function withPeriod(filter: LedgerFilter, type: CardType, notChosen = false): LedgerFilter {
  const has = filter.period || filter.from || filter.to;
  if (has && !notChosen) return filter;
  const period = defaultPeriod(type);
  return filter.period === period && !filter.from && !filter.to
    ? filter
    : { ...filter, period, from: null, to: null };
}

/** The model with the filter the panel reports: «Скинути» hands over the empty one, which a card of sums replaces by this month. */
export function withFilter(m: EditorModel, filter: LedgerFilter): EditorModel {
  if (filter === emptyLedgerFilter && requiresPeriod(m.type))
    return { ...m, filter: { ...newFilter, period: defaultPeriod(m.type) }, periodAdded: true };
  const samePeriod =
    filter.period === m.filter.period && filter.from === m.filter.from && filter.to === m.filter.to;
  return { ...m, filter, periodAdded: m.periodAdded && samePeriod };
}

/**
 * The model with the filter of the period and accounts panel of «Чиста вартість у часі»: the accounts and their
 * folders stay on the model beside the period, as in the cards that have no filter.
 */
export function withTrendFilter(m: EditorModel, filter: LedgerFilter): EditorModel {
  if (filter === emptyLedgerFilter)
    return {
      ...m,
      accounts: [],
      folders: [],
      filter: { ...m.filter, period: defaultPeriod(m.type), from: null, to: null },
      periodAdded: true,
    };
  const samePeriod =
    filter.period === m.filter.period && filter.from === m.filter.from && filter.to === m.filter.to;
  return {
    ...m,
    accounts: filter.accounts,
    folders: filter.folders,
    filter: { ...m.filter, period: filter.period, from: filter.from, to: filter.to },
    periodAdded: m.periodAdded && samePeriod,
  };
}

/** The filter the panel of «Чиста вартість у часі» shows: the period and the chosen accounts and folders. */
export const trendPanelFilter = (m: EditorModel): LedgerFilter => ({
  ...emptyLedgerFilter,
  period: m.filter.period,
  from: m.filter.from,
  to: m.filter.to,
  accounts: m.accounts,
  folders: m.folders,
});

/**
 * The card the model describes. Ids are branded here, once: they come from the trees and lists the editor offered.
 * While the type is the original's, everything else the original says (settings this page does not know) is kept.
 */
export function cardOf(m: EditorModel, original: Card | null = null): Card {
  const choice = {
    accounts: m.accounts as readonly AccountId[],
    folders: m.folders as readonly FolderId[],
  };
  const kept = original?.content.type === m.type ? original.content : null;
  const currency = m.sumsCurrency ? { currency: m.sumsCurrency as AssetId } : {};
  const step = m.step ? { step: m.step as SeriesStep } : {};
  const prices = m.prices === 'Market' ? { prices: m.prices } : {};
  const own = m.ownPeriod ? { ownPeriod: true } : {};
  // What the editor sets is written afresh; what it leaves unset must not stay from the original.
  const rest = <T extends object>(from: T | null, ...unset: readonly string[]): Partial<T> =>
    Object.fromEntries(
      Object.entries(from ?? {}).filter(([key]) => !unset.includes(key)),
    ) as Partial<T>;
  let content: CardContent;
  if (m.type === 'NetWorth')
    content = {
      ...rest(kept, 'prices'),
      type: 'NetWorth',
      ...choice,
      currencies: m.currencies as readonly AssetId[],
      ...prices,
    };
  else if (m.type === 'NetWorthTrend') {
    const filter = withPeriod(m.filter, m.type);
    content = {
      ...rest(kept, 'period', 'from', 'to', 'step', 'currency', 'prices', 'ownPeriod'),
      type: 'NetWorthTrend',
      ...choice,
      ...(filter.period ? { period: filter.period } : {}),
      ...(filter.from ? { from: filter.from } : {}),
      ...(filter.to ? { to: filter.to } : {}),
      ...step,
      ...currency,
      ...prices,
      ...own,
    };
  } else if (m.type === 'IncomeExpensesTrend')
    content = {
      ...rest(kept, 'step', 'currency', 'ownPeriod'),
      type: 'IncomeExpensesTrend',
      filter: savedFilter(withPeriod(m.filter, m.type)),
      show: m.show,
      ...step,
      ...currency,
      ...own,
    };
  else if (m.type === 'Allocation')
    content = {
      ...rest(kept, 'currency', 'prices'),
      type: 'Allocation',
      ...choice,
      groupBy: m.allocationBy,
      ...currency,
      ...prices,
    };
  else if (m.type === 'IncomeExpenses')
    content = {
      ...rest(kept, 'currency', 'ownPeriod'),
      type: 'IncomeExpenses',
      filter: savedFilter(withPeriod(m.filter, m.type)),
      compare: m.compare as Comparison,
      ...currency,
      ...own,
    };
  else if (m.type === 'TopCategories')
    content = {
      ...rest(kept, 'currency', 'view', 'ownPeriod'),
      type: 'TopCategories',
      filter: savedFilter(withPeriod(m.filter, m.type)),
      side: m.side,
      groupBy: m.groupBy,
      limit: Number(m.limit),
      ...currency,
      ...(m.view === 'Pie' ? { view: m.view } : {}),
      ...own,
    };
  else if (m.type === 'MoneyFlow')
    content = {
      ...rest(kept, 'currency', 'ownPeriod'),
      type: 'MoneyFlow',
      filter: savedFilter(withPeriod(m.filter, m.type)),
      groupBy: m.groupBy === 'FoldersAndCategories' ? 'Folders' : m.groupBy,
      limit: Number(m.limit),
      ...currency,
      ...own,
    };
  else if (m.type === 'Ratio') {
    const { period, from, to } = withPeriod(m.filter, m.type);
    const named = (name: string) => (name.trim() ? { name: name.trim() } : {});
    content = {
      ...rest(kept, 'withoutPartSubjects', 'goal', 'period', 'from', 'to', 'currency', 'ownPeriod'),
      type: 'Ratio',
      part: { show: m.partShow, filter: savedFilter(sumFilter(m, 'part')), ...named(m.partName) },
      whole: { show: m.wholeShow, filter: savedFilter(m.wholeFilter), ...named(m.wholeName) },
      ...(m.withoutOwn ? { withoutPartSubjects: true } : {}),
      // The preview is drawn while the goal is typed.
      ...(m.goalKind && !goalProblem(m.goalPercent)
        ? { goal: { kind: m.goalKind, percent: Number(m.goalPercent) } }
        : {}),
      ...(period ? { period } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...currency,
      ...own,
    };
  } else if (m.type === 'Entries')
    content = {
      ...rest(kept, 'ownPeriod'),
      type: 'Entries',
      filter: savedFilter(m.filter),
      limit: Number(m.rows),
      // Without a period there is nothing of its own to keep.
      ...(m.filter.period || m.filter.from || m.filter.to ? own : {}),
    };
  else if (m.type === 'Unsorted') content = { type: 'Unsorted' };
  else if (m.type === 'UpcomingPayments')
    content = {
      ...kept,
      type: 'UpcomingPayments',
      subjects: m.subjects as readonly SubjectId[],
      folders: m.subjectFolders as readonly FolderId[],
      days: Number(m.days),
      limit: Number(m.rows),
    };
  else {
    const { currency: _old, ...others } = (kept ?? {}) as Extract<
      CardContent,
      { type: 'Balances' }
    >;
    content = {
      ...others,
      type: 'Balances',
      ...choice,
      ...(m.currency ? { currency: m.currency as AssetId } : {}),
    };
  }
  const { title: _title, ...others } = original ?? { width: 0, height: 0, content };
  const title = m.title.trim();
  return {
    ...others,
    ...(title ? { title } : {}),
    width: Number(m.width),
    height: Number(m.height),
    content,
  };
}
