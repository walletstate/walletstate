import type { AccountId, AccountView, AssetId, EntryView, SubjectId } from '../../api/generated';
import { addAmounts, negateAmount, sameAmount, signOf, sumAmounts } from './decimal';
import { dayKey } from './entry-time';

/** Accounts by id, system accounts and retired ones included. */
export type AccountIndex = ReadonlyMap<AccountId, AccountView>;

export interface FeeValues {
  readonly category: AccountId;
  readonly amount: string;
}

export interface LegValues {
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
}

/** The values of a simple form: what the API's `form` carries, amounts as positive decimal strings. */
export type SimpleValues = (
  | {
      readonly kind: 'Spending' | 'Income';
      readonly account: AccountId;
      readonly category: AccountId;
      readonly asset: AssetId;
      readonly amount: string;
    }
  | {
      readonly kind: 'Transfer';
      readonly from: AccountId;
      readonly to: AccountId;
      readonly asset: AssetId;
      readonly amount: string;
      readonly fee: FeeValues | null;
    }
  | {
      readonly kind: 'Exchange';
      readonly from: LegValues;
      readonly to: LegValues;
      readonly fee: FeeValues | null;
    }
) & {
  /** The subject the server puts on the form's postings; none when absent. */
  readonly subject?: SubjectId | null;
};

/** An account that holds money: a plain asset, liability or equity account. */
export const isHolding = (a: AccountView | undefined): boolean =>
  !!a && !a.role && (a.type === 'Asset' || a.type === 'Liability' || a.type === 'Equity');

const isCategory = (a: AccountView | undefined, type: 'Income' | 'Expense'): boolean =>
  !!a && !a.role && a.type === type;

const isConversion = (a: AccountView | undefined): boolean => a?.role === 'Conversion';

/**
 * The simple form an entry's postings have the shape of (subjects aside), if its kind names one: the postings the server derives from
 * that form, in that order. Anything else (another kind, another shape) is edited on the advanced form.
 */
export function shapeOf(entry: EntryView, accounts: AccountIndex): SimpleValues | null {
  // A simple form cannot carry posting tags, so saving it would drop them.
  if (entry.postings.some((p) => p.tags.length > 0)) return null;
  const p = entry.postings;
  const at = (i: number) => {
    const posting = p[i];
    return posting ? { posting, account: accounts.get(posting.account) } : undefined;
  };
  const [a, b, c, d, e] = [at(0), at(1), at(2), at(3), at(4)];
  switch (entry.kind) {
    case 'Spending':
    case 'Income': {
      if (p.length !== 2 || !a || !b || a.posting.asset !== b.posting.asset) return null;
      if (!sameAmount(a.posting.amount, negateAmount(b.posting.amount))) return null;
      const spending = entry.kind === 'Spending';
      if (signOf(a.posting.amount) >= 0 || signOf(b.posting.amount) <= 0) return null;
      const account = spending ? a : b;
      const category = spending ? b : a;
      if (
        !isHolding(account.account) ||
        !isCategory(category.account, spending ? 'Expense' : 'Income')
      )
        return null;
      return {
        kind: entry.kind,
        account: account.posting.account,
        category: category.posting.account,
        asset: a.posting.asset,
        amount: b.posting.amount,
      };
    }
    case 'Transfer': {
      if ((p.length !== 2 && p.length !== 3) || !a || !b) return null;
      if (a.posting.asset !== b.posting.asset) return null;
      if (!isHolding(a.account) || !isHolding(b.account)) return null;
      if (signOf(a.posting.amount) >= 0 || signOf(b.posting.amount) <= 0) return null;
      if (p.length === 2) {
        if (!sameAmount(a.posting.amount, negateAmount(b.posting.amount))) return null;
        return {
          kind: 'Transfer',
          from: a.posting.account,
          to: b.posting.account,
          asset: a.posting.asset,
          amount: b.posting.amount,
          fee: null,
        };
      }
      if (!c || c.posting.asset !== a.posting.asset || !isCategory(c.account, 'Expense'))
        return null;
      if (signOf(c.posting.amount) <= 0) return null;
      if (
        !sameAmount(a.posting.amount, negateAmount(addAmounts(b.posting.amount, c.posting.amount)))
      )
        return null;
      return {
        kind: 'Transfer',
        from: a.posting.account,
        to: b.posting.account,
        asset: a.posting.asset,
        amount: b.posting.amount,
        fee: { category: c.posting.account, amount: c.posting.amount },
      };
    }
    case 'Exchange': {
      if ((p.length !== 4 && p.length !== 5) || !a || !b || !c || !d) return null;
      if (a.posting.asset !== b.posting.asset || c.posting.asset !== d.posting.asset) return null;
      if (a.posting.asset === c.posting.asset) return null;
      if (!isHolding(a.account) || !isHolding(d.account)) return null;
      if (!isConversion(b.account) || !isConversion(c.account)) return null;
      if (signOf(a.posting.amount) >= 0 || signOf(b.posting.amount) <= 0) return null;
      if (signOf(c.posting.amount) >= 0 || signOf(d.posting.amount) <= 0) return null;
      if (!sameAmount(c.posting.amount, negateAmount(d.posting.amount))) return null;
      const fee =
        p.length === 5 && e
          ? e.posting.asset === a.posting.asset &&
            isCategory(e.account, 'Expense') &&
            signOf(e.posting.amount) > 0
            ? { category: e.posting.account, amount: e.posting.amount }
            : undefined
          : null;
      if (fee === undefined) return null;
      const given = addAmounts(b.posting.amount, fee?.amount ?? '0');
      if (!sameAmount(a.posting.amount, negateAmount(given))) return null;
      return {
        kind: 'Exchange',
        from: { account: a.posting.account, asset: a.posting.asset, amount: b.posting.amount },
        to: { account: d.posting.account, asset: d.posting.asset, amount: d.posting.amount },
        fee,
      };
    }
    default:
      return null;
  }
}

