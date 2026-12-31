package online.walletstate.wallets.api

import online.walletstate.wallets.api.EntryId
import online.walletstate.common.errors.Example
import online.walletstate.common.ids.{IdCompanion, WalletId}
import online.walletstate.common.paging.{CursorKey, Page, PageRequest}
import online.walletstate.common.validation.Rule
import online.walletstate.common.values.{DecimalCompanion, EnumCompanion}
import zio.schema.{DeriveSchema, Schema}

import java.time.{Instant, LocalDate}
import java.time.temporal.ChronoUnit

opaque type PriceId = Long
object PriceId extends IdCompanion[PriceId]

/** How many units of the quote asset one unit of the base asset is worth; positive, JSON string. */
opaque type PriceValue = BigDecimal

object PriceValue extends DecimalCompanion[PriceValue](Some(Rule.Positive), _.signum > 0) {
  given Example[PriceValue] = Example.of(BigDecimal("41.52"))
}

enum PriceSource {
  case Market, Manual, Derived
}

object PriceSource extends EnumCompanion[PriceSource] {
  given Schema[PriceSource] = DeriveSchema.gen[PriceSource]
}

/** A stored price (the `prices` row): `walletId` is empty for a market price and never leaves the server. */
final case class Price(id: PriceId, walletId: Option[WalletId], baseId: AssetId, quoteId: AssetId, at: Instant, value: PriceValue) {
  def source: PriceSource = if (walletId.isEmpty) PriceSource.Market else PriceSource.Manual
}

/** A price body that passed validation. */
final case class PriceData(base: AssetId, quote: AssetId, at: Instant, value: PriceValue)

/** `id` is empty for a derived price, `entry` is set for it only. */
final case class PriceView(
    id: Option[PriceId],
    base: AssetId,
    quote: AssetId,
    at: Instant,
    value: PriceValue,
    source: PriceSource,
    entry: Option[EntryId]
)

object PriceView {
  def of(p: Price): PriceView = PriceView(Some(p.id), p.baseId, p.quoteId, p.at, p.value, p.source, None)

  given Schema[PriceView]       = DeriveSchema.gen[PriceView]
  given Schema[Page[PriceView]] = Page.schema[PriceView]("PricePage")
}

/** A position in the price list, newest first: the instant, the source rank and the price id (the entry id for a derived price). */
final case class PriceKey(at: Instant, sourceRank: Int, ref: Long)

object PriceKey {
  given CursorKey[PriceKey] = new CursorKey[PriceKey] {
    def encode(key: PriceKey): String = s"${ChronoUnit.MICROS.between(Instant.EPOCH, key.at)}:${key.sourceRank}:${key.ref}"

    def decode(raw: String): Option[PriceKey] =
      raw.split(':') match {
        case Array(micros, rank, ref) =>
          for {
            m <- micros.toLongOption
            r <- rank.toIntOption.filter(_ >= 0)
            i <- ref.toLongOption
          } yield PriceKey(Instant.EPOCH.plus(m, ChronoUnit.MICROS), r, i)
        case _ => None
      }
  }

  given Ordering[PriceKey] = Ordering.by(k => (k.at.getEpochSecond, k.at.getNano, k.sourceRank, k.ref))

  /** Within one instant a manual price comes first, then a derived one, then a market one. */
  def rankOf(source: PriceSource): Int = source match {
    case PriceSource.Market  => 0
    case PriceSource.Derived => 1
    case PriceSource.Manual  => 2
  }
}

/** A valid list request: the prices of `asset` from `sources`, optionally only those against `counter`. */
final case class PriceFilter(asset: AssetId, counter: Option[AssetId], sources: Set[PriceSource], page: PageRequest[PriceKey])

object PriceFilter {
  val DefaultLimit: Int = 50
  val MaxLimit: Int     = 100
}

/** A valid series request. */
final case class PriceSeriesFilter(
    asset: AssetId,
    counter: Option[AssetId],
    sources: Set[PriceSource],
    from: Option[LocalDate],
    to: Option[LocalDate]
)

/** A valid request for the market price list: every given condition holds, `[from, to)` bounds the instant. */
final case class MarketPriceFilter(
    asset: Option[AssetId],
    counter: Option[AssetId],
    bases: List[AssetId],
    quotes: List[AssetId],
    from: Option[Instant],
    to: Option[Instant],
    page: PageRequest[PriceKey]
)

object MarketPriceFilter {
  val MaxSideIds: Int = 50
}
