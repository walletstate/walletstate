import type { AssetId, NetWorthSeries } from '../../../../api/generated';
import { type OwnPriced, ownPricedItems } from '../../../../core/analytics/own-priced';
import { type UnpricedItem, pointUnpriced } from '../../../../core/analytics/unpriced';
import type { AmountAsset } from '../../../../core/format/amount';
import { shortDate } from '../../../../ui/chart/chart-text';
import type { LinePoint } from '../../../../ui/chart/line-chart';
import { type LineSummary, lineSummary } from '../../../../ui/chart/line-summary';

/** What the line of «Чиста вартість у часі» is drawn with: the points, the last value and what the figures lack. */
export interface NetWorthChartView {
  readonly asset: AmountAsset;
  readonly points: readonly LinePoint[];
  readonly opening: string | null;
  readonly summary: LineSummary | null;
  /** The assets of the last point valued by own prices, and the text that says so with its date. */
  readonly ownPriced: readonly OwnPriced[];
  readonly ownPricedLabel: string;
  /** What has no price at the last point, and the text that says so with its date. */
  readonly unpriced: readonly UnpricedItem[];
  readonly unpricedLabel: string;
}

export function netWorthChartView(
  series: NetWorthSeries,
  unitOf: (id: AssetId) => AmountAsset,
  nameOf: (id: AssetId) => string,
): NetWorthChartView {
  const last = series.points.at(-1);
  const date = last ? shortDate(last.to) : '';
  return {
    asset: unitOf(series.asset),
    // A point with own prices or a lack says so beside its dates; the last one's are also named under the line.
    points: series.points.map((p) => ({
      from: p.from,
      to: p.to,
      complete: p.complete,
      total: p.total,
      notes: [
        ...(p.ownPriced.length > 0 ? [$localize`:@@dash.hasOwnPrices:has own prices`] : []),
        ...(p.unconverted.length > 0
          ? [$localize`:@@dash.notAllCounted:not everything counted`]
          : []),
      ],
    })),
    opening: series.opening?.total ?? null,
    summary: lineSummary(series),
    ownPriced: ownPricedItems(last?.ownPriced ?? [], nameOf),
    ownPricedLabel: $localize`:@@analytics.ownPricedOn:By own prices on ${date}:date::`,
    unpriced: pointUnpriced(last, unitOf),
    unpricedLabel: $localize`:@@analytics.unpricedOn:Not counted on ${date}:date::`,
  };
}