/** The positions of the postings a simple form puts its subject on (the «s» postings of the spec); never the conversion legs. */
function subjectSlots(form: SimpleValues, count: number): readonly number[] {
  switch (form.kind) {
    case 'Spending':
      return [1];
    case 'Income':
      return [0];
    case 'Transfer':
      return count === 3 ? [0, 1, 2] : [0, 1];
    case 'Exchange':
      return count === 5 ? [0, 3, 4] : [0, 3];
  }
}

/**
 * The simple form an entry is edited on: its postings have the form's shape and its subjects sit exactly on the
 * form's subject postings (one subject on all of them, or none); anything else is edited on the advanced form.
 */
export function formOf(entry: EntryView, accounts: AccountIndex): SimpleValues | null {
  const form = shapeOf(entry, accounts);
  if (!form) return null;
  const slots = subjectSlots(form, entry.postings.length);
  const subjects = entry.postings.map((p) => p.subject ?? null);
  const first = subjects[slots[0] ?? 0] ?? null;
  if (!slots.every((i) => (subjects[i] ?? null) === first)) return null;
  if (subjects.some((s, i) => s !== null && !slots.includes(i))) return null;
  return { ...form, subject: first };
}

export interface Sum {
  readonly asset: AssetId;
  readonly sum: string;
}

/** The sum per asset of the postings typed so far (lines whose amount is not a valid decimal yet are left out), in order of appearance. */
export function sums(
  lines: readonly { readonly asset: AssetId; readonly amount: string | null }[],
): Sum[] {
  const byAsset = new Map<AssetId, string[]>();
  for (const line of lines) {
    if (line.amount === null || !line.asset) continue;
    byAsset.set(line.asset, [...(byAsset.get(line.asset) ?? []), line.amount]);
  }
  return [...byAsset].map(([asset, amounts]) => ({ asset, sum: sumAmounts(amounts) }));
}

export const isBalanced = (list: readonly Sum[]): boolean => list.every((s) => signOf(s.sum) === 0);

export type AmountTone = 'neg' | 'pos' | 'muted';

export interface ShownAmount {
  readonly asset: AssetId;
  readonly amount: string;
  readonly tone: AmountTone;
}

/**
 * What an entry did to the money the wallet holds, per asset: the net change of the holding accounts (spending
 * neutral, income green); a transfer or any entry that nets to zero shows what moved, muted.
 */
export function entryAmounts(entry: EntryView, accounts: AccountIndex): ShownAmount[] {
  const form = shapeOf(entry, accounts);
  if (form?.kind === 'Transfer') return [{ asset: form.asset, amount: form.amount, tone: 'muted' }];
  const held = entry.postings.filter((p) => isHolding(accounts.get(p.account)));
  const net = sums(held.map((p) => ({ asset: p.asset, amount: p.amount })));
  const changed = net.filter((s) => signOf(s.sum) !== 0);
  if (changed.length > 0)
    return changed.map((s) => ({
      asset: s.asset,
      amount: s.sum,
      tone: signOf(s.sum) < 0 ? 'neg' : 'pos',
    }));
  const moved = sums(held.filter((p) => signOf(p.amount) > 0).map((p) => p));
  return moved.map((s) => ({ asset: s.asset, amount: s.sum, tone: 'muted' }));
}

/** How the accounts of an entry read in a list: the money's path for a simple form, the distinct accounts otherwise. */
export type Route =
  | { readonly kind: 'path'; readonly from: AccountId; readonly to: AccountId }
  | { readonly kind: 'accounts'; readonly count: number; readonly accounts: readonly AccountId[] };

