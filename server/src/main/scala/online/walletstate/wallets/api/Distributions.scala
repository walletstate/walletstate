package online.walletstate.wallets.api

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.Rule
import online.walletstate.common.values.{DecimalCompanion, EnumCompanion}
import zio.schema.{DeriveSchema, Schema}

import java.time.LocalDate

enum Frequency {
  case Monthly, Quarterly, SemiAnnual, Annual, Irregular
}

object Frequency extends EnumCompanion[Frequency] {
  given Schema[Frequency] = DeriveSchema.gen[Frequency]
}

/** A distribution or a dividend per unit: above zero; JSON string. */
opaque type DistributionAmount = BigDecimal

object DistributionAmount extends DecimalCompanion[DistributionAmount](Some(Rule.Positive), _.signum > 0) {
  given Example[DistributionAmount] = Example.of(BigDecimal("1.10"))
}

/** The amount per unit paid on `payDate` to the holders at the end of `recordDate`, in `asset`. */
final case class DistributionPayment(recordDate: Option[LocalDate], payDate: LocalDate, amount: DistributionAmount, asset: AssetId)

object DistributionPayment {
  given Schema[DistributionPayment] = DeriveSchema.gen[DistributionPayment]
}

/** A distributions body that passed validation; `payments` keep the order of the body, so that errors name the index the client sent. */
final case class DistributionsData(frequency: Frequency, payments: List[DistributionPayment])

object DistributionsData {
  val MaxPayments: Int = 600
}

/** The announced payments of a `Fund` or `Stock` asset, the same for every holder; `payments` are ordered by `payDate`. */
final case class Distributions(asset: AssetId, frequency: Frequency, payments: List[DistributionPayment])

object Distributions {
  given Schema[Distributions] = DeriveSchema.gen[Distributions]
}
