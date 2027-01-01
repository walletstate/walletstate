import type { Params } from '@angular/router';

import type {
  AllocationGrouping,
  ApiError,
  AssetId,
  CardSide,
  IncomeExpensesSeries,
  NetWorthSeries,
  RatioGoal,
  SubjectId,
  TopView,
  TrendShow,
} from '../../../api/generated';
import type { OwnPriced } from '../../../core/analytics/own-priced';
import type { UnpricedItem } from '../../../core/analytics/unpriced';
import type { AmountTone } from '../../../core/entries/entry-shape';
import type { AmountAsset } from '../../../core/format/amount';
import type { ApiFailure } from '../../../core/http/api-failure';
import type { IconName } from '../../../ui/icon/icons';
import type { FlowFigures, FlowSideName } from './money-flow/figures';
import type { Split } from './allocation/split';
import type { NoPercent } from './ratio/figures';
import type { LevelGroup } from './two-levels/levels';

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
  /** «Аналітика» with the card's filter; null for a card that has no figures there to match. */
  readonly analytics: Params | null;
  /** «Операції» with the card's filter. */
  readonly entries: Params;
  /** Where «Аналітика» opens, when not the first tab. */
  readonly analyticsPath?: string;
  /** The figures are by market prices. */
  readonly market?: boolean;
}

/** The head of a chart card: as `FilterHead`, and a card whose figures «Операції» does not list has no link there. */
export type ChartHead = Omit<FilterHead, 'entries'> & { readonly entries: Params | null };

/** An entry as a row of «Операції»: its name, where it went and when, and what it did to the money. */
export interface EntryRow {
  readonly id: string;
  readonly title: string;
  readonly sub: string;
  readonly icon: IconName;
  /** The kind as a word, for a reader that does not see the icon; empty when the title is the kind. */
  readonly kind: string;
  readonly amounts: readonly {
    readonly amount: string;
    readonly asset: AmountAsset;
    readonly tone: AmountTone;
  }[];
}

/** A payment to record or to expect: what it is and when, and its amount, or why there is none. */
export interface PaymentRow {
  readonly key: string;
  readonly subject: SubjectId;
  readonly name: string;
  /** What it is: «купон», «нарахування», «завершення строку». */
  readonly what: string;
  /** Its date as it reads. */
  readonly date: string;
  /** For a payment to record: the days since its date, 0 for today; null for one ahead. */
  readonly ago: number | null;
  readonly amount: Money | null;
  /** What stands under the amount: a forecast, an amount that is not known. */
  readonly note: 'forecast' | 'unknown' | null;
}

/** The days a card of payments looks ahead, and what narrows it to some of the wallet's deposits and holdings. */
export interface PaymentsHead {
  readonly days: number;
  readonly narrowing: string | null;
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
  /** Set for folders with their categories, which are drawn as two rings instead of the rows. */
  readonly levels: TopLevels | null;
}

/** Folders and categories outside them with a sum above zero, and the categories of each. */
export interface TopLevels {
  readonly groups: readonly LevelGroup[];
  readonly sectors: string;
}

/** One of the two sums of a ratio. */
export interface RatioSum {
  readonly name: string;
  /** What narrows its filter, as the card names it; null when nothing does. */
  readonly narrowing: string | null;
  /** Null for a sum of only unpriced amounts, which has no figure to show. */
  readonly money: Money | null;
  /** «Аналітика» with its filter. */
  readonly query: Params;
}

/** What has no price in one of the sums, by its place: the first or the second. */
export interface RatioUnpriced {
  readonly sum: number;
  readonly label: string;
  readonly items: readonly UnpricedItem[];
}

