package online.walletstate.wallets.prices.domain

import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.entries.domain.Total
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** A balance that has no price path to the target asset. */
final case class UnconvertedAmount(asset: AssetId, amount: Total)

object UnconvertedAmount {
  given Schema[UnconvertedAmount] = DeriveSchema.gen[UnconvertedAmount]
}

/** A balance of one asset and what it is worth in the target asset; no value without a price path. */
final case class ValuedAmount(asset: AssetId, amount: Total, value: Option[Total])

object ValuedAmount {
  given Schema[ValuedAmount] = DeriveSchema.gen[ValuedAmount]
}

final case class AccountValuation(
    account: AccountId,
    total: Total,
    unconverted: List[UnconvertedAmount],
    ownPriced: List[AssetId],
    assets: List[ValuedAmount]
)

object AccountValuation {
  given Schema[AccountValuation] = DeriveSchema.gen[AccountValuation]
}

final case class Valuation(
    asset: AssetId,
    at: Instant,
    total: Total,
    unconverted: List[UnconvertedAmount],
    ownPriced: List[AssetId],
    accounts: List[AccountValuation]
)

object Valuation {
  given Schema[Valuation] = DeriveSchema.gen[Valuation]
}
