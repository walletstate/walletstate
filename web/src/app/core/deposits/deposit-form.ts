import type { WritableSignal } from '@angular/core';
import { applyEach, disabled, type FieldTree, form, validate } from '@angular/forms/signals';

import type {
  AccountId,
  AssetId,
  DayCount,
  DepositTerms,
  DepositTermsBody,
  InterestPeriod,
  InterestTo,
} from '../../api/generated';
import { checkAmount } from '../entries/decimal';

export type TermUnitChoice = 'Month' | 'Day' | 'None';

export interface RateModel {
  from: string;
  /** What the person typed; a decimal comma is fine. */
  rate: string;
}

export interface TaxModel {
  name: string;
  rate: string;
  account: string;
}

/** The terms dialog's form: ids and dates as the controls hold them (strings), term and rates as typed. */
export interface TermsModel {
  /** True while the subject has no link: the dialog asks for the deposit account and saves it as the link first. */
  pickAccount: boolean;
  account: string;
  asset: string;
  openedOn: string;
  termCount: string;
  termUnit: TermUnitChoice;
  autoRenew: boolean;
  rates: RateModel[];
  dayCount: DayCount;
  interestPeriod: InterestPeriod;
  interestTo: InterestTo;
  payoutAccount: string;
  incomeAccount: string;
  taxes: TaxModel[];
}

export const MaxRates = 100;
export const MaxTaxes = 5;
export const MaxTaxName = 64;
const MaxMonths = 120;
const MaxDays = 3660;

/** A new deposit: opened today, 12 months, a rate from the opening date; taxes, income category and day basis from `like`. */
export function blankTerms(
  today: string,
  asset: string,
  pickAccount: boolean,
  like?: DepositTerms,
): TermsModel {
  const model: TermsModel = {
    pickAccount,
    account: '',
    asset,
    openedOn: today,
    termCount: '12',
    termUnit: 'Month',
    autoRenew: false,
    rates: [{ from: today, rate: '' }],
    dayCount: 'Actual365',
    interestPeriod: 'Monthly',
    interestTo: 'Capitalize',
    payoutAccount: '',
    incomeAccount: '',
    taxes: [],
  };
  return like ? prefilled(model, like) : model;
}

/** New terms with the day basis, income category and taxes of `like`. */
export function prefilled(m: TermsModel, like: DepositTerms): TermsModel {
  return {
    ...m,
    dayCount: like.dayCount,
    incomeAccount: like.incomeAccount,
    taxes: like.taxes.map((t) => ({
      name: t.name,
      rate: percentInput(t.rate),
      account: t.account,
    })),
  };
}

/** The form of stored terms. */
export function modelOfTerms(t: DepositTerms): TermsModel {
  return {
    pickAccount: false,
    account: t.account,
    asset: t.asset,
    openedOn: t.openedOn,
    termCount: t.term ? String(t.term.count) : '12',
    termUnit: t.term ? t.term.unit : 'None',
    autoRenew: t.autoRenew,
    rates: t.rates.map((r) => ({ from: r.from, rate: percentInput(r.rate) })),
    dayCount: t.dayCount,
    interestPeriod: t.interestPeriod,
    interestTo: t.interestTo,
    payoutAccount: t.payoutAccount ?? '',
    incomeAccount: t.incomeAccount,
    taxes: t.taxes.map((x) => ({
      name: x.name,
      rate: percentInput(x.rate),
      account: x.account,
    })),
  };
}

/** A stored percentage as typed: no trailing zeros, a decimal comma. */
export function percentInput(rate: string): string {
  const [whole = '0', fraction = ''] = rate.split('.');
  const kept = fraction.replace(/0+$/, '');
  return kept ? `${whole},${kept}` : whole;
}

/** A typed percentage (comma or point, at most 4 decimals) as the API's decimal string; null when it is not one. */
export function normalizePercent(text: string): string | null {
  const m = /^(\d+)(?:\.(\d{1,4}))?$/.exec(text.trim().replace(',', '.'));
  if (!m) return null;
  const whole = (m[1] ?? '0').replace(/^0+(?=\d)/, '');
  return m[2] ? `${whole}.${m[2]}` : whole;
}

const isZero = (value: string): boolean => /^0+(\.0+)?$/.test(value);

/** Why a rate is wrong (0 to 1000, at most 4 decimals), or null. */
export function rateError(text: string): string | null {
  if (text.trim() === '') return $localize`:@@deposit.rateRequired:Enter the rate.`;
  const value = normalizePercent(text);
  if (value === null) return $localize`:@@deposit.rateFormat:Use a number with up to 4 decimals.`;
  return Number(value) > 1000 ? $localize`:@@deposit.rateMax:The rate cannot exceed 1000 %.` : null;
}

/** Why a tax rate is wrong (above 0 and below 100, at most 4 decimals), or null. */
export function taxRateError(text: string): string | null {
  if (text.trim() === '') return $localize`:@@deposit.rateRequired:Enter the rate.`;
  const value = normalizePercent(text);
  if (value === null) return $localize`:@@deposit.rateFormat:Use a number with up to 4 decimals.`;
  return isZero(value) || Number(value) >= 100
    ? $localize`:@@deposit.taxRateRange:The tax rate must be above 0 and below 100 %.`
    : null;
}

