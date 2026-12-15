package online.walletstate.wallets.api

import online.walletstate.common.context.WalletIO

import java.time.Instant

/** An amount of an asset to convert. */
final case class Holding(asset: AssetId, amount: BigDecimal)

/** The `amount` of `asset` valued in the target asset, or `value` empty when no price path exists: never zero. */
final case class ConvertedAmount(asset: AssetId, amount: BigDecimal, value: Option[BigDecimal])

/** Conversion between assets with the prices visible to the current wallet. */
trait Prices {

  /** Converts every holding into `into` at `at`, keeping the order of `holdings`. */
  def convert(at: Instant, into: AssetId, holdings: List[Holding]): WalletIO[AssetNotFound, List[ConvertedAmount]]
}
