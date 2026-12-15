package online.walletstate.wallets.api

import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import zio.prelude.Validation

import java.time.LocalDate

object BondBodyValidation {

  private val date = ApiDates.constraint

  private def parsed(raw: String): Option[LocalDate] = ApiDates.parsed(raw)

  private val coupon: Validator[CouponBody, Coupon] =
    Validator(
      Validator.field("date", (c: CouponBody) => c.date, date),
      Validator.field("amount", (c: CouponBody) => c.amount, BondAmount.constraint)
    )(Coupon.apply)

  // A coupon is paid after the issue and by the maturity; checked only when those two dates are themselves valid.
  private val couponsWithinTerm: Validator[BondTermsBody, Unit] =
    Validator(
      List(FieldViolation("coupons[].date", Rule.Matches("maturesOn"))),
      b => {
        val outside = for {
          issued  <- parsed(b.issuedOn).toList
          matures <- parsed(b.maturesOn).toList if issued.isBefore(matures)
          (c, i)  <- b.coupons.zipWithIndex
          day     <- parsed(c.date).toList if !day.isAfter(issued) || day.isAfter(matures)
        } yield FieldViolation(s"coupons[$i].date", Rule.Matches("maturesOn"))
        Validation.validateAll(outside.map(Validation.fail(_))).unit
      }
    )

  private val coupons: Validator[BondTermsBody, List[Coupon]] =
    Validator(
      Validator.field("coupons", (b: BondTermsBody) => b.coupons, Constraint.size[CouponBody](maxLength = BondTermsData.MaxCoupons)),
      Validator.each("coupons", (b: BondTermsBody) => b.coupons, coupon),
      Validator.unique("coupons", (b: BondTermsBody) => b.coupons, (c: CouponBody) => c.date.trim, ".date"),
      couponsWithinTerm
    )((_, cs, _, _) => cs)

  val terms: Validator[BondTermsBody, BondTermsData] =
    Validator(
      Validator.field("faceValue", (b: BondTermsBody) => b.faceValue, BondAmount.constraint),
      Validator[BondTermsBody, AssetId](Nil, b => Validation.succeed(b.faceAsset)),
      Validator(
        Validator.field("issuedOn", (b: BondTermsBody) => b.issuedOn, date),
        Validator.field("maturesOn", (b: BondTermsBody) => b.maturesOn, date)
      )((issued, matures) => (issued, matures)),
      coupons
    ) { case (value, asset, (issued, matures), cs) => BondTermsData(value, asset, issued, matures, cs) }
      .ensure[BondTermsBody]("maturesOn", Rule.Matches("issuedOn"))(b =>
        (for { i <- parsed(b.issuedOn); m <- parsed(b.maturesOn) } yield i.isBefore(m)).getOrElse(true)
      )
}
