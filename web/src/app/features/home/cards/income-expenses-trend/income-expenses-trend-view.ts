import type { AssetId, IncomeExpensesSeries, TrendShow } from '../../../../api/generated';
import { type UnpricedItem, flowUnpriced } from '../../../../core/analytics/unpriced';
import type { AmountAsset } from '../../../../core/format/amount';
import type { BarPoint } from '../../../../ui/chart/bar-chart';
import { sideWord } from '../income-expenses/income-expenses';
import { sidesOf } from './income-expenses-trend';

/** What the bars of «Витрати й доходи в часі» are drawn with: the points and what has no price on the shown sides. */
export interface FlowsChartView {
  readonly asset: AmountAsset;
  readonly points: readonly BarPoint[];
  readonly unpriced: readonly UnpricedItem[];
  readonly unpricedLabel: string;
}

export function flowsChartView(
  series: IncomeExpensesSeries,
  show: TrendShow,
  unitOf: (id: AssetId) => AmountAsset,
): FlowsChartView {
  return {
    asset: unitOf(series.asset),
    points: series.points,
    unpriced: flowUnpriced(series.points, unitOf, sidesOf(show), sideWord, true),
    unpricedLabel: $localize`:@@dash.unpriced:Not counted:`,
  };
}
