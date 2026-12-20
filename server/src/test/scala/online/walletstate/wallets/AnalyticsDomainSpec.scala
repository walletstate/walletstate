package online.walletstate.wallets

import online.walletstate.wallets.api.{LedgerPeriod, PeriodPreset}
import online.walletstate.wallets.analytics.domain.{CategoryRow, ComparePeriod}
import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.entries.domain.{CategoryTotal, Total}
import zio.test.*

import java.time.LocalDate
import java.time.temporal.ChronoUnit

object AnalyticsDomainSpec extends ZIOSpecDefault {

  private def d(s: String): LocalDate = LocalDate.parse(s)

  private def preset(p: PeriodPreset, today: String) = ComparePeriod.previous(LedgerPeriod.Preset(p), d(today))

  private def between(from: String, to: String) = ComparePeriod.previous(LedgerPeriod.Dates(Some(d(from)), Some(d(to))), d("2026-12-13"))

  private def span(from: String, to: String) = Some((d(from), d(to)))

  private val anyDay = Gen.localDate(d("0003-01-01"), d("2100-12-31"))

  private val anyPreset = Gen.fromIterable(PeriodPreset.values.toList)

  private val category         = (n: Long) => AccountId.fromLong(n)
  private val asset            = (n: Long) => AssetId.fromLong(n)
  private def total(s: String) = CategoryTotal(category(1), asset(1), Total.unchecked(BigDecimal(s)))

