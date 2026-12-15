import type { WritableSignal } from '@angular/core';
import { applyEach, type FieldTree, form, validate } from '@angular/forms/signals';

import type {
  AccountId,
  EntryId,
  HoldingPayment,
  LinkBody,
  PaymentPart,
} from '../../api/generated';
import { addAmounts, checkAmount, negateAmount, sameAmount, sumAmounts } from '../entries/decimal';
import { moneyOrZero } from '../deposits/deposit-form';
import { amountError } from '../entries/entry-form';

/** What the link dialog edits: the gross and one amount per tax, typed with a decimal comma. */
export interface LinkModel {
  gross: string;
  taxes: { amount: string }[];
}

const typed = (value: string): string => value.replace('.', ',');

/** Whether a payment's amounts carry taxes: a redemption does not. */
export const taxable = (payment: Pick<HoldingPayment, 'type'>): boolean =>
  payment.type !== 'Redemption';

/**
 * The amounts a linked entry starts from: the taxes as computed for the part and the gross as the inflow plus those
 * taxes (the difference from the computed net goes into the gross); a redemption has no taxes, its gross is the inflow.
 */
export function linkModel(
  inflow: string,
  part: Pick<PaymentPart, 'taxes'>,
  payment: Pick<HoldingPayment, 'type'>,
  taxCount: number,
): LinkModel {
  const taxes = taxable(payment)
    ? Array.from({ length: taxCount }, (_, i) => part.taxes[i] ?? '0')
    : [];
  return {
    gross: typed(addAmounts(inflow, sumAmounts(taxes))),
    taxes: taxes.map((amount) => ({ amount: typed(amount) })),
  };
}

/** The gross that goes with the taxes typed so far — the inflow plus them — or null while one is not a number. */
export function grossFor(inflow: string, taxes: readonly { amount: string }[]): string | null {
  const parsed = taxes.map((t) => moneyOrZero(t.amount));
  if (parsed.some((t) => t === null)) return null;
  return typed(addAmounts(inflow, sumAmounts(parsed as string[])));
}

/** Gross minus taxes, or null while an amount is missing or wrong. */
export function linkedNet(model: LinkModel): string | null {
  const gross = moneyOrZero(model.gross);
  const taxes = model.taxes.map((t) => moneyOrZero(t.amount));
  if (gross === null || taxes.some((t) => t === null)) return null;
  return addAmounts(gross, negateAmount(sumAmounts(taxes as string[])));
}

/** Whether the amounts add up to the inflow, so the entry can be linked. */
export function addsUp(model: LinkModel, inflow: string): boolean {
  const net = linkedNet(model);
  return net !== null && sameAmount(net, inflow);
}

/** The inflow minus the computed net of the part; «0» when they agree. */
export const differenceFrom = (inflow: string, part: Pick<PaymentPart, 'net'>): string =>
  addAmounts(inflow, negateAmount(part.net));

/** The request body of a link: the amounts as the server wants them, taxes only for a taxable payment. */
export function linkBody(
  model: LinkModel,
  payment: Pick<HoldingPayment, 'date' | 'type'>,
  part: Pick<PaymentPart, 'account'>,
  candidate: { entry: EntryId; version: number },
): LinkBody {
  const checked = (text: string): string => {
    const r = checkAmount(text);
    return r.ok ? r.value : text;
  };
  return {
    date: payment.date,
    type: payment.type,
    account: part.account as AccountId,
    entry: candidate.entry,
    version: candidate.version,
    gross: moneyOrZero(model.gross) ?? checked(model.gross),
    ...(taxable(payment)
      ? { taxes: model.taxes.map((t) => moneyOrZero(t.amount) ?? checked(t.amount)) }
      : {}),
  };
}

/** The link form's checks: every amount is a number, the taxes may be 0. */
export function linkForm(model: WritableSignal<LinkModel>): FieldTree<LinkModel> {
  return form(model, (p) => {
    validate(p.gross, ({ value }) => {
      const message = amountError(value());
      return message ? { kind: 'amount', message } : null;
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
