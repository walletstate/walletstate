package online.walletstate.wallets.prices.domain

import online.walletstate.wallets.api.{AssetId, PriceSource}

import java.math.MathContext
import java.time.Instant

/** A price as the conversion reads it, whatever its source. */
final case class Quote(base: AssetId, quote: AssetId, at: Instant, source: PriceSource, value: BigDecimal)

/**
 * The prices a conversion reads: those it counts and, only when some are left out, all of them to fall back on. The fallback is for a whole
 * conversion and never for one leg of it, so a counted path through pivots beats a left out price of the pair.
 */
final case class ScopedQuotes(counted: List[Quote], fallback: Option[List[Quote]])

object ScopedQuotes {

  def all(quotes: List[Quote]): ScopedQuotes = ScopedQuotes(quotes, None)

  /** By market prices: a price between two assets of `global` counts only from the market, one of a custom asset has no market to come from. */
  def market(quotes: List[Quote], global: Set[AssetId]): ScopedQuotes =
    ScopedQuotes(
      quotes.filter(q => q.source == PriceSource.Market || !global.contains(q.base) || !global.contains(q.quote)),
      Some(quotes)
    )
}

/** What a conversion gave, and whether only the left out prices could give it. */
final case class Valued(value: Option[BigDecimal], ownPriced: Boolean)

object Valued {

  def of(counted: Option[BigDecimal], fallback: => Option[BigDecimal]): Valued =
    counted match {
      case Some(_) => Valued(counted, ownPriced = false)
      case None    =>
        val own = fallback
        Valued(own, own.isDefined)
    }
}

/** The conversion rule: identity, then the latest pair price, then one pivot, then two, else nothing. */
object Conversion {
  private val Precision = MathContext.DECIMAL128

  private def strength(source: PriceSource): Int = source match {
    case PriceSource.Market  => 0
    case PriceSource.Derived => 1
    case PriceSource.Manual  => 2
  }

  /** How many units of `to` one unit of `from` is worth at `at`: the latest price at or before it, direct or inverse. */
  def rate(from: AssetId, to: AssetId, at: Instant, quotes: Iterable[Quote]): Option[BigDecimal] = {
    val candidates = quotes.iterator.filter(!_.at.isAfter(at)).flatMap { q =>
      if (q.base == from && q.quote == to) Some((q, true))
      else if (q.base == to && q.quote == from) Some((q, false))
      else None
    }
    candidates
      .maxByOption((q, direct) => (q.at.getEpochSecond, q.at.getNano, strength(q.source), if (direct) 1 else 0))
      .map(oriented)
  }

  /** The price of a quote read in the direction asked for: as it is when direct, else its inverse. */
  def oriented(quote: Quote, direct: Boolean): BigDecimal =
    if (direct) quote.value else BigDecimal(java.math.BigDecimal.ONE.divide(quote.value.bigDecimal, Precision))

  /** The order in which two quotes of one pair compete: the later instant, then the stronger source. */
  val quoteOrder: Ordering[Quote] = Ordering.by(q => (q.at, strength(q.source)))

  private def times(amount: BigDecimal, rate: BigDecimal): BigDecimal = BigDecimal(amount.bigDecimal.multiply(rate.bigDecimal))

  /** The pivots that are neither side of the conversion, in their configured order. */
  private def usable(from: AssetId, to: AssetId, pivots: List[AssetId]): List[AssetId] =
    pivots.distinct.filter(p => p != from && p != to)

  /** `amount` of `from` in `to`; empty when no price path exists. */
  def convert(amount: BigDecimal, from: AssetId, to: AssetId, at: Instant, pivots: List[AssetId], quotes: Iterable[Quote]): Option[BigDecimal] =
    convertBy(amount, from, to, pivots)(rate(_, _, at, quotes))

  /** `amount` of `from` in `to` with the rate of a pair given by `leg`: direct, else through one pivot, else through two. */
  def convertBy(amount: BigDecimal, from: AssetId, to: AssetId, pivots: List[AssetId])(
      leg: (AssetId, AssetId) => Option[BigDecimal]
  ): Option[BigDecimal] =
    if (from == to) Some(amount)
    else {

      def direct = leg(from, to).map(times(amount, _))

      val usablePivots = usable(from, to, pivots)

      def onePivot = usablePivots.iterator.flatMap { p =>
        for {
          first  <- leg(from, p)
          second <- leg(p, to)
        } yield times(times(amount, first), second)
      }.nextOption()

      def twoPivots = (for {
        p1     <- usablePivots.iterator
        p2     <- usablePivots.iterator if p2 != p1
        result <- for {
          first  <- leg(from, p1)
          middle <- leg(p1, p2)
          last   <- leg(p2, to)
        } yield times(times(times(amount, first), middle), last)
      } yield result).nextOption()

      direct.orElse(onePivot).orElse(twoPivots)
    }

  /** The directed pairs whose prices `convert` may read for `from` into `to`. */
  def pairsNeeded(from: AssetId, to: AssetId, pivots: List[AssetId]): List[(AssetId, AssetId)] =
    if (from == to) Nil
    else {
      val ps   = usable(from, to, pivots)
      val legs = List((from, to)) ++ ps.flatMap(p => List((from, p), (p, to))) ++
        (for { p1 <- ps; p2 <- ps if p1 != p2 } yield (p1, p2))
      legs.flatMap((a, b) => List((a, b), (b, a))).distinct
    }
}
