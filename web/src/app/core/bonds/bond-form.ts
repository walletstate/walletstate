import type { WritableSignal } from '@angular/core';
import { applyEach, type FieldTree, form, validate } from '@angular/forms/signals';

import type { AssetId, BondTerms, BondTermsBody } from '../../api/generated';
import { normalizePercent } from '../deposits/deposit-form';
import { checkAmount } from '../entries/decimal';
import { shiftMonths } from '../format/months';

export { shiftMonths };

/** Coupons one set of terms can have; the server's limit. */
export const MaxCoupons = 400;

export type PaymentsPerYear = '1' | '2' | '4' | '12';
export const paymentsPerYear: readonly PaymentsPerYear[] = ['1', '2', '4', '12'];

export interface CouponModel {
  date: string;
  /** What the person typed; a decimal comma is fine. */
  amount: string;
}

/** The terms dialog's form. `rate` and `perYear` only feed «Згенерувати купони» and are never sent. */
export interface BondTermsModel {
  faceValue: string;
  faceAsset: string;
  issuedOn: string;
  maturesOn: string;
  coupons: CouponModel[];
  rate: string;
  perYear: PaymentsPerYear;
}

export const blankBondTerms = (faceAsset = ''): BondTermsModel => ({
  faceValue: '',
  faceAsset,
  issuedOn: '',
  maturesOn: '',
  coupons: [],
  rate: '',
  perYear: '2',
});

/** A stored amount as typed: the decimal comma. */
const typed = (value: string): string => value.replace('.', ',');

export function modelOfBond(t: BondTerms): BondTermsModel {
  return {
    faceValue: typed(t.faceValue),
    faceAsset: t.faceAsset,
    issuedOn: t.issuedOn,
    maturesOn: t.maturesOn,
    coupons: t.coupons.map((c) => ({ date: c.date, amount: typed(c.amount) })),
    rate: '',
    perYear: '2',
  };
}

/** A typed amount for the API, or the text itself when it is not one (the server then reports it). */
export const sent = (text: string): string => {
  const r = checkAmount(text);
  return r.ok ? r.value : text;
};

export function bondBody(m: BondTermsModel): BondTermsBody {
  return {
    faceValue: sent(m.faceValue),
    faceAsset: m.faceAsset as AssetId,
    issuedOn: m.issuedOn,
    maturesOn: m.maturesOn,
    coupons: m.coupons.map((c) => ({ date: c.date, amount: sent(c.amount) })),
  };
}

/** Decimal places of a typed amount; 0 when it has none or is not a number. */
function places(text: string): number {
  const r = checkAmount(text);
  return r.ok ? (r.value.split('.')[1]?.length ?? 0) : 0;
}

/** Decimal places an amount per unit (a coupon, a distribution) may have: the server's max(8, scale). */
export const perUnitPlaces = (scale: number): number => Math.max(8, scale);

/** `perUnit` checks an amount per unit against max(8, scale); otherwise the amount fits the scale itself. */
export function amountText(text: string, scale: number, perUnit = false): string | null {
  if (text.trim() === '') return $localize`:@@bond.amountRequired:Enter the amount.`;
  if (!checkAmount(text).ok) return $localize`:@@bond.amountFormat:Enter an amount above 0.`;
  if (perUnit) {
    const max = perUnitPlaces(scale);
    return places(text) > max
      ? $localize`:@@bond.amountPerUnitScale:At most ${max}:scale: decimal places per unit.`
      : null;
  }
  return places(text) > scale
    ? $localize`:@@bond.amountScale:At most ${scale}:scale: decimal places.`
    : null;
}