  def spec =
    suite("Analytics domain")(
      suite("previous period")(
        test("today is yesterday") {
          assertTrue(preset(PeriodPreset.Today, "2026-12-13") == span("2026-12-12", "2026-12-12"))
        },
        test("this week is the same weekdays of the week before") {
          // 2026-12-10 is a Thursday
          assertTrue(preset(PeriodPreset.ThisWeek, "2026-12-10") == span("2026-11-30", "2026-12-03"))
        },
        test("this month is the same days of the month before") {
          assertTrue(preset(PeriodPreset.ThisMonth, "2026-12-13") == span("2026-11-01", "2026-11-13"))
        },
        test("this month ends on the last day of a shorter previous month") {
          assertTrue(
            preset(PeriodPreset.ThisMonth, "2026-03-31") == span("2026-02-01", "2026-02-28"),
            preset(PeriodPreset.ThisMonth, "2028-03-31") == span("2028-02-01", "2028-02-29"),
            preset(PeriodPreset.ThisMonth, "2026-01-15") == span("2025-12-01", "2025-12-15")
          )
        },
        test("this year is the same days of the year before, a leap day included") {
          assertTrue(
            preset(PeriodPreset.ThisYear, "2026-12-13") == span("2025-01-01", "2025-12-13"),
            preset(PeriodPreset.ThisYear, "2028-02-29") == span("2027-01-01", "2027-02-28")
          )
        },
        test("last month and last year are the month and the year before them") {
          assertTrue(
            preset(PeriodPreset.LastMonth, "2026-12-13") == span("2026-10-01", "2026-10-31"),
            preset(PeriodPreset.LastMonth, "2026-03-05") == span("2026-01-01", "2026-01-31"),
            preset(PeriodPreset.LastMonth, "2026-01-05") == span("2025-11-01", "2025-11-30"),
            preset(PeriodPreset.LastYear, "2026-12-13") == span("2024-01-01", "2024-12-31")
          )
        },
        test("Last 12 months against the year before") {
          assertTrue(
            preset(PeriodPreset.Last12Months, "2026-12-13") == span("2025-01-01", "2025-12-13"),
            preset(PeriodPreset.Last12Months, "2027-01-31") == span("2025-02-01", "2026-01-31"),
            preset(PeriodPreset.Last12Months, "2028-02-29") == span("2026-03-01", "2027-02-28")
          )
        },
        test("last 30 days are the 30 days before them") {
          assertTrue(preset(PeriodPreset.Last30Days, "2026-12-13") == span("2026-10-15", "2026-11-13"))
        },
        test("whole calendar months are as many whole months before") {
          assertTrue(
            between("2026-10-01", "2026-11-30") == span("2026-08-01", "2026-09-30"),
            between("2026-03-01", "2026-03-31") == span("2026-02-01", "2026-02-28"),
            between("2026-01-01", "2026-12-31") == span("2025-01-01", "2025-12-31"),
            between("2026-02-01", "2026-02-28") == span("2026-01-01", "2026-01-31")
          )
        },
        test("any other range is as many days right before it") {
          assertTrue(
            between("2026-11-10", "2026-11-19") == span("2026-10-31", "2026-11-09"),
            between("2026-11-01", "2026-11-29") == span("2026-10-03", "2026-10-31"),
            between("2026-11-15", "2026-11-15") == span("2026-11-14", "2026-11-14")
          )
        },
        test("a range with an open end, or no period, has no previous period") {
          val open = LedgerPeriod.Dates(Some(d("2026-11-01")), None)
          val from = LedgerPeriod.Dates(None, Some(d("2026-11-30")))
          assertTrue(
            ComparePeriod.previous(open, d("2026-12-13")).isEmpty,
            ComparePeriod.previous(from, d("2026-12-13")).isEmpty,
            ComparePeriod.previous(LedgerPeriod.Dates(None, None), d("2026-12-13")).isEmpty
          )
        },
        test("nothing before the year 1 is compared") {
          assertTrue(
            between("0001-01-01", "0001-01-31").isEmpty,
            between("0001-01-02", "0001-01-02") == span("0001-01-01", "0001-01-01"),
            between("0001-01-01", "0001-01-01").isEmpty
          )
        },
        test("the compared period ends before the period starts, for every preset") {
          check(anyDay, anyPreset) { (today, p) =>
            val period    = LedgerPeriod.Preset(p)
            val (from, _) = period.days(today)
            ComparePeriod.previous(period, today).fold(assertTrue(today.getYear <= 2))((_, to) => assertTrue(to.isBefore(from.get)))
          }
        },
        test("the compared period has dates in order and, for ranges, as many days or whole months as the period") {
          check(anyDay, Gen.int(0, 800)) { (from, length) =>
            val to     = from.plusDays(length.toLong)
            val period = LedgerPeriod.Dates(Some(from), Some(to))
            ComparePeriod.previous(period, from) match {
              case None           => assertTrue(from.getYear <= 3 || to.getYear >= 2100)
              case Some((pf, pt)) =>
                val whole = from.getDayOfMonth == 1 && to.plusDays(1).getDayOfMonth == 1
                assertTrue(
                  !pf.isAfter(pt),
                  pt == from.minusDays(1),
                  if (whole) ChronoUnit.MONTHS.between(pf, pt.plusDays(1)) == ChronoUnit.MONTHS.between(from, to.plusDays(1))
                  else ChronoUnit.DAYS.between(pf, pt) == ChronoUnit.DAYS.between(from, to)
                )
            }
          }
        },
        test("this month is always the first of the month before up to its day or its last day") {
          check(anyDay) { today =>
            val (pf, pt) = ComparePeriod.previous(LedgerPeriod.Preset(PeriodPreset.ThisMonth), today).get
            assertTrue(
              pf.getDayOfMonth == 1,
              pf == today.withDayOfMonth(1).minusMonths(1),
              pt.getDayOfMonth == math.min(today.getDayOfMonth, pf.lengthOfMonth),
              pt.getMonth == pf.getMonth
            )
          }
        }
      ),
      suite("rows")(
        test("a category in one period only is a row with zero on the other side") {
          val rows = CategoryRow.merge(
            List(total("100").copy(category = category(1))),
            Some(List(total("900").copy(category = category(2))))
          )
          assertTrue(
            rows.map(r => (r.category, r.amount, r.comparedAmount)) == List(
              (category(1), Total.unchecked(BigDecimal(100)), Some(Total.Zero)),
              (category(2), Total.Zero, Some(Total.unchecked(BigDecimal(900))))
            )
          )
        },
        test("without a comparison the compared sums are absent") {
          val rows = CategoryRow.merge(List(total("100")), None)
          assertTrue(rows.map(_.comparedAmount) == List(None))
        },
        test("a row is left out when both sums are zero, and kept with one zero side") {
          val rows = CategoryRow.merge(
            List(total("0"), total("5").copy(category = category(2)), total("0").copy(category = category(3))),
            Some(List(total("0").copy(category = category(2)), total("0").copy(category = category(3))))
          )
          assertTrue(rows.map(_.category) == List(category(2)))
        },
        test("without a comparison a zero sum is left out as well") {
          assertTrue(CategoryRow.merge(List(total("0")), None).isEmpty)
        },
        test("rows are ordered by category, then asset, and assets are never added") {
          val rows = CategoryRow.merge(
            List(
              total("3").copy(category = category(2), asset = asset(2)),
              total("2").copy(category = category(2), asset = asset(1)),
              total("1").copy(category = category(1), asset = asset(2))
            ),
            None
          )
          assertTrue(rows.map(r => (r.category, r.asset)) == List((category(1), asset(2)), (category(2), asset(1)), (category(2), asset(2))))
        }
      )
    )
}
