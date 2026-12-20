import type { AssetId, NetWorthSeries } from '../../../../api/generated';
import { type UnpricedItem, pointUnpriced } from '../../../../core/analytics/unpriced';
import type { AmountAsset } from '../../../../core/format/amount';
import { shortDate } from '../../../../ui/chart/chart-text';
import type { LinePoint } from '../../../../ui/chart/line-chart';
import { type LineSummary, lineSummary } from '../../../../ui/chart/line-summary';

/** What the line of «Чиста вартість у часі» is drawn with: the points, the last value and what has no price. */
export interface NetWorthChartView {
  readonly asset: AmountAsset;
  readonly points: readonly LinePoint[];
  readonly opening: string | null;
  readonly summary: LineSummary | null;
  /** What has no price at the last point, and the text that says so with its date. */
  readonly unpriced: readonly UnpricedItem[];
  readonly unpricedLabel: string;
}

export function netWorthChartView(
  series: NetWorthSeries,
  unitOf: (id: AssetId) => AmountAsset,
): NetWorthChartView {
  const last = series.points.at(-1);
  const date = last ? shortDate(last.to) : '';
  return {
    asset: unitOf(series.asset),
    // A point that lacks something says so beside its dates; the last one's lack is also named under the line.
    points: series.points.map((p) => ({
      from: p.from,
      to: p.to,
      complete: p.complete,
      total: p.total,
      note:
        p.unconverted.length > 0 ? $localize`:@@dash.notAllCounted:not everything counted` : null,
    })),
    opening: series.opening?.total ?? null,
    summary: lineSummary(series),
    unpriced: pointUnpriced(last, unitOf),
    unpricedLabel: $localize`:@@analytics.unpricedOn:Not counted on ${date}:date::`,
  };
}
