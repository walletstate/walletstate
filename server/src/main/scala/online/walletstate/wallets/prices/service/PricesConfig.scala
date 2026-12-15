package online.walletstate.wallets.prices.service

import zio.*
import zio.config.*
import zio.config.magnolia.deriveConfig

/** `pivot` is the `iso4217` identifier of the currency that links assets with no price between them. */
final case class PricesConfig(pivot: String)

object PricesConfig {
  val config: Config[PricesConfig] = deriveConfig[PricesConfig].mapKey(toKebabCase).nested("prices")

  val layer: ZLayer[Any, Config.Error, PricesConfig] = ZLayer(ZIO.config(config))
}
