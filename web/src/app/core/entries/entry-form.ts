import type { Signal, WritableSignal } from '@angular/core';
import {
  type FieldTree,
  applyEach,
  form,
  hidden,
  maxLength,
  validate,
} from '@angular/forms/signals';

import type {
  AccountId,
  AccountView,
  AssetId,
  EntryView,
  SimpleFormBody,
  SubjectId,
  WalletAssetView,
} from '../../api/generated';
import type { KeyValueTag } from '../../ui/tag-input/tag-input';
import { ruleText } from '../errors/rule-text';
import { walletAssetName } from '../wallet-assets/wallet-asset-order';
import { type AmountProblem, checkAmount, toInput } from './decimal';
import { instantToLocal, localToInstant } from './entry-time';
import type { Completion, SimpleValues } from './entry-shape';

export type EntryTab = 'Spending' | 'Income' | 'Transfer' | 'Exchange' | 'Advanced';

export const MaxDescription = 500;

export interface LineModel {
  account: string;
  asset: string;
  amount: string;
  /** The posting's subject, or empty. */
  subject: string;
  /** The posting's tags: edited on the advanced form; the simple ones keep them as they were. */
  tags: readonly KeyValueTag[];
}

/** The dialog's model: every tab's fields, so switching tabs keeps what was typed. Amounts are text as typed. */
export interface EntryModel {
  datetime: string;
  description: string;
  tags: KeyValueTag[];
  /** Spending and income: the account, its category, and an amount in an asset; a transfer shares the asset and amount. */
  account: string;
  category: string;
  asset: string;
  amount: string;
  from: string;
  to: string;
  fromAccount: string;
  fromAsset: string;
  fromAmount: string;
  toAccount: string;
  toAsset: string;
  toAmount: string;
  /** The fee of a transfer or an exchange; both empty means no fee. */
  feeCategory: string;
  feeAmount: string;
  /** The subject of a simple tab (spending, income, transfer, exchange), or empty. */
  subject: string;
  lines: LineModel[];
}

export const blankLine = (account = ''): LineModel => ({
  account,
  asset: '',
  amount: '',
  subject: '',
  tags: [],
});

export function blankModel(zone: string, now: string, account?: AccountId): EntryModel {
  return {
    datetime: instantToLocal(now, zone),
    description: '',
    tags: [],
    account: account ?? '',
    category: '',
    asset: '',
    amount: '',
    from: account ?? '',
    to: '',
    fromAccount: account ?? '',
    fromAsset: '',
    fromAmount: '',
    toAccount: '',
    toAsset: '',
    toAmount: '',
    feeCategory: '',
    feeAmount: '',
    subject: '',
    lines: [blankLine(account), blankLine()],
  };
}

/** The model of an entry being edited: its header, the form's values when it has one, and its postings as lines. */
export function modelOf(
  entry: EntryView,
  values: SimpleValues | null,
  now: string,
  zone: string,
): EntryModel {
  const model: EntryModel = {
    ...blankModel(zone, now),
    datetime: instantToLocal(entry.datetime, zone),
    description: entry.description ?? '',
    tags: entry.tags.map((t) => ({ name: t.key, value: t.value })),
    lines: entry.postings.map((p) => ({
      account: p.account,
      asset: p.asset,
      amount: toInput(p.amount),
      subject: p.subject ?? '',
      tags: p.tags.map((t) => ({ name: t.key, value: t.value })),
    })),
  };
  const subject = values?.subject ?? '';
  switch (values?.kind) {
    case 'Spending':
    case 'Income':
      return {
        ...model,
        subject,
        account: values.account,
        category: values.category,
        asset: values.asset,
        amount: toInput(values.amount),
      };
    case 'Transfer':
      return {
        ...model,
        subject,
        from: values.from,
        to: values.to,
        asset: values.asset,
        amount: toInput(values.amount),
        feeCategory: values.fee?.category ?? '',
        feeAmount: values.fee ? toInput(values.fee.amount) : '',
      };
    case 'Exchange':
      return {
        ...model,
        subject,
        fromAccount: values.from.account,
        fromAsset: values.from.asset,
        fromAmount: toInput(values.from.amount),
        toAccount: values.to.account,
        toAsset: values.to.asset,
        toAmount: toInput(values.to.amount),
        feeCategory: values.fee?.category ?? '',
        feeAmount: values.fee ? toInput(values.fee.amount) : '',
      };
    default:
      return model;
  }
}

