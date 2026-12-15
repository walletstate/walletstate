import type { WritableSignal } from '@angular/core';
import { applyEach, type FieldTree, form, validate } from '@angular/forms/signals';

import type {
  AccountId,
  HoldingPayment,
  HoldingSettings,
  HoldingSettingsBody,
  PaymentBody,
  PaymentPart,
} from '../../api/generated';
import { percentOf } from '../deposits/accrual-form';
import {
  MaxTaxName,
  type TaxModel,
  moneyOrZero,
  normalizePercent,
  percentInput,
  taxRateError,
} from '../deposits/deposit-form';
import { addAmounts, checkAmount, negateAmount, signOf, sumAmounts } from '../entries/decimal';
import { amountError } from '../entries/entry-form';

/** One payout rule row: the account holding the units and where its payments go; empty is «той самий рахунок». */
export interface PayoutRow {
  account: string;
  payoutAccount: string;
}

/** The payout settings dialog's form: where each holding account is paid, the income category and the taxes withheld. */
export interface PayoutModel {
  payouts: PayoutRow[];
  incomeAccount: string;
  taxes: TaxModel[];
}

export const blankPayout = (): PayoutModel => ({ payouts: [], incomeAccount: '', taxes: [] });

/** The most rules a holding can have. */
export const MaxPayouts = 50;

const taxRows = (taxes: HoldingSettings['taxes']): TaxModel[] =>
  taxes.map((t) => ({ name: t.name, rate: percentInput(t.rate), account: t.account }));

/**
 * The rows of stored rules, then a row for each account in `holders` (the accounts holding the security now) that has
 * none. A rule paying to the account itself reads as the default.
 */
export function payoutRows(
  rules: readonly { account: string; payoutAccount: string }[],
  holders: readonly string[] = [],
): PayoutRow[] {
  const rows = rules.map((r) => ({
    account: r.account,
    payoutAccount: r.payoutAccount === r.account ? '' : r.payoutAccount,
  }));
  const known = new Set(rules.map((r) => r.account));
  return [
    ...rows,
    ...holders.filter((a) => !known.has(a)).map((account) => ({ account, payoutAccount: '' })),
  ];
}

/** The form of stored settings; `holders` adds rows for the accounts that hold the security without a rule. */
export function modelOfSettings(s: HoldingSettings, holders: readonly string[] = []): PayoutModel {
  return {
    payouts: payoutRows(s.payouts, holders),
    incomeAccount: s.incomeAccount,
    taxes: taxRows(s.taxes),
  };
}

/** Whether a row is sent: only the rows with a payout account other than the default are. */
const sent = (r: PayoutRow): boolean =>
  r.account !== '' && r.payoutAccount !== '' && r.payoutAccount !== r.account;

/** The positions in the form of the rows `settingsBody` sends, in order: the server reports `payouts[i]` by the sent ones. */
export const sentPayouts = (m: PayoutModel): number[] =>
  m.payouts.flatMap((r, i) => (sent(r) ? [i] : []));

export function settingsBody(m: PayoutModel): HoldingSettingsBody {
  return {
    payouts: m.payouts.filter(sent).map((r) => ({
      account: r.account as AccountId,
      payoutAccount: r.payoutAccount as AccountId,
    })),
    incomeAccount: m.incomeAccount as AccountId,
    taxes: m.taxes.map((t) => ({
      name: t.name.trim(),
      rate: normalizePercent(t.rate) ?? t.rate,
      account: t.account as AccountId,
    })),
  };
}

const chooseAccount = () => $localize`:@@holding.accountRequired:Choose an account.`;
const chooseCategory = () => $localize`:@@holding.categoryRequired:Choose a category.`;
const payoutNeeded = () =>
  $localize`:@@holding.payoutNeeded:This account cannot receive the payments: choose a payout account.`;

