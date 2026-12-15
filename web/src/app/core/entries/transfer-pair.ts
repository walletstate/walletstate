import type { AccountId, AssetId, EntryView } from '../../api/generated';
import { negateAmount, sameAmount, signOf } from './decimal';
import type { AccountIndex } from './entry-shape';

const MaxPostings = 102;

/** An entry with one posting on `Unsorted` and a posting on a holding account: one side of a transfer between own accounts. */
export interface Half {
  readonly entry: EntryView;
  readonly asset: AssetId;
  /** The amount on `Unsorted`: positive when money left the account (the outgoing half). */
  readonly unsorted: string;
  /** The asset and liability accounts of the entry. */
  readonly holdings: readonly AccountId[];
}

export type NotPair =
  | { readonly reason: 'half' }
  | { readonly reason: 'assets' }
  | { readonly reason: 'direction' }
  | {
      readonly reason: 'amounts';
      readonly asset: AssetId;
      readonly first: string;
      readonly second: string;
    }
  | { readonly reason: 'account' }
  | { readonly reason: 'size' };

export type Verdict =
  | { readonly pair: true; readonly outgoing: Half; readonly incoming: Half }
  | ({ readonly pair: false } & NotPair);

export const isHolding = (accounts: AccountIndex, id: AccountId): boolean => {
  const a = accounts.get(id);
  return !!a && !a.role && (a.type === 'Asset' || a.type === 'Liability');
};

export function halfOf(entry: EntryView, accounts: AccountIndex): Half | null {
  const onUnsorted = entry.postings.filter((p) => accounts.get(p.account)?.role === 'Unsorted');
  const [only] = onUnsorted;
  if (onUnsorted.length !== 1 || !only) return null;
  const holdings = entry.postings
    .filter((p) => isHolding(accounts, p.account))
    .map((p) => p.account);
  if (holdings.length === 0) return null;
  return { entry, asset: only.asset, unsorted: only.amount, holdings };
}

/** Whether two entries are a pair of the spec «Halves and pairs», in either order, and if not the first reason that applies. */
export function pairOf(a: EntryView, b: EntryView, accounts: AccountIndex): Verdict {
  const x = halfOf(a, accounts);
  const y = halfOf(b, accounts);
  if (!x || !y) return { pair: false, reason: 'half' };
  if (x.asset !== y.asset) return { pair: false, reason: 'assets' };
  if (signOf(x.unsorted) === signOf(y.unsorted)) return { pair: false, reason: 'direction' };
  if (!sameAmount(x.unsorted, negateAmount(y.unsorted)))
    return {
      pair: false,
      reason: 'amounts',
      asset: x.asset,
      first: negateAmount(x.unsorted),
      second: negateAmount(y.unsorted),
    };
  if (x.holdings.some((id) => y.holdings.includes(id))) return { pair: false, reason: 'account' };
  if (a.postings.length + b.postings.length > MaxPostings) return { pair: false, reason: 'size' };
  return signOf(x.unsorted) > 0
    ? { pair: true, outgoing: x, incoming: y }
    : { pair: true, outgoing: y, incoming: x };
}
