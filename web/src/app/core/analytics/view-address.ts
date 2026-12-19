import type { AssetId, SeriesStep } from '../../api/generated';
import { isLedgerId } from '../ledger-filter/ledger-filter';

/** The currency of the screen: the reporting one (nothing in the address), each asset on its own (`in=own`), or an asset. */
export type CurrencyChoice =
  | { readonly kind: 'default' }
  | { readonly kind: 'own' }
  | { readonly kind: 'asset'; readonly asset: AssetId };

export const currencyDefault: CurrencyChoice = { kind: 'default' };
export const currencyOwn: CurrencyChoice = { kind: 'own' };

export const SeriesSteps: readonly SeriesStep[] = ['day', 'week', 'month', 'quarter', 'year'];

/** The parameters of the currency and the step in the screen's address; `null` removes one from it. */
export interface ViewAddress {
  readonly in: string | null;
  readonly step: string | null;
}

export const ViewParams = ['in', 'step'] as const;

/** Anything that gives all the values of a query parameter (Angular's `ParamMap`). */
export interface ParamValues {
  getAll(name: string): readonly string[];
}

export interface ParsedView {
  readonly currency: CurrencyChoice;
  /** `null` is the step the server picks. */
  readonly step: SeriesStep | null;
  /** The address held a value that is no valid one; it is dropped from it. */
  readonly invalid: boolean;
}

/** The currency and the step of an address; a repeated or unknown value is dropped as a whole. */
export function parseView(params: ParamValues): ParsedView {
  const [currency, ...moreCurrency] = params.getAll('in');
  const [step, ...moreStep] = params.getAll('step');
  let invalid = false;
  let choice: CurrencyChoice = currencyDefault;
  if (currency !== undefined) {
    if (moreCurrency.length === 0 && currency === 'own') choice = currencyOwn;
    else if (moreCurrency.length === 0 && isLedgerId(currency))
      choice = { kind: 'asset', asset: currency as AssetId };
    else invalid = true;
  }
  let picked: SeriesStep | null = null;
  if (step !== undefined) {
    if (moreStep.length === 0 && (SeriesSteps as readonly string[]).includes(step))
      picked = step as SeriesStep;
    else invalid = true;
  }
  return { currency: choice, step: picked, invalid };
}

/** The currency and the step as the address holds them. */
export function viewParams(currency: CurrencyChoice, step: SeriesStep | null): ViewAddress {
  return {
    in: currency.kind === 'own' ? 'own' : currency.kind === 'asset' ? currency.asset : null,
    step,
  };
}

/**
 * The asset the sums are converted into, or `null` for each asset on its own: the chosen one, else the reporting
 * currency; without both, each on its own.
 */
export function currencyOf(choice: CurrencyChoice, reporting: AssetId | null): AssetId | null {
  if (choice.kind === 'asset') return choice.asset;
  if (choice.kind === 'default') return reporting;
  return null;
}
