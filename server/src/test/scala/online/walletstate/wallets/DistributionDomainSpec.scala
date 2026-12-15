package online.walletstate.wallets

import online.walletstate.common.validation.Validator

import online.walletstate.wallets.api.*
import online.walletstate.wallets.distributions.domain.{DistributionPayments, Forecast}
import online.walletstate.wallets.entries.domain.{AccountDailyBalance, Entry, Ledger, Total}
import online.walletstate.wallets.holdings.domain.*
import online.walletstate.wallets.holdings.http.*
import online.walletstate.wallets.instruments.domain.{TaxName, TaxRate, WithheldTax}
import online.walletstate.wallets.subjects.domain.SubjectId
import online.walletstate.common.ids.WalletId
import online.walletstate.common.values.Tags
import zio.*
import zio.test.*

import java.math.BigDecimal as JBigDecimal
import java.time.LocalDate

object DistributionDomainSpec extends ZIOSpecDefault {

  private def day(s: String): LocalDate = LocalDate.parse(s)

  private val fund    = AssetId.fromLong(10)
  private val uah     = AssetId.fromLong(11)
  private val mono    = AccountId.fromLong(20)
  private val broker  = AccountId.fromLong(21)
  private val income  = AccountId.fromLong(30)
  private val pdfo    = AccountId.fromLong(31)
  private val system  = AccountId.fromLong(99)
  private val subject = SubjectId.fromLong(40)

  private def amount(s: String): DistributionAmount = DistributionAmount.from(s).get

  private def payment(pay: String, per: String, record: Option[String] = None): DistributionPayment =
    DistributionPayment(record.map(day), day(pay), amount(per), uah)

  private def settings(taxes: List[WithheldTax] = Nil): HoldingSettings =
    HoldingSettings(subject, fund, Nil, income, taxes, java.time.Instant.EPOCH)

  private val taxed = List(
    WithheldTax(TaxName.from("ПДФО").get, TaxRate.from("9").get, pdfo),
    WithheldTax(TaxName.from("Збір").get, TaxRate.from("5").get, AccountId.fromLong(32))
  )

  private def violations[In, Out](v: Validator[In, Out], in: In): UIO[List[String]] =
    v.validate(in).fold(_.fields.map(_.field).sorted, _ => Nil)

  private def balance(account: AccountId, on: String, units: String): AccountDailyBalance =
    AccountDailyBalance(account, day(on), Total.from(units).get)

  private def build(
      today: String,
      steps: List[AccountDailyBalance],
      payments: List[PaymentPerUnit],
      s: HoldingSettings = settings()
  ): List[HoldingPayment] = HoldingSchedule.build(payments, s, _ => 2, day(today), UnitSteps.of(steps), Map.empty, (account, _) => Some(account))

  private def fundPayments(d: Distributions, tpe: AssetType = AssetType.Fund) = DistributionPayments.of(tpe, d)

