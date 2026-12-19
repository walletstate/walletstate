import type { AccountId, AssetId, Card, CardContent, FolderId } from '../../api/generated';
import { kindOf } from './cards/card-kinds';
import { type CardType, typeOf } from './cards/card-model';
import { cardKinds } from './cards/card-kinds';

/** What the editor's controls hold: the settings of every type at once, so changing the type keeps the shared ones. */
export interface EditorModel {
  readonly type: CardType;
  readonly title: string;
  readonly width: string;
  readonly height: string;
  readonly accounts: readonly string[];
  readonly folders: readonly string[];
  readonly currencies: readonly string[];
  readonly currency: string;
}

/** The model of a card; a new one starts as `type` with the size of that type. */
export function editorModel(card: Card | null, type: CardType): EditorModel {
  const content = card?.content;
  const choice = {
    accounts: content?.accounts ?? [],
    folders: content?.folders ?? [],
  };
  const known = card && kindOf(card) ? (typeOf(card) as CardType) : type;
  const kind = cardKinds[known];
  return {
    type: known,
    title: card?.title ?? '',
    width: String(card?.width ?? kind.width),
    height: String(card?.height ?? kind.height),
    ...choice,
    currencies: content?.type === 'NetWorth' ? content.currencies : [],
    currency: content?.type === 'Balances' ? (content.currency ?? '') : '',
  };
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