/** What a card shows, decided from its settings and the wallet's data; the frame draws it. */
export type CardResult =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: ApiFailure<ApiError> | null }
  | { readonly kind: 'gone' }
  /** A part of the card's filter no longer exists, so it can match nothing. */
  | { readonly kind: 'filterGone' }
  | { readonly kind: 'noCurrency' }
  /** The card's currency is not one the wallet can see any more. */
  | { readonly kind: 'currencyGone' }
  /** A chart needs one currency and neither the card nor the wallet has one. */
  | { readonly kind: 'noChartCurrency' }
  /** The card's step would give too many points for its period. */
  | { readonly kind: 'stepTooSmall'; readonly step: string }
  /** A chart asked for: its period is known, its points are not yet. */
  | { readonly kind: 'chartLoading'; readonly head: ChartHead | null }
  /** The chart has no points: nothing is there yet, or its period has not started. */
  | { readonly kind: 'chartNothing'; readonly head: ChartHead; readonly started: boolean }
  | {
      readonly kind: 'netWorthChart';
      readonly head: ChartHead;
      readonly series: NetWorthSeries;
      readonly unitOf: (id: AssetId) => AmountAsset;
      readonly nameOf: (id: AssetId) => string;
    }
  | {
      readonly kind: 'flowsChart';
      readonly head: ChartHead;
      readonly series: IncomeExpensesSeries;
      readonly show: TrendShow;
      readonly unitOf: (id: AssetId) => AmountAsset;
    }
  | { readonly kind: 'empty' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'unsupported' }
  /** The wallet has no entries for the card's filter; without a head when it has none at all. */
  | { readonly kind: 'noEntries'; readonly head: FilterHead | null }
  | {
      readonly kind: 'entries';
      readonly head: FilterHead;
      readonly rows: readonly EntryRow[];
      readonly more: boolean;
    }
  | { readonly kind: 'sorted' }
  | { readonly kind: 'queue'; readonly count: number; readonly balances: readonly Money[] }
  /** None of the chosen subjects and folders of a card of payments exists any more. */
  | { readonly kind: 'subjectsGone' }
  | { readonly kind: 'noInstruments'; readonly chosen: boolean }
  | {
      readonly kind: 'nothingSoon';
      readonly head: PaymentsHead;
      /** The date of the next payment beyond the days, as it reads. */
      readonly next: string | null;
    }
  | {
      readonly kind: 'payments';
      readonly head: PaymentsHead;
      readonly dueCount: number;
      readonly due: readonly PaymentRow[];
      readonly ahead: readonly PaymentRow[];
      /** The payments the limit left out. */
      readonly rest: number;
    }
  | {
      readonly kind: 'figures';
      readonly figures: readonly Money[];
      readonly unpriced: readonly Unpriced[];
      readonly market: boolean;
      readonly ownPriced: readonly OwnPriced[];
    }
  | { readonly kind: 'lines'; readonly lines: readonly BalanceLine[] }
  | { readonly kind: 'noSplitCurrency' }
  | { readonly kind: 'nothingToSplit' }
  | {
      readonly kind: 'allocation';
      readonly split: Split;
      readonly asset: AmountAsset;
      readonly groupBy: AllocationGrouping;
      readonly market: boolean;
      readonly ownPriced: readonly OwnPriced[];
      readonly unpriced: readonly (Money & { readonly id: AssetId })[];
    }
  | {
      readonly kind: 'noSums';
      readonly head: FilterHead | ChartHead;
      readonly side: 'both' | 'Expenses' | 'Income';
    }
  | {
      readonly kind: 'flow';
      readonly head: FilterHead;
      /** The comparison was asked for and the period has no previous one. */
      readonly noPrevious: boolean;
      readonly groups: readonly FlowGroup[];
      /** What has no price in the card's currency. */
      readonly unpriced: readonly UnpricedItem[];
    }
  | {
      readonly kind: 'moneyFlow';
      readonly head: FilterHead;
      readonly figures: FlowFigures;
      /** The filter of «Операції» behind a row, by the row's id; a row without one has no link. */
      readonly links: ReadonlyMap<string, Params>;
      readonly asset: AmountAsset;
      readonly unpriced: readonly { readonly side: FlowSideName; readonly item: UnpricedItem }[];
    }
  | { readonly kind: 'chooseCurrency'; readonly head: FilterHead | ChartHead }
  | {
      readonly kind: 'ratio';
      readonly head: ChartHead;
      readonly sums: readonly [RatioSum, RatioSum];
      readonly percent: string | null;
      readonly value: number | null;
      readonly reason: NoPercent | null;
      readonly wholeShow: CardSide;
      readonly goal: RatioGoal | null;
      readonly state: 'met' | 'missed' | null;
      readonly partial: boolean;
      /** The expenses of the first sum's subjects that the second leaves out. */
      /** `subtracted`: the first sum surely has those expenses taken off already. */
      readonly leftOut: (Money & { readonly subtracted: boolean }) | null;
      readonly unpriced: readonly RatioUnpriced[];
    }
  | {
      readonly kind: 'top';
      readonly head: FilterHead;
      readonly side: 'Expenses' | 'Income';
      readonly view: TopView;
      readonly groups: readonly TopGroup[];
      /** What has no price in the card's currency. */
      readonly unpriced: readonly UnpricedItem[];
    };
