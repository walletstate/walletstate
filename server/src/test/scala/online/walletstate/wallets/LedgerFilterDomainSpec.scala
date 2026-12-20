package online.walletstate.wallets

import online.walletstate.wallets.api.{LedgerFilterQuery, LedgerFilterValidation, LedgerFilter, LedgerPeriod, LedgerSearch, PeriodPreset, TimeRange}
import online.walletstate.common.validation.{FieldViolation, Rule}
import online.walletstate.common.values.{TagKey, TagValue, Zone}
import zio.test.*

import java.time.{Instant, LocalDate, ZoneId}
import online.walletstate.wallets.api.EntryKind

object LedgerFilterDomainSpec extends ZIOSpecDefault {

  private val Kyiv = ZoneId.of("Europe/Kyiv")

  private def range(period: LedgerPeriod, now: String): (Option[String], Option[String]) = {
    val r = period.range(Kyiv, Instant.parse(now))
    (r.from.map(_.toString), r.until.map(_.toString))
  }

  private def preset(p: PeriodPreset, now: String) = range(LedgerPeriod.Preset(p), now)

  // Saturday 5 December 2026, 10:00 in Kyiv (UTC+2).
  private val Saturday = "2026-12-05T08:00:00Z"

  private val none = LedgerFilterQuery(None, None, None, None, Nil, Nil, Nil, Nil, Nil, Nil, Nil, None, None)

  private def check(q: LedgerFilterQuery) = LedgerFilterValidation.filter.run(q).toEither.left.map(_.toList)

  private def violations(q: LedgerFilterQuery): List[FieldViolation] = check(q).left.getOrElse(Nil)

  private def names(q: LedgerFilterQuery): List[String] = violations(q).map(_.field).distinct

  private val id = "118079435134992384"

