import type { WritableSignal } from '@angular/core';
import { type FieldTree, form, validate } from '@angular/forms/signals';

import type { AssetId, PriceBody, PriceView } from '../../api/generated';
import { checkAmount, toInput } from '../entries/decimal';
import { amountError } from '../entries/entry-form';
import { instantToLocal, localToInstant } from '../entries/entry-time';

/**
 * Which way the price is written: `forward` is `1 ASSET = … COUNTER` (the asset of the page is the base),
 * `inverse` is `1 COUNTER = … ASSET`.
 */
export type PriceDirection = 'forward' | 'inverse';

export interface PriceModel {
  counter: string;
  direction: PriceDirection;
  /** `2026-11-20T12:00` in the browser's zone. */
  at: string;
  /** What the person typed; a decimal comma is fine. */
  value: string;
}

export function blankPrice(counter: string, now: string, zone: string): PriceModel {
  return { counter, direction: 'forward', at: instantToLocal(now, zone), value: '' };
}

/** The model of a stored price seen from `asset`: the other asset is the counter, the stored direction is kept. */
export function modelOf(price: PriceView, asset: AssetId, zone: string): PriceModel {
  const forward = price.base === asset;
  return {
    counter: forward ? price.quote : price.base,
    direction: forward ? 'forward' : 'inverse',
    at: instantToLocal(price.at, zone),
    value: toInput(price.value),
  };
}

/** The request body: the direction decides which asset is the base and which the quote. */
export function priceBody(
  model: PriceModel,
  asset: AssetId,
  zone: string,
  original?: PriceView,
): PriceBody {
  const checked = checkAmount(model.value);
  const forward = model.direction === 'forward';
  const untouched = original && model.at === instantToLocal(original.at, zone);
  return {
    base: (forward ? asset : model.counter) as AssetId,
    quote: (forward ? model.counter : asset) as AssetId,
    at: untouched ? original.at : localToInstant(model.at, zone),
    value: checked.ok ? checked.value : model.value,
  };
}

export function priceForm(model: WritableSignal<PriceModel>): FieldTree<PriceModel> {
  return form(model, (p) => {
    validate(p.counter, ({ value }) =>
      value() === ''
        ? { kind: 'required', message: $localize`:@@price.counterRequired:Choose an asset.` }
        : null,
    );
    validate(p.at, ({ value }) =>
      value() === ''
        ? { kind: 'required', message: $localize`:@@price.dateRequired:Enter the date and time.` }
        : null,
    );
    validate(p.value, ({ value }) => {
      const message = amountError(value());
      return message ? { kind: 'amount', message } : null;
    });
  });
}
