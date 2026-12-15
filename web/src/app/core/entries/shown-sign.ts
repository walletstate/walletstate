import type { AccountType } from '../../api/generated';
import { negateAmount } from './decimal';

/**
 * The sign an account's balance is read with: income is credit in the ledger (negative), and is shown the opposite
 * way, so earned income reads positive. The API and the postings of an entry keep the ledger sign.
 */
export const shownSign = (type: AccountType | undefined): 1 | -1 => (type === 'Income' ? -1 : 1);

/** A ledger amount of an account of this type as it is shown. */
export function shownAmount(type: AccountType | undefined, amount: string): string {
  return shownSign(type) === -1 ? negateAmount(amount) : amount;
}
