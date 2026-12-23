package online.walletstate.wallets.api

import online.walletstate.common.context.WalletIO
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, Zone}
import zio.schema.{DeriveSchema, Schema}

import java.time.{Instant, LocalDate}

/** Which prices a conversion counts: all of them, or by market prices between global assets. */
enum PriceScope {
  case All, Market
}

object PriceScope extends EnumCompanion[PriceScope] {
  given Schema[PriceScope] = DeriveSchema.gen[PriceScope]

  /** The value of a query parameter, in lower case. */
  val parameter: Constraint[String, PriceScope] =
    Constraint.oneOf(values.map(_.toString.toLowerCase).toIndexedSeq*).map(raw => values.find(_.toString.equalsIgnoreCase(raw)).get)
}

/** An amount of an asset to convert. */
final case class Holding(asset: AssetId, amount: BigDecimal)

/**
 * The `amount` of `asset` valued in the target asset, or `value` empty when no price path exists: never zero. `ownPriced` says that the prices of the
 * scope gave no path and all prices did.
 */
final case class ConvertedAmount(asset: AssetId, amount: BigDecimal, value: Option[BigDecimal], ownPriced: Boolean)

/** An amount of an asset that belongs to a local day, to be converted at the end of that day. */
final case class DayHolding(day: LocalDate, asset: AssetId, amount: BigDecimal)

/** Conversion between assets with the prices visible to the current wallet. */
trait Prices {

  /** Converts every holding into `into` at `at`, keeping the order of `holdings`. */
  def convert(
      at: Instant,
      into: AssetId,
      holdings: List[Holding],
      scope: PriceScope = PriceScope.All
  ): WalletIO[AssetNotFound, List[ConvertedAmount]]

  /**
   * Converts every holding into `into` at the end of its local day in `zone`, or at `now` for today and later days, each exactly as `convert` would
   * at that instant, keeping the order of `holdings`. The prices are read once for the whole span of days.
   */
  def convertDays(
      now: Instant,
      zone: Zone,
      into: AssetId,
      holdings: List[DayHolding],
      scope: PriceScope = PriceScope.All
  ): WalletIO[AssetNotFound, List[ConvertedAmount]]
}
