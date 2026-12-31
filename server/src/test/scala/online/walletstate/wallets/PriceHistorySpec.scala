package online.walletstate.wallets

import online.walletstate.wallets.api.{AssetId, EntryId, PriceSource, SeriesPeriod, SeriesStep}
import online.walletstate.wallets.prices.domain.{Observation, PriceHistory, PricedPair, Quote}
import zio.test.*

import java.time.{Instant, LocalDate, ZoneId}

object PriceHistorySpec extends ZIOSpecDefault {

  private val asset = (n: Long) => AssetId.fromLong(n)
  private val fund  = asset(1)
  private val uah   = asset(2)
  private val usd   = asset(3)

  private val zone = ZoneId.of("Europe/Kyiv")
  private val all  = PriceSource.values.toSet

  private def at(s: String): Instant    = Instant.parse(s)
  private def day(s: String): LocalDate = LocalDate.parse(s)

  private def market(time: String, value: String, base: AssetId = fund, quote: AssetId = uah) =
    Observation(Quote(base, quote, at(time), PriceSource.Market, BigDecimal(value)), None)

  private def derived(time: String, value: String, base: AssetId = fund, quote: AssetId = uah) =
    Observation(Quote(base, quote, at(time), PriceSource.Derived, BigDecimal(value)), Some(EntryId.fromLong(77L)))

  private def points(period: SeriesPeriod, found: List[Observation], chosen: Set[PriceSource] = all, of: AssetId = fund) =
    PriceHistory.points(of, chosen, PriceHistory.step(Some(period)), period, zone, found)

  private def shown(found: List[online.walletstate.wallets.prices.domain.PricePoint]) =
    found.map(p => (p.from.toString, p.to.toString, p.value.value.bigDecimal.stripTrailingZeros.toPlainString, p.source))

  private def december(from: Int, to: Int) = SeriesPeriod(LocalDate.of(2026, 12, from), LocalDate.of(2026, 12, to))

  def spec =
    suite("Price history")(
      test("Last price of a day") {
        val found = List(
          market("2026-11-30T22:00:00Z", "100"),
          market("2026-12-01T22:00:00Z", "101"),
          derived("2026-12-02T12:00:00Z", "103")
        )
        val result = points(december(1, 2), found)
        assertTrue(
          shown(result) == List(("2026-12-01", "2026-12-01", "100", PriceSource.Market), ("2026-12-02", "2026-12-02", "103", PriceSource.Derived)),
          result.map(_.entry) == List(None, Some(EntryId.fromLong(77L))),
          shown(points(december(1, 2), found, Set(PriceSource.Market))).map(_._3) == List("100", "101")
        )
      },
      test("Among prices of one instant the stronger source and then the direct price win") {
        val time   = "2026-12-01T10:00:00Z"
        val manual = Observation(Quote(uah, fund, at(time), PriceSource.Manual, BigDecimal("0.5")), None)
        val own    = Observation(Quote(fund, uah, at(time), PriceSource.Manual, BigDecimal(3)), None)
        assertTrue(
          shown(points(december(1, 1), List(market(time, "1"), derived(time, "4"), manual))).map(_._3) == List("2"),
          shown(points(december(1, 1), List(manual, own))).map(_._3) == List("3"),
          shown(points(december(1, 1), List(own, manual))).map(_._3) == List("3")
        )
      },
      test("Days without a price") {
        val found = List(market("2026-12-01T10:00:00Z", "100"), market("2026-12-10T10:00:00Z", "110"))
        assertTrue(shown(points(december(1, 15), found)).map(p => (p._1, p._3)) == List("2026-12-01" -> "100", "2026-12-10" -> "110"))
      },
      test("Stored the other way round") {
        val found = List(
          market("2026-12-01T10:00:00Z", "40", base = usd, quote = uah),
          derived("2026-12-02T10:00:00Z", "0.02", base = uah, quote = usd)
        )
        val result  = points(december(1, 2), found, of = usd)
        val opening = PriceHistory.opening(usd, all, found)
        assertTrue(shown(result).map(_._3) == List("40", "50"), opening.map(_.value.value).contains(BigDecimal(50)))
      },
      test("Long history") {
        val year  = SeriesPeriod(day("2026-01-01"), day("2026-12-31"))
        val three = SeriesPeriod(day("2024-01-01"), day("2026-12-31"))
        val found = List(market("2026-11-30T10:00:00Z", "1"), market("2026-12-02T10:00:00Z", "2"), market("2026-12-06T10:00:00Z", "3"))
        val weeks = points(three, found)
        assertTrue(
          PriceHistory.step(Some(year)) == SeriesStep.Day,
          PriceHistory.step(Some(three)) == SeriesStep.Week,
          PriceHistory.step(None) == SeriesStep.Day,
          PriceHistory.step(Some(SeriesPeriod(day("2025-01-01"), day("2025-01-01").plusDays(399)))) == SeriesStep.Day,
          PriceHistory.step(Some(SeriesPeriod(day("2025-01-01"), day("2025-01-01").plusDays(400)))) == SeriesStep.Week,
          shown(weeks).map(p => (p._1, p._2, p._3)) == List(("2026-11-30", "2026-12-06", "3"))
        )
      },
      test("A step is clipped to the period and takes its day in the wallet's zone") {
        val period = SeriesPeriod(day("2024-01-03"), day("2026-12-03"))
        val found  = List(market("2024-01-03T10:00:00Z", "1"), market("2026-12-02T23:00:00Z", "2"))
        assertTrue(
          shown(points(period, found)).map(p => (p._1, p._2)) == List("2024-01-03" -> "2024-01-07", "2026-11-30" -> "2026-12-03"),
          shown(points(december(1, 3), List(market("2026-12-01T22:30:00Z", "5")))).map(_._1) == List("2026-12-02")
        )
      },
      test("The counter is the preferred one among those of the chosen sources") {
        val time  = (d: Int) => at(f"2026-12-$d%02dT10:00:00Z")
        val pairs = List(
          PricedPair(usd, PriceSource.Market, Some(time(1)), Some(time(20))),
          PricedPair(uah, PriceSource.Derived, Some(time(1)), Some(time(5))),
          PricedPair(asset(9), PriceSource.Manual, Some(time(1)), Some(time(25)))
        )
        assertTrue(
          PriceHistory.counters(pairs) == List(asset(9), usd, uah),
          PriceHistory.sources(pairs) == List(PriceSource.Market, PriceSource.Manual, PriceSource.Derived),
          PriceHistory.defaultCounter(pairs, all, List(uah, usd)).contains(uah),
          PriceHistory.defaultCounter(pairs, Set(PriceSource.Market), List(uah, usd)).contains(usd),
          PriceHistory.defaultCounter(pairs, all, Nil).contains(asset(9)),
          PriceHistory.defaultCounter(pairs.filter(_.source != PriceSource.Manual), Set(PriceSource.Manual), List(uah)).contains(uah),
          PriceHistory.defaultCounter(Nil, all, List(uah)).isEmpty
        )
      }
    )
}