/** The form's checks: the rules the server applies, so most mistakes show before saving. */
export function payoutForm(
  model: WritableSignal<PayoutModel>,
  /** Whether the holding account cannot be paid to itself, so its row needs a payout account. */
  needsPayout: (account: string) => boolean = () => false,
): FieldTree<PayoutModel> {
  return form(model, (p) => {
    applyEach(p.payouts, (row) => {
      validate(row.account, ({ value, valueOf }) => {
        if (value() === '') return { kind: 'required', message: chooseAccount() };
        return valueOf(p.payouts).filter((r) => r.account === value()).length > 1
          ? {
              kind: 'unique',
              message: $localize`:@@holding.payoutAccountTwice:This account has two rows.`,
            }
          : null;
      });
      validate(row.payoutAccount, ({ value, valueOf }) =>
        value() === '' && needsPayout(valueOf(row.account))
          ? { kind: 'required', message: payoutNeeded() }
          : null,
      );
    });
    validate(p.incomeAccount, ({ value }) =>
      value() === '' ? { kind: 'required', message: chooseCategory() } : null,
    );
    applyEach(p.taxes, (tax) => {
      validate(tax.name, ({ value, valueOf }) => {
        const name = value().trim();
        if (name === '')
          return {
            kind: 'required',
            message: $localize`:@@holding.taxNameRequired:Enter a name.`,
          };
        if (name.length > MaxTaxName)
          return {
            kind: 'maxLength',
            message: $localize`:@@holding.taxNameLong:At most ${MaxTaxName}:max: characters.`,
          };
        const same =
          valueOf(p.taxes).filter((t) => t.name.trim().toLowerCase() === name.toLowerCase())
            .length > 1;
        return same
          ? {
              kind: 'unique',
              message: $localize`:@@holding.taxNameTaken:Two taxes have this name.`,
            }
          : null;
      });
      validate(tax.rate, ({ value }) => {
        const message = taxRateError(value());
        return message ? { kind: 'rate', message } : null;
      });
      validate(tax.account, ({ value }) =>
        value() === '' ? { kind: 'required', message: chooseCategory() } : null,
      );
    });
  });
}

const typed = (value: string): string => value.replace('.', ',');

/**
 * What the record dialog edits: the gross, one amount per tax and the description of the entry, and for a
 * distribution or a dividend the reinvestment (`reinvest` on, the units bought, their cost and the account they go to).
 */
export interface HoldingRecordModel {
  gross: string;
  taxes: { amount: string }[];
  description: string;
  reinvest: boolean;
  units: string;
  /** Empty means the whole net amount. */
  cost: string;
  account: string;
}

/** Whether a payment can be reinvested. */
export const canReinvest = (payment: Pick<HoldingPayment, 'type'>): boolean =>
  payment.type === 'Distribution' || payment.type === 'Dividend';

/** The record dialog starts from the computed amounts of a part; a redemption has no taxes. */
export function blankPayment(
  payment: Pick<HoldingPayment, 'type'>,
  part: Pick<PaymentPart, 'gross' | 'taxes'>,
  settings: Pick<HoldingSettings, 'taxes'>,
  description: string,
): HoldingRecordModel {
  return {
    gross: typed(part.gross),
    taxes:
      payment.type === 'Redemption'
        ? []
        : settings.taxes.map((_, i) => ({ amount: typed(part.taxes[i] ?? '0') })),
    description,
    reinvest: false,
    units: '',
    cost: '',
    account: '',
  };
}

/** The taxes a gross amount carries by the settings' rates, as typed amounts; empty strings until the gross is a number. */
export function taxesForGross(
  gross: string,
  settings: Pick<HoldingSettings, 'taxes'>,
  scale: number,
): { amount: string }[] {
  const checked = moneyOrZero(gross);
  return settings.taxes.map((t) => ({
    amount: (checked && percentOf(checked, t.rate, scale)) || '',
  }));
}

/** Gross minus taxes, or null while an amount is missing or wrong. */
export function netOfRecord(model: Pick<HoldingRecordModel, 'gross' | 'taxes'>): string | null {
  const gross = moneyOrZero(model.gross);
  const taxes = model.taxes.map((t) => moneyOrZero(t.amount));
  if (gross === null || taxes.some((t) => t === null)) return null;
  return addAmounts(gross, negateAmount(sumAmounts(taxes as string[])));
}

/** The cost of a reinvestment: the typed one, else the whole net; null while it is not a number. */
export function costOf(model: HoldingRecordModel): string | null {
  if (model.cost.trim() === '') return netOfRecord(model);
  const r = checkAmount(model.cost);
  return r.ok ? r.value : null;
}

