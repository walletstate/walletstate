import type { Card, CardContent } from '../../../api/generated';

/** The types a card can be given; `Unsupported` only stands for a stored card the server cannot read. */
export type CardType = Exclude<CardContent['type'], 'Unsupported'>;

/** Whether the server sent only a placeholder of the stored card. */
export const isPlaceholder = (card: Card): boolean => card.content.type === 'Unsupported';

/** The period of a new chart: it does not start nearly empty every January. */
export const ChartPeriod = 'last-12-months';

/** The widths of the grid of 12 columns a card may take. */
export const Widths = [3, 4, 6, 8, 12] as const;
export const MaxHeight = 6;
export const MaxCards = 40;
export const MaxCurrencies = 3;
/** The rows a «Топ категорій» card may show per asset. */
export const MinLimit = 3;
export const MaxLimit = 10;
/** The slices a ring may have beside «Решта»: more colours are not told apart. */
export const MaxSlices = 8;
/** The rows an «Операції» or «Найближчі виплати» card may show. */
export const MaxRows = 20;
export const DefaultRows = 5;
/** How many days ahead «Найближчі виплати» may look. */
export const PaymentDays = [30, 90, 180, 365] as const;
export const DefaultDays = 90;
/** At most this many accounts and this many folders in one card. */
export const MaxChosen = 50;

/** The card with the settings its editor handles: a card of a type this page does not know has none. */
export function typeOf(card: Card): string {
  return (card.content as { readonly type: string }).type;
}
