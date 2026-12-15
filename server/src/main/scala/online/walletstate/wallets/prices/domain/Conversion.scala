package online.walletstate.wallets.prices.domain

import online.walletstate.wallets.api.{AssetId, PriceSource}

import java.math.MathContext
import java.time.Instant

/** A price as the conversion reads it, whatever its source. */
final case class Quote(base: AssetId, quote: AssetId, at: Instant, source: PriceSource, value: BigDecimal)

/** The conversion rule: identity, then the latest pair price, then one hop through the pivot, else nothing. */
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
      .map((q, direct) => if (direct) q.value else BigDecimal(java.math.BigDecimal.ONE.divide(q.value.bigDecimal, Precision)))
  }

  private def times(amount: BigDecimal, rate: BigDecimal): BigDecimal = BigDecimal(amount.bigDecimal.multiply(rate.bigDecimal))

  /** `amount` of `from` in `to`; empty when no price path exists. */
  def convert(amount: BigDecimal, from: AssetId, to: AssetId, at: Instant, pivot: Option[AssetId], quotes: Iterable[Quote]): Option[BigDecimal] =
    if (from == to) Some(amount)
    else
      rate(from, to, at, quotes).map(times(amount, _)).orElse {
        pivot.filter(p => p != from && p != to).flatMap { p =>
          for {
            first  <- rate(from, p, at, quotes)
            second <- rate(p, to, at, quotes)
          } yield times(times(amount, first), second)
        }
      }

  /** The directed pairs whose prices `convert` may read for `from` into `to`. */
  def pairsNeeded(from: AssetId, to: AssetId, pivot: Option[AssetId]): List[(AssetId, AssetId)] =
    if (from == to) Nil
    else {
      val legs = List((from, to)) ++ pivot.filter(p => p != from && p != to).toList.flatMap(p => List((from, p), (p, to)))
      legs.flatMap((a, b) => List((a, b), (b, a)))
    }
}
