package online.walletstate.wallets

import online.walletstate.wallets.api.{AssetId, PriceSource}
import online.walletstate.wallets.prices.domain.{Conversion, PriceSeries, Quote}
import zio.test.*

import java.time.Instant

object PriceSeriesSpec extends ZIOSpecDefault {

  private val asset = (n: Long) => AssetId.fromLong(n)

  private val uah  = asset(1)
  private val usd  = asset(2)
  private val flat = asset(3)

  private def at(s: String): Instant = Instant.parse(s)

  private val genAsset = Gen.fromIterable((1L to 5L).map(asset))

  private val genQuote: Gen[Any, Quote] =
    for {
      pair  <- genAsset.zip(genAsset).filter((a, b) => a != b)
      time  <- Gen.long(0, 20).map(Instant.ofEpochSecond)
      kind  <- Gen.fromIterable(PriceSource.values.toList)
      value <- Gen.int(1, 1000).map(n => BigDecimal(n) / 8)
    } yield Quote(pair._1, pair._2, time, kind, value)

  // The same pair, instant and source is one price.
  private val genQuotes: Gen[Any, List[Quote]] =
    Gen.listOfBounded(0, 30)(genQuote).map(_.distinctBy(q => (q.base, q.quote, q.at, q.source)))

  def spec =
    suite("Price series")(
      test("The same as one by one") {
        check(genQuotes, Gen.listOfBounded(0, 3)(genAsset), genAsset, genAsset, Gen.long(0, 22).map(Instant.ofEpochSecond)) {
          (quotes, pivots, from, to, instant) =>
            val series = PriceSeries(quotes)
            assertTrue(
              series.convert(BigDecimal(7), from, to, instant, pivots) == Conversion.convert(BigDecimal(7), from, to, instant, pivots, quotes),
              series.rate(from, to, instant) == Conversion.rate(from, to, instant, quotes)
            )
        }
      },
      test("Price before the span") {
        val series = PriceSeries(List(Quote(usd, uah, at("2026-10-01T08:00:00Z"), PriceSource.Manual, BigDecimal(41))))
        val first  = series.convert(BigDecimal(100), usd, uah, at("2026-11-05T21:59:59.999999Z"), Nil)
        val second = series.convert(BigDecimal(100), usd, uah, at("2026-11-20T21:59:59.999999Z"), Nil)
        assertTrue(first.contains(BigDecimal(4100)), second.contains(BigDecimal(4100)))
      },
      test("First price inside the span") {
        val series = PriceSeries(List(Quote(flat, uah, at("2026-11-10T08:00:00Z"), PriceSource.Manual, BigDecimal(2000000))))
        val before = series.convert(BigDecimal(1), flat, uah, at("2026-11-05T21:59:59.999999Z"), Nil)
        val after  = series.convert(BigDecimal(1), flat, uah, at("2026-11-15T21:59:59.999999Z"), Nil)
        assertTrue(before.isEmpty, after.contains(BigDecimal(2000000)))
      },
      test("A price of a later instant is never used") {
        val series = PriceSeries(
          List(
            Quote(usd, uah, at("2026-11-01T08:00:00Z"), PriceSource.Manual, BigDecimal(40)),
            Quote(usd, uah, at("2026-11-02T08:00:00Z"), PriceSource.Manual, BigDecimal(50))
          )
        )
        assertTrue(series.rate(usd, uah, at("2026-11-01T21:59:59Z")).contains(BigDecimal(40)))
      },
      test("The stronger source and the direct price win a tie") {
        val t      = at("2026-11-01T08:00:00Z")
        val series = PriceSeries(
          List(
            Quote(usd, uah, t, PriceSource.Market, BigDecimal(40)),
            Quote(usd, uah, t, PriceSource.Manual, BigDecimal(41)),
            Quote(uah, usd, t, PriceSource.Manual, BigDecimal(2))
          )
        )
        assertTrue(series.rate(usd, uah, t).contains(BigDecimal(41)))
      }
    )
}