/** `cost / units` rounded half up to `scale` places, or null when either is not a number or units are zero. */
export function pricePerUnit(cost: string, units: string, scale: number): string | null {
  const c = /^(\d+)(?:\.(\d+))?$/.exec(cost);
  const u = /^(\d+)(?:\.(\d+))?$/.exec(units);
  if (!c || !u) return null;
  const cFraction = c[2] ?? '';
  const uFraction = u[2] ?? '';
  const numerator = BigInt((c[1] ?? '0') + cFraction) * 10n ** BigInt(uFraction.length + scale);
  const denominator = BigInt((u[1] ?? '0') + uFraction) * 10n ** BigInt(cFraction.length);
  if (denominator === 0n) return null;
  const scaled = (2n * numerator + denominator) / (2n * denominator);
  const text = scaled.toString().padStart(scale + 1, '0');
  const whole = text.slice(0, text.length - scale);
  return scale > 0 ? `${whole}.${text.slice(text.length - scale)}` : whole;
}

const places = (value: string): number => value.split('.')[1]?.length ?? 0;

/** Compares two decimal strings: negative, 0 or positive. */
const compare = (a: string, b: string): number => signOf(addAmounts(a, negateAmount(b)));

/** The record form's checks. `unitScale` and `costScale` are the held asset's and the payment asset's decimal places. */
export function recordForm(
  model: WritableSignal<HoldingRecordModel>,
  unitScale: number,
  costScale: number,
): FieldTree<HoldingRecordModel> {
  return form(model, (p) => {
    validate(p.gross, ({ value, valueOf }) => {
      const message = amountError(value());
      if (message) return { kind: 'amount', message };
      const net = netOfRecord(valueOf(p));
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
    validate(p.units, ({ value, valueOf }) => {
      if (!valueOf(p.reinvest)) return null;
      if (value().trim() === '')
        return { kind: 'required', message: $localize`:@@holding.unitsRequired:Enter the units.` };
      const r = checkAmount(value());
      if (!r.ok)
        return { kind: 'amount', message: $localize`:@@holding.unitsFormat:Enter units above 0.` };
      return places(r.value) > unitScale
        ? {
            kind: 'scale',
            message: $localize`:@@holding.unitsScale:At most ${unitScale}:scale: decimal places.`,
          }
        : null;
    });
    validate(p.cost, ({ value, valueOf }) => {
      if (!valueOf(p.reinvest) || value().trim() === '') return null;
      const r = checkAmount(value());
      if (!r.ok)
        return { kind: 'amount', message: $localize`:@@holding.costFormat:Enter a cost above 0.` };
      if (places(r.value) > costScale)
        return {
          kind: 'scale',
          message: $localize`:@@holding.costScale:At most ${costScale}:scale: decimal places.`,
        };
      const net = netOfRecord(valueOf(p));
      return net !== null && compare(r.value, net) > 0
        ? {
            kind: 'max',
            message: $localize`:@@holding.costAboveNet:The cost cannot exceed the amount received.`,
          }
        : null;
    });
    validate(p.account, ({ value, valueOf }) =>
      valueOf(p.reinvest) && value() === '' ? { kind: 'required', message: chooseAccount() } : null,
    );
  });
}

const checkedOrText = (text: string): string => {
  const r = checkAmount(text);
  return r.ok ? r.value : text;
};

/** The request body of a part: a redemption sends no taxes, a reinvestment only for a distribution or a dividend. */
export function paymentBody(
  model: HoldingRecordModel,
  payment: Pick<HoldingPayment, 'date' | 'type'>,
  account: AccountId,
): PaymentBody {
  return {
    date: payment.date,
    type: payment.type,
    account,
    gross: moneyOrZero(model.gross) ?? model.gross,
    ...(payment.type === 'Redemption'
      ? {}
      : { taxes: model.taxes.map((t) => moneyOrZero(t.amount) ?? t.amount) }),
    ...(model.reinvest && canReinvest(payment)
      ? {
          reinvest: {
            units: checkedOrText(model.units),
            cost: model.cost.trim() === '' ? null : checkedOrText(model.cost),
            account: model.account as AccountId,
          },
        }
      : {}),
    description: model.description.trim() || null,
  };
}
