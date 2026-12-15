package online.walletstate.wallets.api

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.Rule
import online.walletstate.common.values.DecimalCompanion
import zio.schema.{DeriveSchema, Schema}

import java.time.LocalDate

/** A face value or a coupon per unit: above zero; JSON string. */
opaque type BondAmount = BigDecimal

object BondAmount extends DecimalCompanion[BondAmount](Some(Rule.Positive), _.signum > 0) {
  given Example[BondAmount] = Example.of(BigDecimal("82.85"))
}

/** The coupon per unit paid on `date`. */
final case class Coupon(date: LocalDate, amount: BondAmount)

object Coupon {
  given Schema[Coupon] = DeriveSchema.gen[Coupon]
}

/** A terms body that passed validation; `coupons` keep the order of the body, so that errors name the index the client sent. */
final case class BondTermsData(faceValue: BondAmount, faceAsset: AssetId, issuedOn: LocalDate, maturesOn: LocalDate, coupons: List[Coupon])

object BondTermsData {
  val MaxCoupons: Int = 400
}

/** The terms of a `Bond` asset, the same for every holder. */
final case class BondTerms(
    asset: AssetId,
    faceValue: BondAmount,
    faceAsset: AssetId,
    issuedOn: LocalDate,
    maturesOn: LocalDate,
    coupons: List[Coupon]
)

object BondTerms {
  given Schema[BondTerms] = DeriveSchema.gen[BondTerms]
}
