import type { WritableSignal } from '@angular/core';
import { applyEach, type FieldTree, form, validate } from '@angular/forms/signals';

import type { AssetId, Distributions, DistributionsBody, Frequency } from '../../api/generated';
import { amountText, sent } from '../bonds/bond-form';
import { shiftMonths } from '../format/months';
import { frequencies } from './frequency';

/** Payments one set of distributions can have; the server's limit. */
export const MaxPayments = 600;

export interface PaymentModel {
  /** An ISO date, or empty when the record date is not known. */
  recordDate: string;
  payDate: string;
  /** What the person typed; a decimal comma is fine. */
  amount: string;
  asset: string;
}

/** The distributions dialog's form. Rows are kept newest first, as shown; the body keeps the same order. */
export interface DistributionsModel {
  frequency: Frequency;
  payments: PaymentModel[];
}

export const blankDistributions = (): DistributionsModel => ({
  frequency: 'Monthly',
  payments: [],
});

const typed = (value: string): string => value.replace('.', ',');

/** The payments, newest pay date first. */
export function newestFirst<T extends { payDate: string }>(payments: readonly T[]): T[] {
  return [...payments].sort((a, b) => b.payDate.localeCompare(a.payDate));
}

export function modelOfDistributions(d: Distributions): DistributionsModel {
  return {
    frequency: d.frequency,
    payments: newestFirst(d.payments).map((p) => ({
      recordDate: p.recordDate ?? '',
      payDate: p.payDate,
      amount: typed(p.amount),
      asset: p.asset,
    })),
  };
}

export function distributionsBody(m: DistributionsModel): DistributionsBody {
  return {
    frequency: m.frequency,
    payments: m.payments.map((p) => ({
      recordDate: p.recordDate === '' ? null : p.recordDate,
      payDate: p.payDate,
      amount: sent(p.amount),
      asset: p.asset as AssetId,
    })),
  };
}

/**
 * The row «Нова виплата» adds: the pay date one step of the frequency after the latest pay date (the day kept or cut
 * to the month's last, counted from that date), the latest payment's amount and asset, and no record date. An
 * irregular fund has no step, and a fund without payments has nothing to copy: the date is then left empty and the
 * asset is `fallbackAsset`.
 */
export function nextPayment(
  payments: readonly PaymentModel[],
  frequency: Frequency,
  fallbackAsset: string,
): PaymentModel {
  const latest = payments
    .filter((p) => p.payDate !== '')
    .reduce<PaymentModel | undefined>(
      (best, p) => (!best || p.payDate > best.payDate ? p : best),
      undefined,
    );
  const step = frequencies.find((f) => f.value === frequency)?.months ?? 0;
  const from = latest ?? payments[0];
  return {
    recordDate: '',
    payDate: latest && step > 0 ? shiftMonths(latest.payDate, step) : '',
    amount: from?.amount ?? '',
    asset: from?.asset || fallbackAsset,
  };
}

/** The form's checks: the rules the server applies, so most mistakes show before saving. `scale` is a payment asset's. */
export function distributionsForm(
  model: WritableSignal<DistributionsModel>,
  scale: (asset: string) => number,
): FieldTree<DistributionsModel> {
  const dateRequired = () => $localize`:@@distribution.dateRequired:Enter the date.`;
  return form(model, (p) => {
    validate(p.payments, ({ value }) =>
      value().length > MaxPayments
        ? {
            kind: 'maxLength',
            message: $localize`:@@distribution.paymentsMax:At most ${MaxPayments}:max: payments.`,
          }
        : null,
    );
    applyEach(p.payments, (row) => {
      validate(row.payDate, ({ value, valueOf }) => {
        if (value() === '') return { kind: 'required', message: dateRequired() };
        return valueOf(p.payments).filter((r) => r.payDate === value()).length > 1
          ? {
              kind: 'unique',
              message: $localize`:@@distribution.dateTaken:There is already a payment on this date.`,
            }
          : null;
      });
      validate(row.recordDate, ({ value, valueOf }) => {
        const pay = valueOf(row.payDate);
        return value() !== '' && pay !== '' && value() > pay
          ? {
              kind: 'range',
              message: $localize`:@@distribution.recordAfterPay:The record date cannot be after the payment date.`,
            }
          : null;
      });
      validate(row.amount, ({ value, valueOf }) => {
        const message = amountText(value(), scale(valueOf(row.asset)), true);
        return message ? { kind: 'amount', message } : null;
      });
      validate(row.asset, ({ value }) =>
        value() === ''
          ? {
              kind: 'required',
              message: $localize`:@@distribution.assetRequired:Choose an asset.`,
            }
          : null,
      );
    });
  });
}
