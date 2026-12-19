package online.walletstate.wallets.prices.domain

import online.walletstate.wallets.api.AssetId

import java.time.Instant

/**
 * The prices of a span sorted per pair, so the rate at any instant of it is a binary search. It answers as `Conversion.rate` does: the latest price
 * at or before the instant, direct or inverse, the stronger source and the direct one winning ties.
 */
final class PriceSeries private (byPair: Map[(AssetId, AssetId), Array[Quote]]) {

  private def latest(base: AssetId, quote: AssetId, at: Instant): Option[Quote] =
    byPair.get((base, quote)).flatMap { quotes =>
      var low  = 0
      var high = quotes.length
      while (low < high) {
        val middle = (low + high) >>> 1
        if (quotes(middle).at.isAfter(at)) high = middle else low = middle + 1
      }
      Option.when(low > 0) {
        var first = low - 1
        while (first > 0 && Conversion.quoteOrder.equiv(quotes(first - 1), quotes(first))) first -= 1
        quotes(first)
      }
    }

  /** How many units of `to` one unit of `from` is worth at `at`. */
  def rate(from: AssetId, to: AssetId, at: Instant): Option[BigDecimal] = {
    val direct  = latest(from, to, at)
    val inverse = latest(to, from, at)
    (direct, inverse) match {
      case (Some(d), Some(i)) => if (Conversion.quoteOrder.gteq(d, i)) Some(Conversion.oriented(d, true)) else Some(Conversion.oriented(i, false))
      case (Some(d), None)    => Some(Conversion.oriented(d, true))
      case (None, Some(i))    => Some(Conversion.oriented(i, false))
      case _                  => None
    }
  }

  /** `amount` of `from` in `to` at `at`, as `Conversion.convert` would give it over the same prices. */
  def convert(amount: BigDecimal, from: AssetId, to: AssetId, at: Instant, pivots: List[AssetId]): Option[BigDecimal] =
    Conversion.convertBy(amount, from, to, pivots)(rate(_, _, at))
}

object PriceSeries {
  def apply(quotes: Iterable[Quote]): PriceSeries =
    new PriceSeries(quotes.toList.groupBy(q => (q.base, q.quote)).view.mapValues(_.sorted(using Conversion.quoteOrder).toArray).toMap)
}
