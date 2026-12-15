package online.walletstate.wallets

import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.deposits.domain.*
import online.walletstate.wallets.deposits.http.*
import online.walletstate.wallets.entries.domain.{DailyBalance, Total}
import online.walletstate.wallets.instruments.domain.{TaxName, TaxRate, WithheldTax}
import online.walletstate.wallets.instruments.http.TaxBody
import online.walletstate.wallets.subjects.domain.SubjectId
import zio.test.*

import java.time.{Instant, LocalDate}
object DepositDomainSpec extends ZIOSpecDefault {

  private def day(s: String): LocalDate = LocalDate.parse(s)

  private def step(from: String, rate: String): RateStep = RateStep(day(from), Rate.from(rate).get)

  private val pdfo    = WithheldTax(TaxName.from("ПДФО").get, TaxRate.from("18").get, AccountId.fromLong(5))
  private val levy    = WithheldTax(TaxName.from("Військовий збір").get, TaxRate.from("5").get, AccountId.fromLong(6))
  private val twelve  = Some(Term(12, TermUnit.Month))
  private val opened  = "2026-03-06"
  private val balance = List(DailyBalance(day(opened), Total.from("12000").get))

  private def terms(
      term: Option[Term] = twelve,
      autoRenew: Boolean = true,
      rates: List[RateStep] = List(step(opened, "14")),
      period: InterestPeriod = InterestPeriod.Monthly,
      to: InterestTo = InterestTo.Capitalize,
      dayCount: DayCount = DayCount.Actual365,
      openedOn: String = opened
  ): DepositTerms =
    DepositTerms(
      SubjectId.fromLong(1),
      AccountId.fromLong(2),
      AssetId.fromLong(3),
      day(openedOn),
      term,
      autoRenew,
      rates,
      dayCount,
      period,
      to,
      Option.when(to == InterestTo.Payout)(AccountId.fromLong(7)),
      AccountId.fromLong(4),
      List(pdfo, levy),
      Instant.EPOCH
    )

  private def amounts(p: SchedulePeriod)
      : List[String] = (p.gross.toList ++ p.taxes.toList.flatten ++ p.net.toList).map(_.value.bigDecimal.toPlainString)

  private def build(t: DepositTerms, until: String, today: String, balances: List[DailyBalance] = balance) =
    DepositSchedule.build(t, 2, balances, Map.empty, day(today), DepositSchedule.through(t, day(until)))

  private def body(
      autoRenew: Boolean = false,
      term: Option[TermBody] = Some(TermBody(12, "Month")),
      rates: List[RateBody] = List(RateBody(opened, "14")),
      interestTo: String = "Capitalize",
      payout: Option[AccountId] = None,
      taxes: List[TaxBody] = List(TaxBody("ПДФО", "18", AccountId.fromLong(5)))
  ) =
    DepositTermsBody(
      AssetId.fromLong(3),
      opened,
      term,
      autoRenew,
      rates,
      "Actual365",
      "Monthly",
      interestTo,
      payout,
      AccountId.fromLong(4),
      taxes
    )

  private def violated(b: DepositTermsBody): zio.UIO[List[String]] =
    DepositsValidation.terms.validate(b).fold(_.fields.map(_.field).sorted, _ => Nil)

