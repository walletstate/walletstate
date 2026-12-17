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

/** What `matchShape` found: the form's values and which postings (indices into `entry.postings`) carry its subject. */
export interface ShapeMatch {
  readonly values: SimpleValues;
  /** The form's «s» postings: the category of a spending or income, all of a transfer, the holdings and fee of an exchange; never a conversion leg. */
  readonly subjectSlots: readonly number[];
}

interface Classified {
  readonly index: number;
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly sign: -1 | 0 | 1;
}

type PostingClass = 'holding' | 'conversion' | 'expense' | 'income' | 'other';

function classOf(account: AccountView | undefined): PostingClass {
  if (isHolding(account)) return 'holding';
  if (isConversion(account)) return 'conversion';
  if (isCategory(account, 'Expense')) return 'expense';
  if (isCategory(account, 'Income')) return 'income';
  return 'other';
}

/** The only posting of a list, or undefined when there is none or more than one. */
const only = <T>(list: readonly T[]): T | undefined => (list.length === 1 ? list[0] : undefined);

/**
 * The simple form an entry's postings have the shape of (subjects aside), if its kind names one. Each posting is
 * matched by its account's role, its sign and its asset, whatever the order of the postings. Anything else (another
 * kind, another shape, a posting left over, two candidates for one slot) is edited on the advanced form.
 */
export function matchShape(entry: EntryView, accounts: AccountIndex): ShapeMatch | null {
  // A simple form cannot carry posting tags, so saving it would drop them.
  if (entry.postings.some((p) => p.tags.length > 0)) return null;
  const all = entry.postings.map((posting, index) => ({
    cls: classOf(accounts.get(posting.account)),
    c: {
      index,
      account: posting.account,
      asset: posting.asset,
      amount: posting.amount,
      sign: signOf(posting.amount),
    } satisfies Classified,
  }));
  const of = (cls: PostingClass) => all.filter((x) => x.cls === cls).map((x) => x.c);
  const holdings = of('holding');
  const conversions = of('conversion');
  const expenses = of('expense');
  const incomes = of('income');
  const count = all.length;
  const none = all.length - holdings.length - conversions.length - expenses.length - incomes.length;
  if (none !== 0) return null;

  switch (entry.kind) {
    case 'Spending':
    case 'Income': {
      const spending = entry.kind === 'Spending';
      if (count !== 2 || conversions.length > 0) return null;
      const account = only(holdings);
      const category = only(spending ? expenses : incomes);
      if (!account || !category || incomes.length + expenses.length !== 1) return null;
      if (account.asset !== category.asset) return null;
      if (!sameAmount(account.amount, negateAmount(category.amount))) return null;
      if (spending ? account.sign >= 0 : account.sign <= 0) return null;
      if (spending ? category.sign <= 0 : category.sign >= 0) return null;
      return {
        values: {
          kind: entry.kind,
          account: account.account,
          category: category.account,
          asset: account.asset,
          amount: spending ? category.amount : account.amount,
        },
        subjectSlots: [category.index],
      };
    }
    case 'Transfer': {
      if (holdings.length !== 2 || conversions.length > 0 || incomes.length > 0) return null;
      if (expenses.length > 1) return null;
      const from = only(holdings.filter((h) => h.sign < 0));
      const to = only(holdings.filter((h) => h.sign > 0));
      if (!from || !to || from.asset !== to.asset || from.account === to.account) return null;
      const fee = expenses[0];
      if (!fee) {
        if (!sameAmount(from.amount, negateAmount(to.amount))) return null;
      } else {
        if (fee.asset !== from.asset || fee.sign <= 0) return null;
        if (!sameAmount(from.amount, negateAmount(addAmounts(to.amount, fee.amount)))) return null;
      }
      return {
        values: {
          kind: 'Transfer',
          from: from.account,
          to: to.account,
          asset: from.asset,
          amount: to.amount,
          fee: fee ? { category: fee.account, amount: fee.amount } : null,
        },
        subjectSlots: all.map((x) => x.c.index),
      };
    }
    case 'Exchange': {
      if (holdings.length !== 2 || conversions.length !== 2 || incomes.length > 0) return null;
      if (expenses.length > 1) return null;
      const out = only(holdings.filter((h) => h.sign < 0));
      const inn = only(holdings.filter((h) => h.sign > 0));
      const given = only(conversions.filter((x) => x.sign > 0));
      const taken = only(conversions.filter((x) => x.sign < 0));
      if (!out || !inn || !given || !taken) return null;
      if (given.asset !== out.asset || taken.asset !== inn.asset) return null;
      if (out.asset === inn.asset) return null;
      if (!sameAmount(taken.amount, negateAmount(inn.amount))) return null;
      const fee = expenses[0];
      if (fee && (fee.asset !== out.asset || fee.sign <= 0)) return null;
      const total = addAmounts(given.amount, fee?.amount ?? '0');
      if (!sameAmount(out.amount, negateAmount(total))) return null;
      return {
        values: {
          kind: 'Exchange',
          from: { account: out.account, asset: out.asset, amount: given.amount },
          to: { account: inn.account, asset: inn.asset, amount: inn.amount },
          fee: fee ? { category: fee.account, amount: fee.amount } : null,
        },
        subjectSlots: [out.index, inn.index, ...(fee ? [fee.index] : [])],
      };
    }
    default:
      return null;
  }
}

/** The values of the simple form an entry's postings have the shape of, in whatever order (subjects aside). */
export function shapeOf(entry: EntryView, accounts: AccountIndex): SimpleValues | null {
  return matchShape(entry, accounts)?.values ?? null;
}

/**
 * The simple form an entry is edited on: its postings have the form's shape and its subjects sit exactly on the
 * form's subject postings (one subject on all of them, or none); anything else is edited on the advanced form.
 */
export function formOf(entry: EntryView, accounts: AccountIndex): SimpleValues | null {
  const match = matchShape(entry, accounts);
  if (!match) return null;
  const { values, subjectSlots: slots } = match;
  const subjects = entry.postings.map((p) => p.subject ?? null);
  const first = subjects[slots[0] ?? 0] ?? null;
  if (!slots.every((i) => (subjects[i] ?? null) === first)) return null;
  if (subjects.some((s, i) => s !== null && !slots.includes(i))) return null;
  return { ...values, subject: first };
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
  if (form?.kind === 'Exchange') {
    // The given money first, as the path «from → to» reads, whatever the order of the postings.
    const given = sums([
      { asset: form.from.asset, amount: negateAmount(form.from.amount) },
      ...(form.fee ? [{ asset: form.from.asset, amount: negateAmount(form.fee.amount) }] : []),
    ]);
    return [
      ...given.map((s) => ({ asset: s.asset, amount: s.sum, tone: 'neg' as const })),
      { asset: form.to.asset, amount: form.to.amount, tone: 'pos' as const },
    ];
  }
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