/** The model of an entry on `Unsorted` being completed: the known side on every tab that has it, the other side empty. */
export function completionModel(
  entry: EntryView,
  completion: Completion,
  now: string,
  zone: string,
): EntryModel {
  const model = modelOf(entry, null, now, zone);
  const amount = toInput(completion.amount);
  const subject = completion.subject ?? '';
  return completion.direction === 'out'
    ? {
        ...model,
        subject,
        account: completion.account,
        from: completion.account,
        fromAccount: completion.account,
        asset: completion.asset,
        fromAsset: completion.asset,
        amount,
        fromAmount: amount,
      }
    : {
        ...model,
        subject,
        account: completion.account,
        to: completion.account,
        toAccount: completion.account,
        asset: completion.asset,
        toAsset: completion.asset,
        amount,
        toAmount: amount,
      };
}

/** A typed amount as a decimal string, or null while it is not valid. */
export function amountOf(text: string, signed = false): string | null {
  const r = checkAmount(text, signed);
  return r.ok ? r.value : null;
}

const asAccount = (id: string) => id as AccountId;
const asAsset = (id: string) => id as AssetId;
const asSubject = (id: string): SubjectId | null => (id === '' ? null : (id as SubjectId));

function feeOf(m: EntryModel): { category: AccountId; amount: string } | null | undefined {
  if (m.feeCategory === '' && m.feeAmount.trim() === '') return null;
  const amount = amountOf(m.feeAmount);
  return m.feeCategory !== '' && amount
    ? { category: asAccount(m.feeCategory), amount }
    : undefined;
}

/** The values of a simple tab, or null while a field is empty or invalid. */
export function valuesOf(m: EntryModel, tab: EntryTab): SimpleValues | null {
  const fee = feeOf(m);
  switch (tab) {
    case 'Spending':
    case 'Income': {
      const amount = amountOf(m.amount);
      return m.account && m.category && m.asset && amount
        ? {
            kind: tab,
            account: asAccount(m.account),
            category: asAccount(m.category),
            asset: asAsset(m.asset),
            amount,
            subject: asSubject(m.subject),
          }
        : null;
    }
    case 'Transfer': {
      const amount = amountOf(m.amount);
      return m.from && m.to && m.asset && amount && fee !== undefined
        ? {
            kind: 'Transfer',
            from: asAccount(m.from),
            to: asAccount(m.to),
            asset: asAsset(m.asset),
            amount,
            fee,
            subject: asSubject(m.subject),
          }
        : null;
    }
    case 'Exchange': {
      const given = amountOf(m.fromAmount);
      const taken = amountOf(m.toAmount);
      return m.fromAccount &&
        m.fromAsset &&
        m.toAccount &&
        m.toAsset &&
        given &&
        taken &&
        fee !== undefined
        ? {
            kind: 'Exchange',
            from: { account: asAccount(m.fromAccount), asset: asAsset(m.fromAsset), amount: given },
            to: { account: asAccount(m.toAccount), asset: asAsset(m.toAsset), amount: taken },
            fee,
            subject: asSubject(m.subject),
          }
        : null;
    }
    case 'Advanced':
      return null;
  }
}

export function formBody(values: SimpleValues): SimpleFormBody {
  switch (values.kind) {
    case 'Spending':
      return { ...values, kind: 'Spending' };
    case 'Income':
      return { ...values, kind: 'Income' };
    default:
      return values;
  }
}

/** The header every body shares: the local time in the wallet's zone as an instant, description and tags. */
export function headerOf(m: EntryModel, zone: string, original?: { readonly instant: string }) {
  // The field has whole minutes only: an untouched time keeps the instant it had, seconds included.
  const untouched = original && m.datetime === instantToLocal(original.instant, zone);
  return {
    datetime: untouched ? original.instant : localToInstant(m.datetime, zone),
    description: m.description.trim() || null,
    tags: m.tags.map((t) => ({ key: t.name, value: t.value })),
  };
}

export interface AssetOption {
  readonly id: AssetId;
  readonly ticker: string;
  readonly name: string;
}

