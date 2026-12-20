import type { AssetId, SeriesStep } from '../../api/generated';
import { SeriesSteps } from './view-address';

export interface CurrencyOption {
  readonly id: AssetId;
  readonly label: string;
}

interface OfferedAsset {
  readonly asset: {
    readonly id: AssetId;
    readonly ticker: string;
    readonly symbol?: string | null;
    readonly isActive: boolean;
  };
}

/** The wallet's currencies to choose from: the active ones and the reporting one, even when it is retired. */
export function currencyOptions(
  assets: readonly OfferedAsset[],
  reporting: AssetId | null,
): readonly CurrencyOption[] {
  return assets
    .filter((w) => w.asset.isActive || w.asset.id === reporting)
    .map((w) => ({
      id: w.asset.id,
      label: w.asset.symbol ? `${w.asset.ticker}, ${w.asset.symbol}` : w.asset.ticker,
    }));
}

/** What a step is called in a list of steps: «Дні», «Місяці». */
export const stepNames: Readonly<Record<SeriesStep, string>> = {
  day: $localize`:@@analytics.step.day:Days`,
  week: $localize`:@@analytics.step.week:Weeks`,
  month: $localize`:@@analytics.step.month:Months`,
  quarter: $localize`:@@analytics.step.quarter:Quarters`,
  year: $localize`:@@analytics.step.year:Years`,
};

/** The steps to choose from: the chosen one (if any) among those that do not give too many points, in order. */
export function stepOptions(
  offered: readonly SeriesStep[],
  chosen: SeriesStep | null,
): readonly { readonly step: SeriesStep; readonly name: string }[] {
  return SeriesSteps.filter((s) => s === chosen || offered.includes(s)).map((step) => ({
    step,
    name: stepNames[step],
  }));
}
