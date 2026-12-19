import type {
  AccountId,
  AssetId,
  Card,
  CardContent,
  CardGrouping,
  CardSide,
  Comparison,
  FolderId,
  SubjectId,
} from '../../api/generated';
import { type LedgerFilter, emptyLedgerFilter } from '../../core/ledger-filter/ledger-filter';
import { cardKinds, kindOf } from './cards/card-kinds';
import { DefaultDays, DefaultRows } from './cards/card-model';
import { type CardType, typeOf } from './cards/card-model';
import { newFilter, readFilter, savedFilter } from './cards/filter';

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
  readonly filter: LedgerFilter;
  /** The period of the filter is the default of a card of sums, not a choice: a card that needs none drops it. */
  readonly periodAdded: boolean;
  /** `Previous` or `None`. */
  readonly compare: string;
  readonly side: CardSide;
  readonly groupBy: CardGrouping;
  /** 3 to 10. */
  readonly limit: string;
  /** The rows of «Операції» and «Найближчі виплати»: 3 to 20. */
  readonly rows: string;
  /** The days ahead of «Найближчі виплати»: 30, 90, 180 or 365. */
  readonly days: string;
  /** The deposits and holdings of «Найближчі виплати», and the folders of subjects. */
  readonly subjects: readonly string[];
  readonly subjectFolders: readonly string[];
  /** The saved filter could not be read, and the model holds this month instead. */
  readonly unreadable: boolean;
}

/** The types whose card saves a ledger filter. */
export const hasFilter = (type: CardType): boolean =>
  type === 'IncomeExpenses' || type === 'TopCategories' || type === 'Entries';

/** The types whose sums are asked for a period: «Аналітика» reads an address without one as this month. */
export const requiresPeriod = (type: CardType): boolean =>
  type === 'IncomeExpenses' || type === 'TopCategories';

/** The types that choose accounts and folders of accounts. */
const hasAccounts = (type: CardType): boolean => type === 'NetWorth' || type === 'Balances';

/** The model of a card; a new one starts as `type` with the size and settings of that type. */
export function editorModel(card: Card | null, type: CardType): EditorModel {
  const known = card && kindOf(card) ? (typeOf(card) as CardType) : type;
  const kind = cardKinds[known];
  const content = card ? card.content : kind.start();
  const read = 'filter' in content ? readFilter(content.filter) : null;
  return {
    type: known,
    title: card?.title ?? '',
    width: String(card?.width ?? kind.width),
    height: String(card?.height ?? kind.height),
    accounts: 'accounts' in content ? content.accounts : [],
    folders: content.type === 'NetWorth' || content.type === 'Balances' ? content.folders : [],
    currencies: content.type === 'NetWorth' ? content.currencies : [],
    currency: content.type === 'Balances' ? (content.currency ?? '') : '',
    filter: read ?? newFilter,
    periodAdded: card === null || !('filter' in content),
    compare: content.type === 'IncomeExpenses' ? content.compare : 'Previous',
    side: content.type === 'TopCategories' ? content.side : 'Expenses',
    groupBy: content.type === 'TopCategories' ? content.groupBy : 'Categories',
    limit: String(content.type === 'TopCategories' ? content.limit : DefaultRows),
    rows: String(
      content.type === 'Entries' || content.type === 'UpcomingPayments'
        ? content.limit
        : DefaultRows,
    ),
    days: String(content.type === 'UpcomingPayments' ? content.days : DefaultDays),
    subjects: content.type === 'UpcomingPayments' ? content.subjects : [],
    subjectFolders: content.type === 'UpcomingPayments' ? content.folders : [],
    unreadable: 'filter' in content && read === null,
  };
}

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
): EditorModel {
  const next = { ...m, ...sharedAccounts(m, isAccountFolder), type };
  if (requiresPeriod(type)) {
    const filter = withPeriod(next.filter);
    return { ...next, filter, periodAdded: next.periodAdded || filter !== next.filter };
  }
  return hasFilter(type) && next.periodAdded
    ? { ...next, filter: { ...next.filter, period: null }, periodAdded: false }
    : next;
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

/** A filter without a period means this month, as on «Аналітика». */
const withPeriod = (filter: LedgerFilter): LedgerFilter =>
  filter.period || filter.from || filter.to ? filter : { ...filter, period: 'this-month' };

/** The model with the filter the panel reports: «Скинути» hands over the empty one, which a card of sums replaces by this month. */
export function withFilter(m: EditorModel, filter: LedgerFilter): EditorModel {
  if (filter === emptyLedgerFilter && requiresPeriod(m.type))
    return { ...m, filter: newFilter, periodAdded: true };
  const samePeriod =
    filter.period === m.filter.period && filter.from === m.filter.from && filter.to === m.filter.to;
  return { ...m, filter, periodAdded: m.periodAdded && samePeriod };
}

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
  let content: CardContent;
  if (m.type === 'NetWorth')
    content = {
      ...kept,
      type: 'NetWorth',
      ...choice,
      currencies: m.currencies as readonly AssetId[],
    };
  else if (m.type === 'IncomeExpenses')
    content = {
      ...kept,
      type: 'IncomeExpenses',
      filter: savedFilter(withPeriod(m.filter)),
      compare: m.compare as Comparison,
    };
  else if (m.type === 'TopCategories')
    content = {
      ...kept,
      type: 'TopCategories',
      filter: savedFilter(withPeriod(m.filter)),
      side: m.side,
      groupBy: m.groupBy,
      limit: Number(m.limit),
    };
  else if (m.type === 'Entries')
    content = { ...kept, type: 'Entries', filter: savedFilter(m.filter), limit: Number(m.rows) };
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
    const { currency: _old, ...rest } = (kept ?? {}) as Extract<CardContent, { type: 'Balances' }>;
    content = {
      ...rest,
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