/**
 * The assets a posting on these accounts may use: the wallet's enabled assets, narrowed by every account that limits
 * its supported assets; the first limiting account sets the order (its first asset is the default).
 */
export function allowedAssets(
  accounts: readonly (AccountView | undefined)[],
  enabled: readonly WalletAssetView[],
): AssetOption[] {
  const limited = accounts.filter((a): a is AccountView => !!a && a.supportedAssets.length > 0);
  const byId = new Map(enabled.map((w) => [w.asset.id, w] as const));
  const first = limited[0];
  const order = first
    ? first.supportedAssets.filter((id) => byId.has(id))
    : enabled.map((w) => w.asset.id);
  return order
    .filter((id) => limited.every((a) => a.supportedAssets.includes(id)))
    .flatMap((id) => {
      const w = byId.get(id);
      return w ? [{ id, ticker: w.asset.ticker, name: walletAssetName(w) }] : [];
    });
}

/** «Не більше N знаків після коми.» in the plural form of N (a code message cannot hold an ICU plural, so one unit per form). */
function assetScaleText(scale: number): string {
  switch (scale === 0 ? 'zero' : new Intl.PluralRules('uk-UA').select(scale)) {
    case 'zero':
      return $localize`:@@entry.amountAssetScale.zero:Enter a whole number.`;
    case 'one':
      return $localize`:@@entry.amountAssetScale.one:At most ${scale}:scale: decimal place.`;
    case 'few':
      return $localize`:@@entry.amountAssetScale.few:At most ${scale}:scale: decimal places.`;
    case 'many':
      return $localize`:@@entry.amountAssetScale.many:At most ${scale}:scale: decimal places.`;
    default:
      return $localize`:@@entry.amountAssetScale.other:At most ${scale}:scale: decimal places.`;
  }
}

const problemText = (problem: AmountProblem, signed: boolean, scale?: number): string => {
  switch (problem) {
    case 'zero':
      return ruleText({ kind: signed ? 'nonZero' : 'positive' });
    case 'negative':
      return $localize`:@@entry.amountPositive:Enter a positive amount: the form sets the direction.`;
    case 'scale':
      return $localize`:@@entry.amountScale:At most 18 decimal places.`;
    case 'assetScale':
      return assetScaleText(scale ?? 0);
    case 'format':
      return $localize`:@@entry.amountFormat:Enter a number, for example 810,74.`;
  }
};

/**
 * The message for a typed amount that cannot be sent, or null when it can. With the `scale` of the amount's asset a
 * finer amount is refused (trailing zeros do not count), unless it equals an amount the edited entry already has
 * (`keepsOriginal`): an older amount stays editable.
 */
export function amountError(
  text: string,
  signed = false,
  scale?: number,
  keepsOriginal = false,
): string | null {
  if (text.trim() === '') return $localize`:@@entry.amountRequired:Enter the amount.`;
  const plain = checkAmount(text, signed);
  if (!plain.ok) return problemText(plain.problem, signed);
  if (scale === undefined || keepsOriginal) return null;
  const r = checkAmount(text, signed, scale);
  return r.ok ? null : problemText(r.problem, signed, scale);
}

const chooseAccount = () => $localize`:@@entry.accountRequired:Choose an account.`;
const chooseCategory = () => $localize`:@@entry.categoryRequired:Choose a category.`;
const chooseAsset = () => $localize`:@@entry.assetRequired:Choose an asset.`;

const required = (value: string, message: () => string) =>
  value === '' ? { kind: 'required', message: message() } : null;

/** What the dialog knows about the assets of its amounts: their decimal places and the amounts the entry already has. */
export interface AmountLimits {
  /** The decimal places of an asset; undefined when it has none. */
  readonly scaleOf: (asset: string) => number | undefined;
  /** Whether the typed amount equals an amount the entry being edited already has in this asset, in any field (it skips the scale check). */
  readonly originalOf: (asset: string, text: string) => boolean;
}

const noLimits: AmountLimits = { scaleOf: () => undefined, originalOf: () => false };

