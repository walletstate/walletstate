import type { PaymentType, SubjectKind } from '../../api/generated';

/** «Купон», «Погашення», «Виплата» and «Дивіденд» as column and dialog texts. */
export function paymentTypeText(type: PaymentType): string {
  switch (type) {
    case 'Coupon':
      return $localize`:@@holding.typeCoupon:Coupon`;
    case 'Redemption':
      return $localize`:@@holding.typeRedemption:Redemption`;
    case 'Distribution':
      return $localize`:@@holding.typeDistribution:Distribution`;
    case 'Dividend':
      return $localize`:@@holding.typeDividend:Dividend`;
  }
}

/** «купон», «погашення», «виплата» and «дивіденд» as the small pills and the row notes. */
export function paymentKindText(type: PaymentType): string {
  switch (type) {
    case 'Coupon':
      return $localize`:@@holding.kindCoupon:coupon`;
    case 'Redemption':
      return $localize`:@@holding.kindRedemption:redemption`;
    case 'Distribution':
      return $localize`:@@holding.kindDistribution:distribution`;
    case 'Dividend':
      return $localize`:@@holding.kindDividend:dividend`;
  }
}

/** The kinds of subject that hold a security paying income. */
export const holdingKinds: readonly SubjectKind[] = ['Bond', 'Fund', 'Stock'];

/** «Облігація», «Фонд» or «Акція»: what a holding of the kind holds. */
export function holdingKindText(kind: 'Bond' | 'Fund' | 'Stock'): string {
  switch (kind) {
    case 'Fund':
      return $localize`:@@holding.fund:Fund`;
    case 'Stock':
      return $localize`:@@holding.stock:Stock`;
    case 'Bond':
      return $localize`:@@holding.bond:Bond`;
  }
}

/** Whether a kind pays distributions or dividends per unit (a fund or a stock), not coupons. */
export const paysDistributions = (kind: SubjectKind | undefined): boolean =>
  kind === 'Fund' || kind === 'Stock';

/** A number of units as «30 шт.»; fractions only when there are some. */
export function unitsText(units: string): string {
  const n = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 8 }).format(
    units as Intl.StringNumericLiteral,
  );
  return $localize`:@@holding.units:${n}:units: pcs`;
}

/** Units as a plain number for a column headed «Шт.»: fractions only when there are some. */
export const unitsNumber = (units: string): string =>
  new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 8 }).format(
    units as Intl.StringNumericLiteral,
  );
