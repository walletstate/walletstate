package online.walletstate.wallets.api

import online.walletstate.common.validation.{Constraint, Rule, Validator}
import zio.prelude.Validation

object DistributionBodyValidation {

  private val payment: Validator[DistributionPaymentBody, DistributionPayment] =
    Validator(
      Validator.field("recordDate", (p: DistributionPaymentBody) => p.recordDate, Constraint.optional(ApiDates.constraint)),
      Validator.field("payDate", (p: DistributionPaymentBody) => p.payDate, ApiDates.constraint),
      Validator.field("amount", (p: DistributionPaymentBody) => p.amount, DistributionAmount.constraint),
      Validator[DistributionPaymentBody, AssetId](Nil, p => Validation.succeed(p.asset))
    )(DistributionPayment.apply).ensure[DistributionPaymentBody]("recordDate", Rule.Matches("payDate"))(p =>
      (for {
        record <- p.recordDate.flatMap(ApiDates.parsed)
        pay    <- ApiDates.parsed(p.payDate)
      } yield !record.isAfter(pay)).getOrElse(true)
    )

  val distributions: Validator[DistributionsBody, DistributionsData] =
    Validator(
      Validator.field("frequency", (b: DistributionsBody) => b.frequency, Frequency.constraint),
      Validator.field(
        "payments",
        (b: DistributionsBody) => b.payments,
        Constraint.size[DistributionPaymentBody](maxLength = DistributionsData.MaxPayments)
      ),
      Validator.each("payments", (b: DistributionsBody) => b.payments, payment),
      Validator.unique("payments", (b: DistributionsBody) => b.payments, (p: DistributionPaymentBody) => p.payDate.trim, ".payDate")
    )((frequency, _, payments, _) => DistributionsData(frequency, payments))
}