/** The request body of the terms; the person's typing is normalized. Rates stay in the form's order so the server's `rates[i]` errors land on row `i` (the server orders them). */
export function termsBody(m: TermsModel): DepositTermsBody {
  const fixed = m.termUnit !== 'None';
  return {
    asset: m.asset as AssetId,
    openedOn: m.openedOn,
    term: fixed ? { count: Number(m.termCount), unit: m.termUnit } : null,
    autoRenew: fixed && m.autoRenew,
    rates: m.rates.map((r) => ({ from: r.from, rate: normalizePercent(r.rate) ?? r.rate })),
    dayCount: m.dayCount,
    interestPeriod: m.interestPeriod,
    interestTo: m.interestTo,
    payoutAccount: m.interestTo === 'Payout' ? (m.payoutAccount as AccountId) : null,
    incomeAccount: m.incomeAccount as AccountId,
    taxes: m.taxes.map((t) => ({
      name: t.name.trim(),
      rate: normalizePercent(t.rate) ?? t.rate,
      account: t.account as AccountId,
    })),
  };
}

const chooseAccount = () => $localize`:@@deposit.accountRequired:Choose an account.`;
const chooseCategory = () => $localize`:@@deposit.categoryRequired:Choose a category.`;

/** The form's checks: the same rules the server applies, so most mistakes show before saving. */
export function termsForm(model: WritableSignal<TermsModel>): FieldTree<TermsModel> {
  return form(model, (p) => {
    disabled(p.autoRenew, ({ valueOf }) => valueOf(p.termUnit) === 'None');
    validate(p.account, ({ value, valueOf }) =>
      valueOf(p.pickAccount) && value() === ''
        ? { kind: 'required', message: chooseAccount() }
        : null,
    );
    validate(p.asset, ({ value }) =>
      value() === ''
        ? { kind: 'required', message: $localize`:@@deposit.assetRequired:Choose an asset.` }
        : null,
    );
    validate(p.openedOn, ({ value }) =>
      value() === ''
        ? { kind: 'required', message: $localize`:@@deposit.openedRequired:Enter the date.` }
        : null,
    );
    validate(p.termCount, ({ value, valueOf }) => {
      const unit = valueOf(p.termUnit);
      if (unit === 'None') return null;
      const max = unit === 'Month' ? MaxMonths : MaxDays;
      const n = Number(value());
      return /^\d+$/.test(value().trim()) && n >= 1 && n <= max
        ? null
        : {
            kind: 'range',
            message: $localize`:@@deposit.termRange:Enter a whole number from 1 to ${max}:max:.`,
          };
    });
    validate(p.interestPeriod, ({ value, valueOf }) =>
      value() === 'AtMaturity' && valueOf(p.termUnit) === 'None'
        ? {
            kind: 'term',
            message: $localize`:@@deposit.atMaturityNeedsTerm:Interest at maturity needs a term.`,
          }
        : null,
    );
    validate(p.payoutAccount, ({ value, valueOf }) =>
      valueOf(p.interestTo) === 'Payout' && value() === ''
        ? { kind: 'required', message: chooseAccount() }
        : null,
    );
    validate(p.incomeAccount, ({ value }) =>
      value() === '' ? { kind: 'required', message: chooseCategory() } : null,
    );
    applyEach(p.rates, (rate) => {
      validate(rate.from, ({ value, valueOf }) => {
        if (value() === '')
          return {
            kind: 'required',
            message: $localize`:@@deposit.openedRequired:Enter the date.`,
          };
        if (valueOf(p.openedOn) !== '' && value() < valueOf(p.openedOn))
          return {
            kind: 'range',
            message: $localize`:@@deposit.rateBeforeOpen:The rate cannot start before the opening date.`,
          };
        const same = valueOf(p.rates).filter((r) => r.from === value()).length > 1;
        return same
          ? {
              kind: 'unique',
              message: $localize`:@@deposit.rateDateTaken:Two rates start on the same date.`,
            }
          : null;
      });
      validate(rate.rate, ({ value }) => {
        const message = rateError(value());
        return message ? { kind: 'rate', message } : null;
      });
    });
    applyEach(p.taxes, (tax) => {
      validate(tax.name, ({ value, valueOf }) => {
        const name = value().trim();
        if (name === '')
          return { kind: 'required', message: $localize`:@@deposit.taxNameRequired:Enter a name.` };
        if (name.length > MaxTaxName)
          return {
            kind: 'maxLength',
            message: $localize`:@@deposit.taxNameLong:At most ${MaxTaxName}:max: characters.`,
          };
        const same =
          valueOf(p.taxes).filter((t) => t.name.trim().toLowerCase() === name.toLowerCase())
            .length > 1;
        return same
          ? {
              kind: 'unique',
              message: $localize`:@@deposit.taxNameTaken:Two taxes have this name.`,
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

/** A typed amount, zero allowed (a tax can be 0): the API's decimal string, or null. */
export function moneyOrZero(text: string): string | null {
  const typed = text.replace(/\s/g, '').replace(',', '.');
  if (/^0+(\.0*)?$/.test(typed)) return '0';
  const checked = checkAmount(text);
  return checked.ok ? checked.value : null;
}