/** The dialog's form: each tab's fields are checked only while its tab is shown. */
export function entryForm(
  model: WritableSignal<EntryModel>,
  tab: Signal<EntryTab>,
  limits: AmountLimits = noLimits,
): FieldTree<EntryModel> {
  const amountCheck = (text: string, asset: string, signed = false) =>
    amountError(text, signed, limits.scaleOf(asset), limits.originalOf(asset, text));
  return form(model, (p) => {
    const on =
      (...tabs: EntryTab[]) =>
      () =>
        !tabs.includes(tab());
    validate(p.datetime, ({ value }) =>
      required(value(), () => $localize`:@@entry.dateRequired:Enter the date and time.`),
    );
    maxLength(p.description, MaxDescription, {
      message: ruleText({ kind: 'maxLength', maxLength: MaxDescription }),
    });

    for (const path of [p.asset, p.amount])
      hidden(path, { when: on('Spending', 'Income', 'Transfer') });
    for (const path of [p.account, p.category]) hidden(path, { when: on('Spending', 'Income') });
    for (const path of [p.from, p.to]) hidden(path, { when: on('Transfer') });
    for (const path of [
      p.fromAccount,
      p.fromAsset,
      p.fromAmount,
      p.toAccount,
      p.toAsset,
      p.toAmount,
    ])
      hidden(path, { when: on('Exchange') });
    for (const path of [p.feeCategory, p.feeAmount])
      hidden(path, { when: on('Transfer', 'Exchange') });
    hidden(p.subject, { when: on('Spending', 'Income', 'Transfer', 'Exchange') });
    hidden(p.lines, { when: on('Advanced') });

    validate(p.account, ({ value }) => required(value(), chooseAccount));
    validate(p.category, ({ value }) => required(value(), chooseCategory));
    validate(p.asset, ({ value }) => required(value(), chooseAsset));
    validate(p.amount, ({ value, valueOf }) => {
      const message = amountCheck(value(), valueOf(p.asset));
      return message ? { kind: 'amount', message } : null;
    });
    validate(p.from, ({ value }) => required(value(), chooseAccount));
    validate(
      p.to,
      ({ value, valueOf }) =>
        required(value(), chooseAccount) ??
        (value() === valueOf(p.from)
          ? {
              kind: 'same',
              message: $localize`:@@entry.sameAccount:Choose a different account.`,
            }
          : null),
    );
    validate(p.fromAccount, ({ value }) => required(value(), chooseAccount));
    validate(p.fromAsset, ({ value }) => required(value(), chooseAsset));
    validate(p.fromAmount, ({ value, valueOf }) => {
      const message = amountCheck(value(), valueOf(p.fromAsset));
      return message ? { kind: 'amount', message } : null;
    });
    validate(p.toAccount, ({ value }) => required(value(), chooseAccount));
    validate(
      p.toAsset,
      ({ value, valueOf }) =>
        required(value(), chooseAsset) ??
        (value() === valueOf(p.fromAsset)
          ? { kind: 'same', message: $localize`:@@entry.sameAsset:Choose a different asset.` }
          : null),
    );
    validate(p.toAmount, ({ value, valueOf }) => {
      const message = amountCheck(value(), valueOf(p.toAsset));
      return message ? { kind: 'amount', message } : null;
    });
    validate(p.feeCategory, ({ value, valueOf }) =>
      value() === '' && valueOf(p.feeAmount).trim() !== ''
        ? {
            kind: 'required',
            message: $localize`:@@entry.feeCategoryRequired:Choose the fee category.`,
          }
        : null,
    );
    validate(p.feeAmount, ({ value, valueOf }) => {
      if (value().trim() === '')
        return valueOf(p.feeCategory) === ''
          ? null
          : {
              kind: 'required',
              message: $localize`:@@entry.feeAmountRequired:Enter the fee amount.`,
            };
      const message = amountCheck(value(), valueOf(tab() === 'Exchange' ? p.fromAsset : p.asset));
      return message ? { kind: 'amount', message } : null;
    });
    applyEach(p.lines, (line) => {
      validate(line.account, ({ value }) => required(value(), chooseAccount));
      validate(line.asset, ({ value }) => required(value(), chooseAsset));
      validate(line.amount, ({ value, valueOf }) => {
        const message = amountCheck(value(), valueOf(line.asset), true);
        return message ? { kind: 'amount', message } : null;
      });
    });
  });
}