  def spec = suite("Distributions domain")(
    suite("distributions body")(
      test("invalid fields are reported together, by the index of the request") {
        val body = DistributionsBody(
          "Monthly",
          List(
            DistributionPaymentBody(None, "2026-06-20", "1.10", uah),
            DistributionPaymentBody(None, "2026-06-20", "1.10", uah),
            DistributionPaymentBody(Some("2026-06-25"), "2026-05-20", "1.10", uah)
          )
        )
        violations(DistributionBodyValidation.distributions, body).map(f => assertTrue(f == List("payments[1].payDate", "payments[2].recordDate")))
      },
      test("frequency, dates and amounts are checked") {
        val body = DistributionsBody(
          "Weekly",
          List(
            DistributionPaymentBody(Some("x"), "2026-06-20", "0", uah),
            DistributionPaymentBody(None, "20.06.2026", "-1", uah)
          )
        )
        violations(DistributionBodyValidation.distributions, body).map(f =>
          assertTrue(f == List("frequency", "payments[0].amount", "payments[0].recordDate", "payments[1].amount", "payments[1].payDate"))
        )
      },
      test("at most 600 payments, in the order of the body") {
        val many = (1 to 601).toList.map(i => DistributionPaymentBody(None, day("2020-01-01").plusDays(i.toLong).toString, "1", uah))
        for {
          size <- violations(DistributionBodyValidation.distributions, DistributionsBody("Monthly", many))
          ok   <- DistributionBodyValidation.distributions
            .validate(
              DistributionsBody(
                "Irregular",
                List(DistributionPaymentBody(None, "2026-07-20", "2", uah), DistributionPaymentBody(Some("2026-06-10"), "2026-06-20", "1", uah))
              )
            )
            .either
        } yield assertTrue(size == List("payments"), ok.exists(_.payments.map(_.payDate) == List(day("2026-07-20"), day("2026-06-20"))))
      },
      test("a record date on the pay date is allowed") {
        val body = DistributionsBody("Monthly", List(DistributionPaymentBody(Some("2026-06-20"), "2026-06-20", "1", uah)))
        violations(DistributionBodyValidation.distributions, body).map(f => assertTrue(f.isEmpty))
      }
    ),
    suite("forecast")(
      test("monthly dates from the last pay date, from the next month to a year ahead") {
        val dates = Forecast.after(day("2026-06-20"), Frequency.Monthly, day("2026-06-21"))
        assertTrue(dates.size == 12, dates.head == day("2026-07-20"), dates.last == day("2027-06-20"))
      },
      test("quarterly skips past dates") {
        assertTrue(
          Forecast.after(day("2026-01-31"), Frequency.Quarterly, day("2026-06-21")) ==
            List(day("2026-07-31"), day("2026-10-31"), day("2027-01-31"), day("2027-04-30"))
        )
      },
      test("each date is counted from the last pay date, clamped to the month's end") {
        assertTrue(
          Forecast.after(day("2026-01-31"), Frequency.Monthly, day("2026-01-31")).take(3) ==
            List(day("2026-02-28"), day("2026-03-31"), day("2026-04-30"))
        )
      },
      test("semi-annual and annual") {
        assertTrue(
          Forecast.after(day("2026-03-15"), Frequency.SemiAnnual, day("2026-06-21")) == List(day("2026-09-15"), day("2027-03-15")),
          Forecast.after(day("2026-03-15"), Frequency.Annual, day("2026-06-21")) == List(day("2027-03-15"))
        )
      },
      test("irregular gives none") {
        assertTrue(Forecast.after(day("2026-03-15"), Frequency.Irregular, day("2026-06-21")).isEmpty)
      },
      test("a last payment far in the future gives none") {
        assertTrue(Forecast.after(day("2030-03-15"), Frequency.Monthly, day("2026-06-21")).isEmpty)
      },
      test("dates increase, all after today and within a year of it, at most as many as the year holds") {
        val last = Gen.int(0, 3000).map(day("2018-01-01").plusDays(_))
        val now  = Gen.int(0, 3000).map(day("2018-01-01").plusDays(_))
        val freq = Gen.fromIterable(Frequency.values.toList)
        check(last, now, freq) { (l, today, f) =>
          val dates = Forecast.after(l, f, today)
          val max   = f match {
            case Frequency.Monthly    => 12
            case Frequency.Quarterly  => 4
            case Frequency.SemiAnnual => 2
            case Frequency.Annual     => 1
            case Frequency.Irregular  => 0
          }
          assertTrue(
            dates.zip(dates.drop(1)).forall((a, b) => a.isBefore(b)),
            dates.forall(d => d.isAfter(today) && !d.isAfter(today.plusMonths(12))),
            dates.size <= max + (if (max > 0) 1 else 0)
          )
        }
      }
    ),
    suite("distribution payments")(
      test("a fund gives taxable distributions with the record date, a stock dividends") {
        val d = Distributions(fund, Frequency.Monthly, List(payment("2026-05-20", "1.00"), payment("2026-06-20", "1.10", Some("2026-05-31"))))
        val f = fundPayments(d)
        val s = fundPayments(d, AssetType.Stock)
        assertTrue(
          f.payments.map(_.`type`).toSet == Set(PaymentType.Distribution),
          s.payments.map(_.`type`).toSet == Set(PaymentType.Dividend),
          f.payments.forall(_.taxable),
          f.payments.last.recordDate.contains(day("2026-05-31")),
          f.distributions.exists(x => x.date == day("2026-06-20") && x.perUnit.value == BigDecimal("1.10") && x.asset == uah),
          f.bond.isEmpty,
          f.paymentAsset.contains(uah)
        )
      },
      test("the forecast repeats the last payment without a record date") {
        val d    = Distributions(fund, Frequency.Monthly, List(payment("2026-06-20", "1.10", Some("2026-05-31"))))
        val rows = fundPayments(d).forecast(day("2026-06-21"))
        assertTrue(
          rows.size == 12,
          rows.forall(r => r.forecast && r.recordDate.isEmpty && r.perUnit.value == BigDecimal("1.10") && r.asset == uah && r.taxable),
          rows.head.date == day("2026-07-20"),
          fundPayments(d).payments.forall(!_.forecast)
        )
      },
      test("no payments, no summary and no forecast") {
        val s = fundPayments(Distributions(fund, Frequency.Monthly, Nil))
        assertTrue(s.payments.isEmpty, s.distributions.isEmpty, s.forecast(day("2026-06-21")).isEmpty)
      }
    ),
    suite("holdings schedule of a fund")(
      test("units are counted at the end of the record date") {
        val steps = List(balance(mono, "2026-01-01", "100"), balance(mono, "2026-06-05", "60"))
        val rows  = build(
          "2026-06-21",
          steps,
          fundPayments(Distributions(fund, Frequency.Monthly, List(payment("2026-06-20", "1.10", Some("2026-05-31"))))).payments
        )
        assertTrue(
          rows.head.units.value == BigDecimal(100),
          rows.head.recordDate.contains(day("2026-05-31")),
          rows.head.gross.value.toString == "110.00"
        )
      },
      test("without a record date the day before the payment counts") {
        val steps = List(balance(mono, "2026-01-01", "100"), balance(mono, "2026-06-05", "60"))
        val rows  = build("2026-06-21", steps, fundPayments(Distributions(fund, Frequency.Monthly, List(payment("2026-06-20", "1.10")))).payments)
        assertTrue(rows.head.units.value == BigDecimal(60), rows.head.recordDate.isEmpty)
      },
      test("a record date after today counts today's units") {
        val rows = build(
          "2026-06-10",
          List(balance(mono, "2026-01-01", "100"), balance(mono, "2026-06-15", "40")),
          fundPayments(Distributions(fund, Frequency.Monthly, List(payment("2026-06-20", "1", Some("2026-06-18"))))).payments
        )
        assertTrue(rows.head.units.value == BigDecimal(100))
      },
      test("forecast rows are upcoming, marked, and never merged with a record") {
        val entry  = EntryId.fromLong(50)
        val d      = Distributions(fund, Frequency.Monthly, List(payment("2026-06-20", "1.10")))
        val sec    = fundPayments(d)
        val record = Map(
          mono -> ClosedPart(
            PartStatus.Recorded,
            JBigDecimal.TEN,
            Some(mono),
            Some(RecordedAmounts(entry, uah, new JBigDecimal("11.00"), Nil, new JBigDecimal("11.00")))
          )
        )
        val rows = HoldingSchedule.build(
          sec.payments ++ sec.forecast(day("2026-06-21")),
          settings(),
          _ => 2,
          day("2026-06-21"),
          UnitSteps.of(List(balance(mono, "2026-01-01", "10"))),
          Map((day("2026-07-20"), PaymentType.Distribution) -> record),
          (account, _) => Some(account)
        )
        val july = rows.filter(_.date == day("2026-07-20"))
        assertTrue(
          rows.head.status == PaymentStatus.Due,
          rows.count(_.forecast) == 12,
          rows.filter(_.forecast).forall(r => r.status == PaymentStatus.Upcoming && r.recordDate.isEmpty && r.parts.forall(_.entry.isEmpty)),
          july.map(r => (r.forecast, r.status)) == List((false, PaymentStatus.Closed), (true, PaymentStatus.Upcoming)),
          july.head.perUnit.isEmpty
        )
      },
      test("a recorded distribution shows the net of the income minus the taxes and what was reinvested") {
        val entry = Entry(
          EntryId.fromLong(60),
          WalletId.fromLong(1),
          1,
          java.time.Instant.EPOCH,
          None,
          Some(EntryKind.Income),
          Tags.empty,
          online.walletstate.common.ids.UserId.fromLong(1),
          java.time.Instant.EPOCH,
          HoldingSchedule.incomePostings(
            settings(taxed),
            subject,
            uah,
            mono,
            new JBigDecimal("110.00"),
            List(new JBigDecimal("9.90"), new JBigDecimal("5.50")),
            new JBigDecimal("94.60")
          ) ++ HoldingSchedule.reinvestPostings(
            fund,
            subject,
            mono,
            uah,
            new JBigDecimal("94.50"),
            JBigDecimal.valueOf(9),
            broker,
            system
          )
        )
        val a = HoldingSchedule.recordedAmounts(settings(taxed), entry, mono, Set(system))
        assertTrue(
          Ledger.imbalances(entry.postings).isEmpty,
          a.gross.toString == "110.00",
          a.taxes.map(_.toString) == List("9.90", "5.50"),
          a.net.toString == "94.60",
          a.reinvested.compareTo(JBigDecimal.valueOf(9)) == 0
        )
      },
      test("the reinvestment postings put the cost through Conversion against the units, with the subject on the payout and the account") {
        val posted = HoldingSchedule.reinvestPostings(fund, subject, mono, uah, new JBigDecimal("94.50"), JBigDecimal.valueOf(9), broker, system)
        assertTrue(
          posted.map(p => (p.account.toLong, p.asset.toLong, p.amount.value.toString, p.subject.nonEmpty)) == List(
            (20L, 11L, "-94.50", true),
            (99L, 11L, "94.50", false),
            (99L, 10L, "-9", false),
            (21L, 10L, "9", true)
          ),
          Ledger.imbalances(posted).isEmpty
        )
      }
    ),
    suite("record body")(
      test("reinvest fields are checked under reinvest") {
        val body = PaymentBody("2026-06-20", "Distribution", mono, None, None, Some(ReinvestBody("0", Some("-1"), broker)), None)
        for {
          bad <- violations(HoldingsValidation.payment, body)
          ok  <- HoldingsValidation.payment.validate(body.copy(reinvest = Some(ReinvestBody("9", None, broker)))).either
          non <- HoldingsValidation.payment.validate(body.copy(reinvest = None)).either
        } yield assertTrue(
          bad == List("reinvest.cost", "reinvest.units"),
          ok.exists(_.reinvest.exists(r => r.units.value == BigDecimal(9) && r.cost.isEmpty && r.account == broker)),
          non.exists(_.reinvest.isEmpty)
        )
      }
    )
  )
}