/** The form's checks: the rules the server applies, so most mistakes show before saving. `scale` is the face asset's. */
export function bondForm(
  model: WritableSignal<BondTermsModel>,
  scale: () => number,
): FieldTree<BondTermsModel> {
  return form(model, (p) => {
    validate(p.faceValue, ({ value }) => {
      const message = amountText(value(), scale());
      return message ? { kind: 'amount', message } : null;
    });
    validate(p.faceAsset, ({ value }) =>
      value() === ''
        ? { kind: 'required', message: $localize`:@@bond.faceAssetRequired:Choose an asset.` }
        : null,
    );
    validate(p.issuedOn, ({ value }) =>
      value() === ''
        ? { kind: 'required', message: $localize`:@@bond.dateRequired:Enter the date.` }
        : null,
    );
    validate(p.maturesOn, ({ value, valueOf }) => {
      if (value() === '')
        return { kind: 'required', message: $localize`:@@bond.dateRequired:Enter the date.` };
      const issued = valueOf(p.issuedOn);
      return issued !== '' && issued >= value()
        ? {
            kind: 'range',
            message: $localize`:@@bond.maturityBeforeIssue:Maturity must be after the issue date.`,
          }
        : null;
    });
    validate(p.coupons, ({ value }) =>
      value().length > MaxCoupons
        ? {
            kind: 'maxLength',
            message: $localize`:@@bond.couponsMax:At most ${MaxCoupons}:max: coupons.`,
          }
        : null,
    );
    applyEach(p.coupons, (coupon) => {
      validate(coupon.date, ({ value, valueOf }) => {
        if (value() === '')
          return { kind: 'required', message: $localize`:@@bond.dateRequired:Enter the date.` };
        const issued = valueOf(p.issuedOn);
        const matures = valueOf(p.maturesOn);
        if ((issued !== '' && value() <= issued) || (matures !== '' && value() > matures))
          return {
            kind: 'range',
            message: $localize`:@@bond.couponRange:The coupon date must be after the issue and no later than maturity.`,
          };
        return valueOf(p.coupons).filter((c) => c.date === value()).length > 1
          ? {
              kind: 'unique',
              message: $localize`:@@bond.couponTaken:There is already a coupon on this date.`,
            }
          : null;
      });
      validate(coupon.amount, ({ value }) => {
        const message = amountText(value(), scale(), true);
        return message ? { kind: 'amount', message } : null;
      });
    });
  });
}

/** Why the generator cannot run on these values, or null; the first problem wins. */
export function generateError(m: BondTermsModel): string | null {
  if (!checkAmount(m.faceValue).ok)
    return $localize`:@@bond.generateFace:Enter the face value first.`;
  if (m.issuedOn === '' || m.maturesOn === '' || m.issuedOn >= m.maturesOn)
    return $localize`:@@bond.generateDates:Enter the issue and maturity dates first.`;
  const rate = normalizePercent(m.rate);
  if (rate === null || /^0+(\.0+)?$/.test(rate))
    return $localize`:@@bond.generateRate:Enter the annual rate above 0, up to 4 decimals.`;
  return null;
}

/** `faceValue × rate / 100 / n`, rounded half up to `scale` places; `faceValue` and `rate` are decimal strings. */
export function couponAmount(faceValue: string, rate: string, n: number, scale: number): string {
  const f = /^(\d+)(?:\.(\d+))?$/.exec(faceValue);
  const r = /^(\d+)(?:\.(\d+))?$/.exec(rate);
  if (!f || !r) return '0';
  const fFraction = f[2] ?? '';
  const rFraction = r[2] ?? '';
  const numerator = BigInt((f[1] ?? '0') + fFraction) * BigInt((r[1] ?? '0') + rFraction);
  const denominator = 10n ** BigInt(fFraction.length + rFraction.length) * 100n * BigInt(n);
  const scaled = (2n * numerator * 10n ** BigInt(scale) + denominator) / (2n * denominator);
  const text = scaled.toString().padStart(scale + 1, '0');
  const whole = text.slice(0, text.length - scale);
  return scale > 0 ? `${whole}.${text.slice(text.length - scale)}` : whole;
}

export interface Generator {
  readonly faceValue: string;
  /** Percent per year, a decimal string. */
  readonly rate: string;
  readonly perYear: number;
  readonly issuedOn: string;
  readonly maturesOn: string;
  /** The face asset's decimal places. */
  readonly scale: number;
}

/**
 * The coupons of a bond: dates step back from maturity by 12 / n months while they fall after the issue date, each
 * paying `faceValue × rate / 100 / n`. Oldest first.
 */
export function generateCoupons(g: Generator): { date: string; amount: string }[] {
  const step = 12 / g.perYear;
  const amount = couponAmount(g.faceValue, g.rate, g.perYear, g.scale);
  const out: { date: string; amount: string }[] = [];
  for (let k = 0; out.length < MaxCoupons; k++) {
    const date = shiftMonths(g.maturesOn, -k * step);
    if (date <= g.issuedOn) break;
    out.push({ date, amount });
  }
  return out.reverse();
}

/** The generated coupons as rows of the form (amounts typed with a comma), or null while the inputs are not valid. */
export function generatedRows(m: BondTermsModel, scale: number): CouponModel[] | null {
  const face = checkAmount(m.faceValue);
  const rate = normalizePercent(m.rate);
  if (generateError(m) !== null || !face.ok || rate === null) return null;
  return generateCoupons({
    faceValue: face.value,
    rate,
    perYear: Number(m.perYear),
    issuedOn: m.issuedOn,
    maturesOn: m.maturesOn,
    scale,
  }).map((c) => ({ date: c.date, amount: typed(c.amount) }));
}
