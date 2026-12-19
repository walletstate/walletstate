import type { ApiError, AssetId } from '../../../api/generated';
import type { AmountAsset } from '../../../core/format/amount';
import type { ApiFailure } from '../../../core/http/api-failure';

export interface Money {
  readonly amount: string;
  readonly asset: AmountAsset;
}

/** An amount of an asset that has no price, so the figures do not count it. */
export interface Unpriced extends Money {
  readonly id: AssetId;
  /** The currencies whose figures lack it; null when none of the figures count it. */
  readonly missingIn: readonly AmountAsset[] | null;
}

export interface BalanceLine {
  readonly id: string;
  readonly name: string;
  readonly folder: boolean;
  readonly retired: boolean;
  /** The account's page; folders have none. */
  readonly link: readonly string[] | null;
  readonly balances: readonly Money[];
  /** What the balances are worth in the card's currency, when that adds something to them. */
  readonly value: Money | null;
}

/** What a card shows, decided from its settings and the wallet's data; the frame draws it. */
export type CardResult =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: ApiFailure<ApiError> | null }
  | { readonly kind: 'gone' }
  | { readonly kind: 'noCurrency' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'unknown' }
  | {
      readonly kind: 'figures';
      readonly figures: readonly Money[];
      readonly unpriced: readonly Unpriced[];
    }
  | { readonly kind: 'lines'; readonly lines: readonly BalanceLine[] };
