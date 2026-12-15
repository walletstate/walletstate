import type { HoldingPayment, PaymentPart } from '../../api/generated';
import { sumAmounts } from '../entries/decimal';

/** What a member can do with a part: record it, link an operation, skip it, return it, or set where it is paid. */
export type PartAction = 'record' | 'link' | 'skip' | 'reopen' | 'payout';

/** The parts of a payment waiting to be closed. */
export const dueParts = (payment: Pick<HoldingPayment, 'parts'>): readonly PaymentPart[] =>
  payment.parts.filter((p) => p.status === 'Due');

/** The number of due parts over the payments. */
export const dueCount = (payments: readonly Pick<HoldingPayment, 'parts'>[]): number =>
  payments.reduce((n, p) => n + dueParts(p).length, 0);

/** The actions a part offers: a due part without a payout account can only be set up or skipped; recorded ones are reopened by deleting their entry. */
export function partActions(part: Pick<PaymentPart, 'status' | 'payoutAccount'>): PartAction[] {
  switch (part.status) {
    case 'Due':
      return part.payoutAccount ? ['record', 'link', 'skip'] : ['payout', 'skip'];
    case 'Linked':
    case 'Skipped':
      return ['reopen'];
    case 'Recorded':
    case 'Upcoming':
      return [];
  }
}

/** The net of the parts still due: what «До запису» shows for a payment. */
export const dueNet = (payment: Pick<HoldingPayment, 'parts'>): string =>
  sumAmounts(dueParts(payment).map((p) => p.net));

/** The units of the parts still due. */
export const dueUnits = (payment: Pick<HoldingPayment, 'parts'>): string =>
  sumAmounts(dueParts(payment).map((p) => p.units));

/** A payment is shown as one row with its part's actions when it has exactly one part. */
export const singlePart = (payment: Pick<HoldingPayment, 'parts'>): PaymentPart | undefined =>
  payment.parts.length === 1 ? payment.parts[0] : undefined;

/** In «До запису» a payment with one due part shows that part's actions inline, even when other parts are closed. */
export const singleDuePart = (payment: Pick<HoldingPayment, 'parts'>): PaymentPart | undefined => {
  const due = dueParts(payment);
  return due.length === 1 ? due[0] : undefined;
};

/** The key of a part in the request bodies. */
export const partKey = (
  payment: Pick<HoldingPayment, 'date' | 'type'>,
  part: Pick<PaymentPart, 'account'>,
) => ({ date: payment.date, type: payment.type, account: part.account });
