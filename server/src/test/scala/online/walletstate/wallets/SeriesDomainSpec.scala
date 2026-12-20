package online.walletstate.wallets

import online.walletstate.wallets.analytics.domain.{Bucket, Converted, Series}
import online.walletstate.wallets.api.SeriesStep
import online.walletstate.wallets.api.AssetId
import online.walletstate.wallets.prices.domain.DayEnd
import zio.test.*

import java.time.temporal.ChronoUnit
import java.time.{Instant, LocalDate, ZoneId}

object SeriesDomainSpec extends ZIOSpecDefault {

  private def d(s: String): LocalDate = LocalDate.parse(s)

  private val anyStep = Gen.fromIterable(SeriesStep.values.toList)

  private val anyDay = Gen.localDate(d("1990-01-01"), d("2060-12-31"))

  private val asset = (n: Long) => AssetId.fromLong(n)

  def spec =
    suite("Series")(
      suite("Steps")(
        test("Unfinished month") {
          val buckets = Bucket.over(SeriesStep.Month, d("2026-01-01"), d("2026-12-13"), d("2026-12-13"))
          assertTrue(
            buckets.size == 12,
            buckets.last.from == d("2026-12-01"),
            buckets.last.to == d("2026-12-13"),
            !buckets.last.complete,
            buckets(10).complete,
            buckets.init.forall(_.complete)
          )
        },
        test("A step cut by the period at both ends is not complete") {
          val buckets = Bucket.over(SeriesStep.Month, d("2026-01-15"), d("2026-03-10"), d("2026-12-13"))
          assertTrue(
            buckets.map(b => (b.from.toString, b.to.toString, b.complete)) ==
              List(("2026-01-15", "2026-01-31", false), ("2026-02-01", "2026-02-28", true), ("2026-03-01", "2026-03-10", false))
          )
        },
        test("A step whose last day is today is not complete, yesterday is") {
          val days = Bucket.over(SeriesStep.Day, d("2026-12-12"), d("2026-12-13"), d("2026-12-13"))
          assertTrue(days.map(_.complete) == List(true, false))
        },
        test("Step picked by the system") {
          assertTrue(
            SeriesStep.pick(1) == SeriesStep.Day,
            SeriesStep.pick(31) == SeriesStep.Day,
            SeriesStep.pick(32) == SeriesStep.Week,
            SeriesStep.pick(182) == SeriesStep.Week,
            SeriesStep.pick(183) == SeriesStep.Month,
            SeriesStep.pick(1096) == SeriesStep.Month,
            SeriesStep.pick(1097) == SeriesStep.Quarter,
            SeriesStep.pick(3653) == SeriesStep.Quarter,
            SeriesStep.pick(3654) == SeriesStep.Year,
            SeriesStep.pick(ChronoUnit.DAYS.between(d("2025-01-01"), d("2026-12-31")) + 1) == SeriesStep.Month,
            SeriesStep.pick(30) == SeriesStep.Day
          )
        },
        test("The picked steps stay within the points of a phone") {
          val limits = List(31L -> SeriesStep.Day, 182L -> SeriesStep.Week, 1096L -> SeriesStep.Month, 3653L -> SeriesStep.Quarter)
          assertTrue(limits.forall { (days, step) =>
            val from = d("2026-01-01")
            SeriesStep.pick(days) == step && (0 until 7).forall(shift => step.count(from.plusDays(shift), from.plusDays(shift + days - 1)) <= 41)
          })
        },
        test("Too many points") {
          assertTrue(
            SeriesStep.Day.count(d("2020-01-01"), d("2026-12-31")) == 2557,
            SeriesStep.Day.count(d("2026-01-01"), d("2026-12-31")) == 365,
            SeriesStep.Month.count(d("2020-01-01"), d("2026-12-31")) == 84,
            SeriesStep.Limit == 400
          )
        },
        test("Weeks start on Monday, quarters and years on the first of their month") {
          assertTrue(
            SeriesStep.Week.start(d("2026-11-29")) == d("2026-11-23"),
            SeriesStep.Week.start(d("2026-11-23")) == d("2026-11-23"),
            SeriesStep.Week.end(d("2026-11-23")) == d("2026-11-29"),
            SeriesStep.Quarter.start(d("2026-05-17")) == d("2026-04-01"),
            SeriesStep.Quarter.end(d("2026-04-01")) == d("2026-06-30"),
            SeriesStep.Quarter.start(d("2026-12-31")) == d("2026-10-01"),
            SeriesStep.Year.start(d("2026-06-30")) == d("2026-01-01"),
            SeriesStep.Year.end(d("2026-01-01")) == d("2026-12-31"),
            SeriesStep.Month.end(d("2028-02-01")) == d("2028-02-29")
          )
        },
        test("Points have no gaps, cover the period and are as many as counted") {
          check(anyStep, anyDay, Gen.int(0, 1500)) { (step, from, length) =>
            val to      = from.plusDays(length)
            val buckets = Bucket.over(step, from, to, to)
            assertTrue(
              buckets.size == step.count(from, to),
              buckets.head.from == from,
              buckets.last.to == to,
              buckets.zip(buckets.tail).forall((a, b) => a.to.plusDays(1) == b.from)
            )
          }
        }
      ),
      suite("Days with a clock change")(
        test("The end of a day is its last microsecond in the zone, the short and the long day alike") {
          val kyiv = ZoneId.of("Europe/Kyiv")
          val now  = Instant.parse("2026-12-13T10:00:00Z")
          assertTrue(
            DayEnd.instant(d("2026-03-29"), kyiv, now) == Instant.parse("2026-03-29T20:59:59.999999Z"),
            DayEnd.instant(d("2026-10-25"), kyiv, now) == Instant.parse("2026-10-25T21:59:59.999999Z"),
            DayEnd.instant(d("2026-12-12"), kyiv, now) == Instant.parse("2026-12-12T21:59:59.999999Z")
          )
        },
        test("Today and later days are converted at now") {
          val kyiv = ZoneId.of("Europe/Kyiv")
          val now  = Instant.parse("2026-12-13T10:00:00Z")
          assertTrue(DayEnd.instant(d("2026-12-13"), kyiv, now) == now, DayEnd.instant(d("2027-01-01"), kyiv, now) == now)
        },
        test("The day after a clock change is a step of its own") {
          val days = Bucket.over(SeriesStep.Day, d("2026-03-28"), d("2026-03-30"), d("2026-12-13"))
          assertTrue(days.map(_.from.toString) == List("2026-03-28", "2026-03-29", "2026-03-30"))
        }
      ),
      suite("Folding")(
        test("Balances carry from day to day, a zero balance is left out") {
          val deltas =
            List((d("2026-01-02"), asset(1), BigDecimal(5)), (d("2026-01-01"), asset(1), BigDecimal(10)), (d("2026-01-03"), asset(2), BigDecimal(1)))
          val held = Series.balancesAt(deltas, List(d("2025-12-31"), d("2026-01-01"), d("2026-01-02"), d("2026-01-05")))
          assertTrue(held ==
            List(Map(), Map(asset(1) -> BigDecimal(10)), Map(asset(1) -> BigDecimal(15)), Map(asset(1) -> BigDecimal(15), asset(2) -> BigDecimal(1))))
        },
        test("Unpriced sums of a step are added per asset and never counted") {
          val items = List(
            Converted(d("2026-01-01"), asset(1), BigDecimal(2), Some(BigDecimal(20))),
            Converted(d("2026-01-02"), asset(2), BigDecimal(3), None),
            Converted(d("2026-01-03"), asset(2), BigDecimal(4), None)
          )
          val value = Series.value(items)
          assertTrue(value.total.value == BigDecimal(20), value.unconverted.map(u => (u.asset, u.amount.value)) == List((asset(2), BigDecimal(7))))
        }
      )
    )
}
