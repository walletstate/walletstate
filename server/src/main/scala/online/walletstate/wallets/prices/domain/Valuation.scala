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

final case class AccountValuation(account: AccountId, total: Total, unconverted: List[UnconvertedAmount], ownPriced: List[AssetId])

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
