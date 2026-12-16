package online.walletstate.wallets.prices.service

import zio.*
import zio.config.*
import zio.config.magnolia.deriveConfig

/** `pivots` are the `iso4217` identifiers, in order of preference, of the currencies that link assets with no price between them. */
final case class PricesConfig(pivots: List[String])

object PricesConfig {

  /** A comma-separated list: trimmed, upper-cased, with blanks and repeats dropped. */
  def parsePivots(raw: String): List[String] = raw.split(',').toList.map(_.trim.toUpperCase).filter(_.nonEmpty).distinct

  private final case class Raw(pivots: String)

  val config: Config[PricesConfig] =
    deriveConfig[Raw].mapKey(toKebabCase).nested("prices").map(raw => PricesConfig(parsePivots(raw.pivots)))

  val layer: ZLayer[Any, Config.Error, PricesConfig] = ZLayer(ZIO.config(config))
}
