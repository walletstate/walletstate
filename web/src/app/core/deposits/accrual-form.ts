import type { WritableSignal } from '@angular/core';
import { applyEach, type FieldTree, form, validate } from '@angular/forms/signals';

import type { AccrualBody, DepositTerms, SchedulePeriod } from '../../api/generated';
import { addAmounts, negateAmount, signOf, sumAmounts } from '../entries/decimal';
import { amountError } from '../entries/entry-form';
import { moneyOrZero } from './deposit-form';

/** What the record dialog edits: the gross, one amount per tax, and the description of the entry. */
export interface AccrualModel {
  gross: string;
  taxes: { amount: string }[];
  description: string;
}

/** An amount for an input: the decimal comma. */
const typed = (value: string): string => value.replace('.', ',');

/** The amount `rate` percent of `gross` is, rounded half up to `scale` places; null when `gross` is not a number. */
export function percentOf(gross: string, rate: string, scale: number): string | null {
  const g = /^(\d+)(?:\.(\d+))?$/.exec(gross);
  const r = /^(\d+)(?:\.(\d+))?$/.exec(rate);
  if (!g || !r) return null;
  const gFraction = g[2] ?? '';
  const rFraction = r[2] ?? '';
  const units = BigInt((g[1] ?? '0') + gFraction) * BigInt((r[1] ?? '0') + rFraction);
  // value = units / 10^(gFraction + rFraction) / 100
  const digits = gFraction.length + rFraction.length + 2;
  const drop = digits - scale;
  const scaled =
    drop > 0
      ? (units * 2n + 10n ** BigInt(drop)) / (2n * 10n ** BigInt(drop))
      : units * 10n ** BigInt(-drop);
  const text = scaled.toString().padStart(scale + 1, '0');
  const whole = text.slice(0, text.length - scale);
  const fraction = text.slice(text.length - scale);
  return scale > 0 ? `${whole}.${fraction}` : whole;
}

/** The record dialog starts from the computed amounts; a period without a rate starts empty. */
export function blankAccrual(
  period: SchedulePeriod,
  terms: DepositTerms,
  description: string,
): AccrualModel {
  return {
    gross: period.gross ? typed(period.gross) : '',
    taxes: terms.taxes.map((_, i) => ({ amount: typed(period.taxes?.[i] ?? '0') })),
    description,
  };
}

/** The taxes a gross amount carries by the given rates, as typed amounts; empty strings until the gross is a number. */
export function taxesFor(
  gross: string,
  terms: { readonly taxes: readonly { readonly rate: string }[] },
  scale: number,
): { amount: string }[] {
  const checked = moneyOrZero(gross);
  return terms.taxes.map((t) => ({
    amount: (checked && percentOf(checked, t.rate, scale)) || '',
  }));
}

/** Gross minus taxes, or null while an amount is missing or wrong. */
export function netOf(model: Pick<AccrualModel, 'gross' | 'taxes'>): string | null {
  const gross = moneyOrZero(model.gross);
  const taxes = model.taxes.map((t) => moneyOrZero(t.amount));
  if (gross === null || taxes.some((t) => t === null)) return null;
  return addAmounts(gross, negateAmount(sumAmounts(taxes as string[])));
}

export function accrualBody(model: AccrualModel, to: string): AccrualBody {
  return {
    to,
    gross: moneyOrZero(model.gross) ?? model.gross,
    taxes: model.taxes.map((t) => moneyOrZero(t.amount) ?? t.amount),
    description: model.description.trim() || null,
  };
}

export function accrualForm(model: WritableSignal<AccrualModel>): FieldTree<AccrualModel> {
  return form(model, (p) => {
    validate(p.gross, ({ value, valueOf }) => {
      const message = amountError(value());
      if (message) return { kind: 'amount', message };
      const net = netOf(valueOf(p));
      return net !== null && signOf(net) <= 0
        ? {
            kind: 'net',
            message: $localize`:@@deposit.grossBelowTaxes:The amount must exceed the taxes.`,
          }
        : null;
    });
    applyEach(p.taxes, (tax) => {
      validate(tax.amount, ({ value }) =>
        moneyOrZero(value()) === null
          ? {
              kind: 'amount',
              message: $localize`:@@deposit.taxAmount:Enter the amount, 0 or more.`,
            }
          : null,
      );
    });
  });
}
