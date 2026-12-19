import type { Card, CardContent } from '../../../api/generated';

export type CardType = CardContent['type'];

/** The widths of the grid of 12 columns a card may take. */
export const Widths = [3, 4, 6, 8, 12] as const;
export const MaxHeight = 6;
export const MaxCards = 40;
export const MaxCurrencies = 3;
/** The rows a «Топ категорій» card may show per asset. */
export const MinLimit = 3;
export const MaxLimit = 10;
/** At most this many accounts and this many folders in one card. */
export const MaxChosen = 50;

/** The card with the settings its editor handles: a card of a type this page does not know has none. */
export function typeOf(card: Card): string {
  return (card.content as { readonly type: string }).type;
}
