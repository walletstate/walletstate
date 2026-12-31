import type { AssetId, PriceSource, PriceView } from '../../api/generated';
import { atLeastOne, reciprocalAmount, roundAmount } from '../entries/decimal';
import { dateTimeOf } from '../entries/entry-time';
import { type AmountAsset, formatAmount } from '../format/amount';

/** The asset of a price: what is needed to name and write it. */
export interface PriceAsset extends AmountAsset {
  readonly id: AssetId;
}

/** How a price is shown: `1 UNIT = value COUNTER`, in the direction whose value is at least 1. */
export interface PriceLine {
  readonly unit: AssetId;
  readonly counter: AssetId;
  /** What one `unit` costs in `counter`, as a decimal string. */
  readonly value: string;
  /** Whether the stored price is shown the other way round. */
  readonly inverted: boolean;
}

/** A price is stored as entered; it is shown in the direction whose value is at least 1. */
export function priceLine(price: Pick<PriceView, 'base' | 'quote' | 'value'>): PriceLine {
  return atLeastOne(price.value)
    ? { unit: price.base, counter: price.quote, value: price.value, inverted: false }
    : {
        unit: price.quote,
        counter: price.base,
        value: reciprocalAmount(price.value),
        inverted: true,
      };
}

const NoBreakSpace = ' ';

/** `1 $ = 41,52 ₴`: the price with its digits, at most 8 decimal places. */
export function priceText(line: PriceLine, unit: AmountAsset, counter: AmountAsset): string {
  return `1${NoBreakSpace}${unit.symbol ?? unit.ticker} = ${formatAmount(roundAmount(line.value), counter).full}`;
}

/** `20.11.2026 12:00` in a zone. */
export function priceTime(instant: string, zone: string): string {
  return dateTimeOf(instant, zone).replace(',', '');
}

export function sourceLabel(source: PriceSource): string {
  switch (source) {
    case 'Market':
      return $localize`:@@price.source.Market:market`;
    case 'Manual':
      return $localize`:@@price.source.Manual:manual`;
    case 'Derived':
      return $localize`:@@price.source.Derived:from an exchange`;
  }
}
