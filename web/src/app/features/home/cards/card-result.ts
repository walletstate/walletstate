import type { Params } from '@angular/router';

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

/** The period of a card with a filter, what else narrows it, and where its figures lead. */
export interface FilterHead {
  /** The name of the period: a preset's, or the dates of a range. */
  readonly period: string;
  /** The dates a preset covers. */
  readonly dates: string | null;
  /** The first values that narrow the card and how many more there are; null when nothing does. */
  readonly narrowing: string | null;
  /** «Аналітика» and «Операції» with the card's filter. */
  readonly analytics: Params;
  readonly entries: Params;
}

export interface FlowFigure {
  readonly amount: string;
  readonly was: string | null;
  /** The change in whole percent as it reads; null for the result, which has none. */
  readonly change: string | null;
  readonly positive: boolean;
  readonly negative: boolean;
}

/** Income, expenses and the result of one asset. */
export interface FlowGroup {
  readonly asset: AmountAsset;
  readonly income: FlowFigure;
  readonly expenses: FlowFigure;
  readonly result: FlowFigure;
}

export interface TopRow {
  readonly id: string;
  readonly name: string;
  readonly folder: boolean;
  readonly retired: boolean;
  readonly amount: string;
  readonly share: string;
  /** The length of the bar in percent. */
  readonly bar: number;
  /** The entries behind the sum; null where it would not be one list (a folder of over 50 categories). */
  readonly link: Params | null;
}

/** What did not fit the card's limit, as one row. */
export interface TopRest {
  readonly count: number;
  readonly folders: boolean;
  readonly amount: string;
  readonly share: string;
  readonly bar: number;
}

/** A row below zero (refunds above spending): named apart and without a share. */
export interface TopBelow {
  readonly id: string;
  readonly name: string;
  readonly amount: string;
}

export interface TopGroup {
  readonly asset: AmountAsset;
  /** All the rows of the asset, the ones below zero included. */
  readonly total: string;
  readonly rows: readonly TopRow[];
  readonly rest: TopRest | null;
  readonly below: readonly TopBelow[];
}

/** What a card shows, decided from its settings and the wallet's data; the frame draws it. */
export type CardResult =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: ApiFailure<ApiError> | null }
  | { readonly kind: 'gone' }
  /** A part of the card's filter no longer exists, so it can match nothing. */
  | { readonly kind: 'filterGone' }
  | { readonly kind: 'noCurrency' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'unknown' }
  | {
      readonly kind: 'figures';
      readonly figures: readonly Money[];
      readonly unpriced: readonly Unpriced[];
    }
  | { readonly kind: 'lines'; readonly lines: readonly BalanceLine[] }
  | {
      readonly kind: 'noSums';
      readonly head: FilterHead;
      readonly side: 'both' | 'Expenses' | 'Income';
    }
  | {
      readonly kind: 'flow';
      readonly head: FilterHead;
      /** The comparison was asked for and the period has no previous one. */
      readonly noPrevious: boolean;
      readonly groups: readonly FlowGroup[];
    }
  | {
      readonly kind: 'top';
      readonly head: FilterHead;
      readonly side: 'Expenses' | 'Income';
      readonly groups: readonly TopGroup[];
    };