  def spec = suite("Deposit domain")(
    suite("schedule")(
      test("monthly capitalized deposit") {
        val periods = build(terms(), "2026-12-31", "2026-04-10")
        val first   = periods.head
        assertTrue(
          first.from == day("2026-03-06"),
          first.to == day("2026-04-06"),
          first.status == PeriodStatus.Due,
          amounts(first) == List("142.68", "25.68", "7.13", "109.87"),
          periods(1).from == day("2026-04-06"),
          periods(1).status == PeriodStatus.Upcoming,
          amounts(periods(1)).head == "139.35"
        )
      },
      test("a payout keeps the balance, so the next period has no projection") {
        val periods = build(terms(to = InterestTo.Payout), "2026-12-31", "2026-04-10")
        assertTrue(amounts(periods(1)).head == "138.08")
      },
      test("rate change applies from its date") {
        val periods = build(terms(rates = List(step(opened, "14"), step("2026-03-20", "12"))), "2026-04-06", "2026-04-10")
        assertTrue(amounts(periods.head).head == "131.51")
      },
      test("renewal continues the schedule") {
        val t       = terms(term = Some(Term(3, TermUnit.Month)), period = InterestPeriod.AtMaturity)
        val periods = build(t, "2026-12-31", "2026-04-10")
        assertTrue(
          periods.map(_.to) == List(day("2026-06-06"), day("2026-09-06"), day("2026-12-06")),
          periods.map(_.termStart) == List(day("2026-03-06"), day("2026-06-06"), day("2026-09-06"))
        )
      },
      test("matured deposit without renewal") {
        val t       = terms(term = Some(Term(3, TermUnit.Month)), autoRenew = false)
        val periods = build(t, "2026-12-31", "2026-04-10")
        assertTrue(periods.map(_.to) == List(day("2026-04-06"), day("2026-05-06"), day("2026-06-06")))
      },
      test("a missing rate leaves the amounts empty") {
        val periods = build(terms(term = None, autoRenew = false, rates = Nil), "2026-06-06", "2026-04-10")
        assertTrue(periods.nonEmpty, periods.forall(p => p.gross.isEmpty && p.taxes.isEmpty && p.net.isEmpty))
      },
      test("a rate that starts inside the first period leaves it uncovered") {
        val periods = build(terms(rates = List(step("2026-03-10", "14"))), "2026-04-06", "2026-04-10")
        assertTrue(periods.head.gross.isEmpty)
      },
      test("balance changes mid-period are counted from their day") {
        val ledger  = balance ++ List(DailyBalance(day("2026-03-16"), Total.from("22000").get))
        val periods = build(terms(), "2026-04-06", "2026-04-10", ledger)
        // 10 days on 12 000 and 21 days on 22 000
        assertTrue(amounts(periods.head).head == "223.23")
      },
      test("month ends are clamped and counted from the term start") {
        val t = terms(term = None, autoRenew = false, openedOn = "2026-01-31", rates = List(step("2026-01-31", "10")))
        assertTrue(DepositSchedule.through(t, day("2026-05-31")).map(_.to) ==
          List("2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31").map(day))
      },
      test("ActualActual counts each day by the length of its year") {
        val t      = terms(dayCount = DayCount.ActualActual, rates = List(step("2023-12-01", "10")), openedOn = "2023-12-01")
        val raw    = List(RawPeriod(day("2023-12-15"), day("2024-01-15"), day("2023-12-01")))
        val ledger = List(DailyBalance(day("2023-12-01"), Total.from("1000").get))
        val a      = DepositSchedule.build(t, 2, ledger, Map.empty, day("2024-02-01"), raw)
        val b      = DepositSchedule.build(t.copy(dayCount = DayCount.Actual365), 2, ledger, Map.empty, day("2024-02-01"), raw)
        assertTrue(amounts(a.head).head == "8.48", amounts(b.head).head == "8.49")
      },
      test("periods tile the range without gaps") {
        check(Gen.int(1, 120), Gen.elements(InterestPeriod.Monthly, InterestPeriod.Quarterly), Gen.boolean) { (months, period, renew) =>
          val t       = terms(term = Some(Term(months, TermUnit.Month)), autoRenew = renew, period = period)
          val periods = DepositSchedule.through(t, day("2060-01-01"))
          assertTrue(
            periods.head.from == t.openedOn,
            periods.zip(periods.tail).forall((a, b) => a.to == b.from && a.from.isBefore(a.to)),
            periods.size <= DepositSchedule.MaxPeriods
          )
        }
      },
      test("a zero balance or a zero rate gives zero") {
        val none = build(terms(), "2026-06-06", "2026-04-10", Nil)
        val zero = build(terms(rates = List(step(opened, "0"))), "2026-06-06", "2026-04-10")
        assertTrue(none.forall(_.gross.exists(_.value.signum == 0)), zero.forall(_.gross.exists(_.value.signum == 0)))
      },
      test("interest is additive over a split period up to rounding") {
        check(Gen.int(1, 28), Gen.int(1, 100000)) { (cut, units) =>
          val t      = terms(rates = List(step(opened, "13.5")), term = None, autoRenew = false, to = InterestTo.Payout)
          val ledger = List(DailyBalance(day(opened), Total.unchecked(BigDecimal(units))))
          val whole  = RawPeriod(day("2026-03-06"), day("2026-04-06"), day(opened))
          val mid    = day("2026-03-06").plusDays(cut.toLong)
          val parts  = List(RawPeriod(whole.from, mid, whole.termStart), RawPeriod(mid, whole.to, whole.termStart))
          def gross(raw: List[RawPeriod]): BigDecimal =
            DepositSchedule.build(t, 2, ledger, Map.empty, day("2027-01-01"), raw).map(_.gross.get.value).sum
          assertTrue((gross(List(whole)) - gross(parts)).abs <= BigDecimal("0.015"))
        }
      },
      test("the position of a renewing deposit and of a matured one") {
        val renewing  = DepositSchedule.position(terms(), day("2026-04-10"))
        val onRenewal = DepositSchedule.position(terms(), day("2027-03-06"))
        val matured   = DepositSchedule.position(terms(autoRenew = false), day("2027-04-10"))
        val onEnd     = DepositSchedule.position(terms(autoRenew = false), day("2027-03-06"))
        val open      = DepositSchedule.position(terms(term = None, autoRenew = false), day("2030-01-01"))
        assertTrue(
          renewing == TermPosition(day("2026-03-06"), Some(day("2027-03-06")), matured = false),
          onRenewal == TermPosition(day("2026-03-06"), Some(day("2027-03-06")), matured = false),
          DepositSchedule.position(terms(), day("2027-03-07")) == TermPosition(day("2027-03-06"), Some(day("2028-03-06")), matured = false),
          matured == TermPosition(day("2026-03-06"), None, matured = true),
          !onEnd.matured && onEnd.nextMaturity.contains(day("2027-03-06")),
          open == TermPosition(day(opened), None, matured = false)
        )
      }
    ),
    suite("validation")(
      test("invalid fields are reported together") {
        violated(body(
          autoRenew = true,
          term = None,
          rates = List(RateBody(opened, "1200")),
          taxes = List(
            TaxBody("ПДФО", "18", AccountId.fromLong(5)),
            TaxBody(" пдфо ", "5", AccountId.fromLong(5))
          )
        )).map(f => assertTrue(f == List("autoRenew", "rates[0].rate", "taxes[1].name")))
      },
      test("payout needs a payout account and capitalization forbids one") {
        for {
          noAccount <- violated(body(interestTo = "Payout"))
          extra     <- violated(body(payout = Some(AccountId.fromLong(7))))
          fine      <- violated(body(interestTo = "Payout", payout = Some(AccountId.fromLong(7))))
        } yield assertTrue(noAccount == List("payoutAccount"), extra == List("payoutAccount"), fine.isEmpty)
      },
      test("rates, taxes and the term are bounded") {
        for {
          early  <- violated(body(rates = List(RateBody("2026-03-05", "14"))))
          dupes  <- violated(body(rates = List(RateBody(opened, "14"), RateBody(opened, "13"))))
          places <- violated(body(rates = List(RateBody(opened, "14.12345"))))
          tax    <- violated(body(taxes = List(TaxBody("A", "0", AccountId.fromLong(5)), TaxBody("B", "100", AccountId.fromLong(5)))))
          many   <- violated(body(taxes = (1 to 6).toList.map(i => TaxBody(s"T$i", "1", AccountId.fromLong(5)))))
          days   <- violated(body(term = Some(TermBody(3661, "Day"))))
          months <- violated(body(term = Some(TermBody(121, "Month"))))
          okDays <- violated(body(term = Some(TermBody(3660, "Day"))))
        } yield assertTrue(
          early == List("rates[0].from"),
          dupes == List("rates[1].from"),
          places == List("rates[0].rate"),
          tax == List("taxes[0].rate", "taxes[1].rate"),
          many == List("taxes"),
          days == List("term.count"),
          months == List("term.count"),
          okDays.isEmpty
        )
      },
      test("rates are sorted by date") {
        DepositsValidation.terms
          .validate(body(rates = List(RateBody("2026-05-01", "12"), RateBody(opened, "14"))))
          .map(d => assertTrue(d.rates.map(_.from) == List(day(opened), day("2026-05-01"))))
      }
    )
  )
}