  def spec = suite("Ledger filter")(
    suite("periods in Kyiv")(
      test("today covers the local day") {
        assertTrue(preset(PeriodPreset.Today, Saturday) == (Some("2026-12-04T22:00:00Z"), Some("2026-12-05T22:00:00Z")))
      },
      test("today follows the zone, not UTC: 23:30 UTC is already tomorrow in Kyiv") {
        assertTrue(preset(PeriodPreset.Today, "2026-12-05T23:30:00Z") == (Some("2026-12-05T22:00:00Z"), Some("2026-12-06T22:00:00Z")))
      },
      test("this week starts on Monday") {
        assertTrue(
          preset(PeriodPreset.ThisWeek, Saturday) == (Some("2026-11-29T22:00:00Z"), Some("2026-12-05T22:00:00Z")),
          preset(PeriodPreset.ThisWeek, "2026-11-30T12:00:00Z") == (Some("2026-11-29T22:00:00Z"), Some("2026-11-30T22:00:00Z")),
          preset(PeriodPreset.ThisWeek, "2026-12-06T12:00:00Z") == (Some("2026-11-29T22:00:00Z"), Some("2026-12-06T22:00:00Z"))
        )
      },
      test("this month runs from the first day to today") {
        assertTrue(
          preset(PeriodPreset.ThisMonth, Saturday) == (Some("2026-11-30T22:00:00Z"), Some("2026-12-05T22:00:00Z")),
          preset(PeriodPreset.ThisMonth, "2026-12-31T20:00:00Z") == (Some("2026-11-30T22:00:00Z"), Some("2026-12-31T22:00:00Z"))
        )
      },
      test("last month is the whole previous month, across a year end too") {
        assertTrue(
          preset(PeriodPreset.LastMonth, Saturday) == (Some("2026-10-31T22:00:00Z"), Some("2026-11-30T22:00:00Z")),
          preset(PeriodPreset.LastMonth, "2027-01-15T12:00:00Z") == (Some("2026-11-30T22:00:00Z"), Some("2026-12-31T22:00:00Z")),
          preset(PeriodPreset.LastMonth, "2026-03-31T12:00:00Z") == (Some("2026-01-31T22:00:00Z"), Some("2026-02-28T22:00:00Z"))
        )
      },
      test("the last 30 days are today and the 29 days before it") {
        assertTrue(
          preset(PeriodPreset.Last30Days, Saturday) == (Some("2026-11-05T22:00:00Z"), Some("2026-12-05T22:00:00Z")),
          LedgerPeriod.Preset(PeriodPreset.Last30Days).days(LocalDate.of(2026, 12, 5)) ==
            (Some(LocalDate.of(2026, 11, 6)), Some(LocalDate.of(2026, 12, 5)))
        )
      },
      test("this year runs from 1 January to today") {
        assertTrue(preset(PeriodPreset.ThisYear, Saturday) == (Some("2025-12-31T22:00:00Z"), Some("2026-12-05T22:00:00Z")))
      },
      test("last year is the whole previous year") {
        assertTrue(preset(PeriodPreset.LastYear, Saturday) == (Some("2024-12-31T22:00:00Z"), Some("2025-12-31T22:00:00Z")))
      },
      test("Last 12 months are the 11 whole months before this one and this one to today") {
        def days(today: String)            = LedgerPeriod.Preset(PeriodPreset.Last12Months).days(LocalDate.parse(today))
        def span(from: String, to: String) = (Some(LocalDate.parse(from)), Some(LocalDate.parse(to)))
        assertTrue(
          preset(PeriodPreset.Last12Months, Saturday) == (Some("2025-12-31T22:00:00Z"), Some("2026-12-05T22:00:00Z")),
          days("2026-12-05") == span("2026-01-01", "2026-12-05"),
          days("2027-01-31") == span("2026-02-01", "2027-01-31"),
          days("2028-02-29") == span("2027-03-01", "2028-02-29"),
          days("2026-01-01") == span("2025-02-01", "2026-01-01")
        )
      },
      test("a day with a time change is 23 hours long") {
        assertTrue(preset(PeriodPreset.Today, "2026-03-29T12:00:00Z") == (Some("2026-03-28T22:00:00Z"), Some("2026-03-29T21:00:00Z")))
      },
      test("another zone moves the same day") {
        val r = LedgerPeriod.Preset(PeriodPreset.Today).range(ZoneId.of("America/New_York"), Instant.parse(Saturday))
        assertTrue(r.from.map(_.toString).contains("2026-12-05T05:00:00Z"), r.until.map(_.toString).contains("2026-12-06T05:00:00Z"))
      }
    ),
    suite("date ranges")(
      test("both ends are inclusive") {
        val p = LedgerPeriod.Dates(Some(LocalDate.of(2026, 11, 1)), Some(LocalDate.of(2026, 11, 30)))
        assertTrue(range(p, Saturday) == (Some("2026-10-31T22:00:00Z"), Some("2026-11-30T22:00:00Z")))
      },
      test("a missing start is open") {
        val p = LedgerPeriod.Dates(None, Some(LocalDate.of(2026, 11, 30)))
        assertTrue(range(p, Saturday) == (None, Some("2026-11-30T22:00:00Z")))
      },
      test("a missing end is open") {
        val p = LedgerPeriod.Dates(Some(LocalDate.of(2026, 1, 1)), None)
        assertTrue(range(p, Saturday) == (Some("2025-12-31T22:00:00Z"), None))
      },
      test("a single day") {
        val d = LocalDate.of(2026, 7, 1)
        assertTrue(range(LedgerPeriod.Dates(Some(d), Some(d)), Saturday) == (Some("2026-06-30T21:00:00Z"), Some("2026-07-01T21:00:00Z")))
      },
      test("a filter without a period is not limited") {
        assertTrue(LedgerFilter.empty.timeRange(Instant.parse(Saturday), Zone.from("Europe/Kyiv").get) == TimeRange.All)
      }
    ),
    suite("parameters")(
      test("no parameters is the empty filter") {
        assertTrue(check(none) == Right(LedgerFilter.empty))
      },
      test("every dimension is read") {
        val q = none.copy(
          q = Some(" кава "),
          period = Some("this-month"),
          kind = List("Spending", "Transfer"),
          account = List(id),
          category = List(id),
          asset = List(id),
          subject = List(id),
          folder = List(id),
          tag = List("trip=lviv", "bank"),
          amountMin = Some("1000"),
          amountMax = Some("5000.50")
        )
        val f = check(q).toOption.get
        assertTrue(
          f.search.map(LedgerSearch.value).contains("кава"),
          f.period.contains(LedgerPeriod.Preset(PeriodPreset.ThisMonth)),
          f.kinds == List(EntryKind.Spending, EntryKind.Transfer),
          List(f.accounts, f.categories).forall(_.size == 1),
          f.assets.size == 1,
          f.subjects.size == 1,
          f.folders.size == 1,
          f.tags.map(t => (TagKey.value(t.key), t.value.map(TagValue.value))) == List(("trip", Some("lviv")), ("bank", None)),
          f.amount.map(a => (a.min.map(_.value), a.max.map(_.value))).contains((Some(BigDecimal(1000)), Some(BigDecimal("5000.50"))))
        )
      },
      test("a tag splits at the first equals sign") {
        val f = check(none.copy(tag = List("note=a=b", " k = v "))).toOption.get
        assertTrue(f.tags.map(t => (TagKey.value(t.key), t.value.map(TagValue.value))) == List(("note", Some("a=b")), ("k", Some("v"))))
      },
      test("a date range") {
        val f = check(none.copy(from = Some("2026-01-01"))).toOption.get
        assertTrue(f.period.contains(LedgerPeriod.Dates(Some(LocalDate.of(2026, 1, 1)), None)))
      },
      test("repeated values are de-duplicated") {
        val f = check(none.copy(account = List(id, id), tag = List("a", "a"), kind = List("Income", "Income"))).toOption.get
        assertTrue(f.accounts.size == 1, f.tags.size == 1, f.kinds == List(EntryKind.Income))
      },
      test("search is 1 to 100 characters after trimming") {
        assertTrue(
          violations(none.copy(q = Some("  "))) == List(FieldViolation("q", Rule.Required)),
          violations(none.copy(q = Some("a" * 101))) == List(FieldViolation("q", Rule.MaxLength(100))),
          check(none.copy(q = Some("a" * 100))).isRight
        )
      },
      test("a period is one of the presets") {
        assertTrue(
          names(none.copy(period = Some("next-decade"))) == List("period"),
          PeriodPreset.codes == List("today", "this-week", "this-month", "last-month", "last-30-days", "this-year", "last-year", "last-12-months")
        )
      },
      test("a period and dates need no zone: the wallet's zone decides") {
        assertTrue(
          check(none.copy(period = Some("today"))).isRight,
          check(none.copy(from = Some("2026-01-01"))).isRight,
          check(none.copy(to = Some("2026-01-01"))).isRight
        )
      },
      test("a period excludes from and to") {
        val q = none.copy(period = Some("today"), from = Some("2026-01-01"), to = Some("2026-01-02"))
        assertTrue(violations(q) == List(FieldViolation("from", Rule.Conflicts("period")), FieldViolation("to", Rule.Conflicts("period"))))
      },
      test("dates are calendar dates in order") {
        assertTrue(
          names(none.copy(from = Some("01.01.2026"))) == List("from"),
          names(none.copy(from = Some("+300000-01-01"))) == List("from"),
          names(none.copy(to = Some("+999999999-12-31"))) == List("to"),
          names(none.copy(from = Some("12026-01-01"), to = Some("026-01-01"))) == List("from", "to"),
          violations(none.copy(from = Some("2026-02-01"), to = Some("2026-01-31"))) ==
            List(FieldViolation("to", Rule.NotBefore("from"))),
          check(none.copy(from = Some("2026-01-31"), to = Some("2026-01-31"))).isRight
        )
      },
      test("kinds are the entry kinds") {
        assertTrue(
          names(none.copy(kind = List("Spending", "Gift"))) == List("kind"),
          check(none.copy(kind = List("Spending", "Income", "Transfer", "Exchange", "Opening", "Other"))).isRight
        )
      },
      test("ids are ids, at most 50 per dimension") {
        val many = (1 to 50).map(_.toString).toList
        assertTrue(
          violations(none.copy(account = List("mono"))) == List(FieldViolation("account", Rule.Pattern("id"))),
          violations(none.copy(account = List("a", "b", "c"))) == List(FieldViolation("account", Rule.Pattern("id"))),
          check(none.copy(account = many, category = many, asset = many, subject = many, folder = many)).isRight,
          violations(none.copy(category = "51" :: many)) == List(FieldViolation("category", Rule.MaxLength(50))),
          names(none.copy(folder = "51" :: many, subject = "x" :: many)) == List("subject", "folder")
        )
      },
      test("at most 20 tags, each with a key and a value of 1 to 50 characters") {
        val many = (1 to 20).map(n => s"k$n").toList
        assertTrue(
          check(none.copy(tag = many)).isRight,
          violations(none.copy(tag = "k21" :: many)) == List(FieldViolation("tag", Rule.MaxLength(20))),
          violations(none.copy(tag = List("=mono"))) == List(FieldViolation("tag", Rule.Required)),
          violations(none.copy(tag = List("trip="))) == List(FieldViolation("tag", Rule.Required)),
          violations(none.copy(tag = List(" "))) == List(FieldViolation("tag", Rule.Required)),
          violations(none.copy(tag = List("k" * 51))) == List(FieldViolation("tag", Rule.MaxLength(50))),
          violations(none.copy(tag = List("k=" + "v" * 51))) == List(FieldViolation("tag", Rule.MaxLength(50))),
          check(none.copy(tag = List("k" * 50 + "=" + "v" * 50))).isRight
        )
      },
      test("amounts are non-negative decimals in order") {
        assertTrue(
          violations(none.copy(amountMin = Some("-5"))) == List(FieldViolation("amountMin", Rule.Min(0))),
          violations(none.copy(amountMax = Some("abc"))) == List(FieldViolation("amountMax", Rule.Pattern("decimal"))),
          violations(none.copy(amountMin = Some("1." + "1" * 19))) == List(FieldViolation("amountMin", Rule.Pattern("amount"))),
          violations(none.copy(amountMin = Some("10"), amountMax = Some("9.99"))) == List(FieldViolation("amountMax", Rule.NotBefore("amountMin"))),
          check(none.copy(amountMin = Some("0"), amountMax = Some("0"))).isRight,
          check(none.copy(amountMin = Some("1000"))).isRight
        )
      },
      test("every violation is reported together") {
        val q = none.copy(period = Some("this-month"), from = Some("2026-11-01"), amountMin = Some("-5"), kind = List("Gift"), q = Some(" "))
        assertTrue(names(q) == List("q", "from", "kind", "amountMin"))
      },
      test("the documented fields cover what the validator can report") {
        val documented = LedgerFilterValidation.filter.fields.map(_.field).toSet
        assertTrue(
          Set("q", "period", "from", "to", "kind", "account", "category", "asset", "subject", "folder", "tag", "amountMin", "amountMax")
            .subsetOf(documented)
        )
      }
    )
  )
}