export function routeOf(entry: EntryView, accounts: AccountIndex): Route {
  const form = shapeOf(entry, accounts);
  switch (form?.kind) {
    case 'Spending':
      return { kind: 'path', from: form.account, to: form.category };
    case 'Income':
      return { kind: 'path', from: form.category, to: form.account };
    case 'Transfer':
      return { kind: 'path', from: form.from, to: form.to };
    case 'Exchange':
      return { kind: 'path', from: form.from.account, to: form.to.account };
    default:
      return {
        kind: 'accounts',
        count: entry.postings.length,
        accounts: [...new Set(entry.postings.map((p) => p.account))],
      };
  }
}

export interface DayGroup<T> {
  readonly day: string;
  readonly items: readonly T[];
}

/** Rows grouped by the day each happened on in a zone, in the order given (consecutive rows of a day share a group). */
export function groupByDay<T extends { readonly datetime: string }>(
  rows: readonly T[],
  zone: string,
): DayGroup<T>[] {
  const groups: { day: string; items: T[] }[] = [];
  for (const row of rows) {
    const day = dayKey(row.datetime, zone);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(row);
    else groups.push({ day, items: [row] });
  }
  return groups;
}

export interface PostingLine {
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly subject: SubjectId | null;
}

/** The postings a simple form stands for, in the order the server stores them (the fee is charged on top); the subject sits on the form's subject postings. */
export function postingsOf(form: SimpleValues, conversion: AccountId): PostingLine[] {
  const subject = form.subject ?? null;
  const line = (
    account: AccountId,
    asset: AssetId,
    amount: string,
    withSubject = false,
  ): PostingLine => ({ account, asset, amount, subject: withSubject ? subject : null });
  switch (form.kind) {
    case 'Spending':
      return [
        line(form.account, form.asset, negateAmount(form.amount)),
        line(form.category, form.asset, form.amount, true),
      ];
    case 'Income':
      return [
        line(form.category, form.asset, negateAmount(form.amount), true),
        line(form.account, form.asset, form.amount),
      ];
    case 'Transfer':
      return [
        line(
          form.from,
          form.asset,
          negateAmount(addAmounts(form.amount, form.fee?.amount ?? '0')),
          true,
        ),
        line(form.to, form.asset, form.amount, true),
        ...(form.fee ? [line(form.fee.category, form.asset, form.fee.amount, true)] : []),
      ];
    case 'Exchange':
      return [
        line(
          form.from.account,
          form.from.asset,
          negateAmount(addAmounts(form.from.amount, form.fee?.amount ?? '0')),
          true,
        ),
        line(conversion, form.from.asset, form.from.amount),
        line(conversion, form.to.asset, negateAmount(form.to.amount)),
        line(form.to.account, form.to.asset, form.to.amount, true),
        ...(form.fee ? [line(form.fee.category, form.from.asset, form.fee.amount, true)] : []),
      ];
  }
}

/** What an entry on `Unsorted` already says: the account that holds the money, in which asset and how much, and the way it went. */
export interface Completion {
  /** Money out of the account is a spending; money in is an income. */
  readonly direction: 'out' | 'in';
  readonly account: AccountId;
  readonly asset: AssetId;
  /** Positive. */
  readonly amount: string;
  readonly subject: SubjectId | null;
}

/**
 * The partly filled simple form for an entry of exactly two postings without tags, one on `Unsorted` and one on an
 * asset or liability account; null for any other entry (it is edited as before, on the advanced form).
 */
export function completionOf(entry: EntryView, accounts: AccountIndex): Completion | null {
  if (entry.postings.length !== 2 || entry.postings.some((p) => p.tags.length > 0)) return null;
  const [a, b] = entry.postings;
  if (!a || !b) return null;
  const known = entry.postings.filter((p) => accounts.get(p.account)?.role === 'Unsorted');
  const held = entry.postings.find((p) => {
    const account = accounts.get(p.account);
    return !!account && !account.role && (account.type === 'Asset' || account.type === 'Liability');
  });
  const [unsorted] = known;
  if (known.length !== 1 || !unsorted || !held) return null;
  if (held.asset !== unsorted.asset || !sameAmount(held.amount, negateAmount(unsorted.amount)))
    return null;
  const sign = signOf(held.amount);
  if (sign === 0) return null;
  return {
    direction: sign < 0 ? 'out' : 'in',
    account: held.account,
    asset: held.asset,
    amount: sign < 0 ? negateAmount(held.amount) : held.amount,
    subject: held.subject ?? unsorted.subject ?? null,
  };
}
