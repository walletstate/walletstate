import type { Card, CardContent } from '../../../api/generated';
import type { IconName } from '../../../ui/icon/icons';
import type { CardData, ValuationKey } from '../card-data';
import { balancesKeys, presentBalances } from './balances/balances';
import type { CardResult } from './card-result';
import type { CardType } from './card-model';
import { netWorthKeys, presentNetWorth } from './net-worth/net-worth';

/** What the page knows about a type of card: how it is named, drawn and started. */
export interface CardKind {
  readonly type: CardType;
  readonly name: string;
  readonly summary: string;
  readonly icon: IconName;
  /** The size of a new card. */
  readonly width: number;
  readonly height: number;
  readonly start: () => CardContent;
  /** The valuations the card reads, asked for once the card is on the screen. */
  readonly needs: (content: CardContent) => readonly ValuationKey[];
  readonly present: (content: CardContent, data: CardData) => CardResult;
}

function kind<T extends CardType>(
  def: Omit<CardKind, 'needs' | 'present' | 'start'> & { readonly type: T } & {
    readonly start: () => Extract<CardContent, { type: T }>;
    readonly needs: (content: Extract<CardContent, { type: T }>) => readonly ValuationKey[];
    readonly present: (content: Extract<CardContent, { type: T }>, data: CardData) => CardResult;
  },
): CardKind {
  const is = (c: CardContent): c is Extract<CardContent, { type: T }> => c.type === def.type;
  return {
    ...def,
    needs: (c) => (is(c) ? def.needs(c) : []),
    present: (c, data) => (is(c) ? def.present(c, data) : { kind: 'unknown' }),
  };
}

/** Every type the server has: a new one without an entry here does not compile. */
export const cardKinds: Record<CardType, CardKind> = {
  NetWorth: kind({
    type: 'NetWorth',
    name: $localize`:@@dash.type.netWorth:Net worth`,
    summary: $localize`:@@dash.type.netWorthText:The sum of accounts in one or more currencies`,
    icon: 'coin',
    width: 4,
    height: 2,
    start: () => ({ type: 'NetWorth', accounts: [], folders: [], currencies: [] }),
    needs: netWorthKeys,
    present: presentNetWorth,
  }),
  Balances: kind({
    type: 'Balances',
    name: $localize`:@@dash.type.balances:Balances`,
    summary: $localize`:@@dash.type.balancesText:A line per folder or account`,
    icon: 'wallet',
    width: 4,
    height: 3,
    start: () => ({ type: 'Balances', accounts: [], folders: [] }),
    needs: balancesKeys,
    present: presentBalances,
  }),
};

export const cardTypes = Object.keys(cardKinds) as readonly CardType[];

/** The kind of a card, or undefined for a type this page does not know (a newer server's). */
export function kindOf(card: Card): CardKind | undefined {
  const type = (card.content as { readonly type: string }).type;
  return Object.hasOwn(cardKinds, type) ? cardKinds[type as CardType] : undefined;
}

/** What a card is called: its title, else its type's name. */
export function cardName(card: Card): string {
  const title = card.title?.trim();
  return title || kindOf(card)?.name || $localize`:@@dash.unknownCard:Card of a new type`;
}
