package online.walletstate.marketdata.api

import online.walletstate.common.errors.Example
import online.walletstate.common.values.EnumCompanion
import online.walletstate.wallets.api.AssetType
import zio.*
import zio.schema.{DeriveSchema, Schema}

/** The fixed set of price jobs; each is written in code and loads the prices of one source. */
enum PriceJobKey {
  case NbuRates, CoinGecko, Inzhur, BondAccrual

  /** Whether the job keeps a list of the assets it loads; `NbuRates` takes every currency it finds. */
  def hasMapping: Boolean = this != PriceJobKey.NbuRates

  /** Whether each mapped asset has an id in the job's source. */
  def hasKey: Boolean = this == PriceJobKey.CoinGecko || this == PriceJobKey.Inzhur

  /** How many days back the source has prices: `None` is unlimited, `Some(0)` is today only. */
  def historyDays: Option[Int] = this match {
    case PriceJobKey.NbuRates    => None
    case PriceJobKey.CoinGecko   => Some(365)
    case PriceJobKey.Inzhur      => Some(0)
    case PriceJobKey.BondAccrual => None
  }

  def takesRange: Boolean = !historyDays.contains(0)

  /** The types of asset the job may be given; the types it loads for `NbuRates`. */
  def assetTypes: List[AssetType] = this match {
    case PriceJobKey.NbuRates    => List(AssetType.Fiat)
    case PriceJobKey.CoinGecko   => List(AssetType.Crypto)
    case PriceJobKey.Inzhur      => List(AssetType.Fund)
    case PriceJobKey.BondAccrual => List(AssetType.Bond)
  }
}

object PriceJobKey extends EnumCompanion[PriceJobKey] {
  given Schema[PriceJobKey]  = DeriveSchema.gen[PriceJobKey]
  given Example[PriceJobKey] = Example.of(PriceJobKey.CoinGecko)

  def parse(raw: String): IO[PriceJobNotFound, PriceJobKey] =
    ZIO.fromOption(values.find(_.toString == raw)).orElseFail(PriceJobNotFound(raw))
}
