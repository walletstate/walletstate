package online.walletstate.wallets

import online.walletstate.wallets.api.{AssetId, PriceSource}
import online.walletstate.wallets.prices.domain.{Conversion, PriceSeries, Quote, ScopedQuotes, Valued}
import zio.test.*

import java.time.Instant

object MarketConversionSpec extends ZIOSpecDefault {

  private val asset = (n: Long) => AssetId.fromLong(n)

  private val uah  = asset(1)
  private val usd  = asset(2)
  private val btc  = asset(3)
  private val fund = asset(4)
  private val bond = asset(5)
  private val flat = asset(100)

  private val global = Set(uah, usd, btc, fund, bond)

  private val t = Instant.parse("2026-03-10T10:00:00Z")

  private def before(seconds: Long): Instant = t.minusSeconds(seconds)

  private def quote(base: AssetId, quote: AssetId, value: String, source: PriceSource, at: Instant = before(60)) =
    Quote(base, quote, at, source, BigDecimal(value))

  // By the rule over the quotes and by the one over the sorted series, which must agree.
  private def valued(amount: String, from: AssetId, to: AssetId, quotes: List[Quote]): List[Valued] = {
    val scoped                    = ScopedQuotes.market(quotes, global)
    val pivots                    = List(usd, uah)
    def one(prices: List[Quote])  = Conversion.convert(BigDecimal(amount), from, to, t, pivots, prices)
    def many(prices: List[Quote]) = PriceSeries(prices).convert(BigDecimal(amount), from, to, t, pivots)
    List(Valued.of(one(scoped.counted), scoped.fallback.flatMap(one)), Valued.of(many(scoped.counted), scoped.fallback.flatMap(many)))
  }

  private def both(value: Option[BigDecimal], ownPriced: Boolean) = List.fill(2)(Valued(value, ownPriced))

  def spec =
    suite("Conversion by market prices")(
      test("Own exchange left out") {
        val quotes = List(
          quote(usd, uah, "41.5", PriceSource.Market, before(120)),
          quote(usd, uah, "42.3", PriceSource.Derived)
        )
        assertTrue(valued("100", usd, uah, quotes) == both(Some(BigDecimal(4150)), false))
      },
      test("Manual price of a global asset left out") {
        val quotes = List(quote(fund, uah, "100", PriceSource.Market, before(120)), quote(fund, uah, "110", PriceSource.Manual))
        assertTrue(valued("1", fund, uah, quotes) == both(Some(BigDecimal(100)), false))
      },
      test("Market path before an own pair price") {
        val quotes = List(
          quote(btc, usd, "90000", PriceSource.Market),
          quote(usd, uah, "41.5", PriceSource.Market),
          quote(btc, uah, "3000000", PriceSource.Derived)
        )
        assertTrue(valued("0.1", btc, uah, quotes) == both(Some(BigDecimal(373500)), false))
      },
      test("Custom asset through a market rate") {
        val quotes = List(
          quote(flat, usd, "80000", PriceSource.Manual),
          quote(usd, uah, "41.5", PriceSource.Market, before(120)),
          quote(usd, uah, "42.3", PriceSource.Derived)
        )
        assertTrue(valued("1", flat, uah, quotes) == both(Some(BigDecimal(3320000)), false))
      },
      test("No market price") {
        val quotes = List(quote(bond, uah, "1050", PriceSource.Derived))
        assertTrue(valued("10", bond, uah, quotes) == both(Some(BigDecimal(10500)), true))
      },
      test("No price at all") {
        val later = List(quote(bond, uah, "1050", PriceSource.Market, t.plusSeconds(1)))
        assertTrue(valued("10", bond, uah, Nil) == both(None, false), valued("10", bond, uah, later) == both(None, false))
      },
      test("The target asset itself is never valued by own prices") {
        assertTrue(valued("7", uah, uah, Nil) == both(Some(BigDecimal(7)), false))
      }
    )
}
