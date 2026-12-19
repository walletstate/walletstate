import type {
  AccountId,
  AssetId,
  Card,
  CardContent,
  CardGrouping,
  CardSide,
  Comparison,
  FolderId,
} from '../../api/generated';
import { type LedgerFilter, emptyLedgerFilter } from '../../core/ledger-filter/ledger-filter';
import { cardKinds, kindOf } from './cards/card-kinds';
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
  /** `Previous` or `None`. */
  readonly compare: string;
  readonly side: CardSide;
  readonly groupBy: CardGrouping;
  /** 3 to 10. */
  readonly limit: string;
  /** The saved filter could not be read, and the model holds this month instead. */
  readonly unreadable: boolean;
}

/** The types whose card saves a ledger filter. */
export const hasFilter = (type: CardType): boolean =>
  type === 'IncomeExpenses' || type === 'TopCategories';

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
    folders: 'folders' in content ? content.folders : [],
    currencies: content.type === 'NetWorth' ? content.currencies : [],
    currency: content.type === 'Balances' ? (content.currency ?? '') : '',
    filter: read ?? newFilter,
    compare: content.type === 'IncomeExpenses' ? content.compare : 'Previous',
    side: content.type === 'TopCategories' ? content.side : 'Expenses',
    groupBy: content.type === 'TopCategories' ? content.groupBy : 'Categories',
    limit: String(content.type === 'TopCategories' ? content.limit : 5),
    unreadable: 'filter' in content && read === null,
  };
}

/**
 * The model after the type changed. The title and size stay; between two types with a filter the whole filter stays,
 * otherwise the chosen accounts and folders of accounts go from the one to the other. A folder the wallet does not
 * know counts as a folder of accounts, so it is kept and the next type says it is gone instead of showing everything.
 */
export function switchType(
  m: EditorModel,
  type: CardType,
  isAccountFolder: (id: string) => boolean,
): EditorModel {
  if (hasFilter(m.type) === hasFilter(type)) return { ...m, type };
  if (hasFilter(type))
    return {
      ...m,
      type,
      filter: {
        ...m.filter,
        accounts: m.accounts,
        folders: [...m.filter.folders.filter((id) => !isAccountFolder(id)), ...m.folders],
      },
    };
  return {
    ...m,
    type,
    accounts: m.filter.accounts,
    folders: m.filter.folders.filter(isAccountFolder),
  };
}

/** A filter without a period means this month, as on «Аналітика». */
const withPeriod = (filter: LedgerFilter): LedgerFilter =>
  filter.period || filter.from || filter.to ? filter : { ...filter, period: 'this-month' };

/** The filter the panel reports: «Скинути» hands over the empty one and returns to this month. */
export const panelFilter = (filter: LedgerFilter): LedgerFilter =>
  filter === emptyLedgerFilter ? newFilter : filter;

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
