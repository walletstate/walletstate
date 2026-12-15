package online.walletstate.wallets

import online.walletstate.common.validation.Validator
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.values.Tags
import online.walletstate.wallets.accounts.domain.Account
import online.walletstate.wallets.api.*
import online.walletstate.wallets.bonds.domain.BondPayments
import online.walletstate.wallets.entries.domain.{AccountDailyBalance, Entry, Ledger, Posting, Total}
import online.walletstate.wallets.holdings.domain.*
import online.walletstate.wallets.holdings.http.*
import online.walletstate.wallets.instruments.domain.{TaxName, TaxRate, WithheldTax}
import online.walletstate.wallets.instruments.http.TaxBody
import online.walletstate.wallets.subjects.domain.SubjectId
import zio.*
import zio.test.*

import java.math.BigDecimal as JBigDecimal
import java.time.LocalDate

object HoldingDomainSpec extends ZIOSpecDefault {

  private def day(s: String): LocalDate = LocalDate.parse(s)

  private val bond    = AssetId.fromLong(10)
  private val uah     = AssetId.fromLong(11)
  private val mono    = AccountId.fromLong(20)
  private val broker  = AccountId.fromLong(21)
  private val coupons = AccountId.fromLong(30)
  private val pdfo    = AccountId.fromLong(31)
  private val levy    = AccountId.fromLong(32)
  private val subject = SubjectId.fromLong(40)
  private val other   = AccountId.fromLong(22)
  private val retired = AccountId.fromLong(23)
  private val system  = AccountId.fromLong(24)
  private val cash    = AccountId.fromLong(25)

  private def account(
      id: Long,
      tpe: AccountType = AccountType.Asset,
      role: Option[AccountRole] = None,
      supports: List[AssetId] = Nil,
      active: Boolean = true
  ): Account =
    Account(AccountId.fromLong(id), WalletId.fromLong(1), tpe, role, None, AccountName.from("A").get, supports, None, Tags.empty, 0, active)

  private def entryOf(id: Long, postings: List[Posting], at: String = "2026-06-10T09:00:00Z"): Entry =
    Entry(
      EntryId.fromLong(id),
      WalletId.fromLong(1),
      1,
      java.time.Instant.parse(at),
      None,
      None,
      Tags.empty,
      UserId.fromLong(1),
      java.time.Instant.EPOCH,
      postings
    )

  private def amount(s: String): BondAmount = BondAmount.from(s).get

  private val terms = BondTerms(
    bond,
    amount("1000"),
    uah,
    day("2024-01-10"),
    day("2026-12-09"),
    List(Coupon(day("2025-12-10"), amount("82.85")), Coupon(day("2026-06-10"), amount("82.85")), Coupon(day("2026-12-09"), amount("82.85")))
  )

  private def settings(taxes: List[WithheldTax] = Nil): HoldingSettings =
    HoldingSettings(subject, bond, Nil, coupons, taxes, java.time.Instant.EPOCH)

  private val taxed = List(
    WithheldTax(TaxName.from("ПДФО").get, TaxRate.from("18").get, pdfo),
    WithheldTax(TaxName.from("Військовий збір").get, TaxRate.from("5").get, levy)
  )

  private def balance(account: AccountId, on: String, units: String): AccountDailyBalance =
    AccountDailyBalance(account, day(on), Total.from(units).get)

  private def scale(id: AssetId): Int = 2

  private def build(
      s: HoldingSettings,
      today: String,
      steps: List[AccountDailyBalance],
      closed: Map[(LocalDate, PaymentType), Map[AccountId, ClosedPart]] = Map.empty,
      payments: List[PaymentPerUnit] = BondPayments.of(terms).payments,
      payoutOf: (AccountId, AssetId) => Option[AccountId] = (account, _) => Some(account)
  ): List[HoldingPayment] = HoldingSchedule.build(payments, s, scale, day(today), UnitSteps.of(steps), closed, payoutOf)

  private def violations[In, Out](v: Validator[In, Out], in: In): UIO[List[String]] =
    v.validate(in).fold(_.fields.map(_.field).sorted, _ => Nil)

  private def thirty = List(balance(mono, "2026-05-05", "30"))

  def spec = suite("Holding domain")(
    suite("bond terms body")(
      test("invalid fields are reported together") {
        val body = BondTermsBody(
          "0",
          uah,
          "2026-01-10",
          "2025-12-01",
          List(CouponBody("2026-06-10", "82.85"), CouponBody("2026-06-10", "82.85"))
        )
        violations(BondBodyValidation.terms, body).map(fields => assertTrue(fields == List("coupons[1].date", "faceValue", "maturesOn")))
      },
      test("a coupon outside the term is reported on its date") {
        val body = BondTermsBody(
          "1000",
          uah,
          "2024-01-10",
          "2026-12-09",
          List(CouponBody("2024-01-10", "10"), CouponBody("2026-12-09", "10"), CouponBody("2026-12-10", "10"), CouponBody("x", "10"))
        )
        violations(BondBodyValidation.terms, body).map(fields =>
          assertTrue(fields == List("coupons[2].date", "coupons[3].date", "coupons[0].date").sorted)
        )
      },
      test("at most 400 coupons, each amount positive") {
        val many = (1 to 401).toList.map(i => CouponBody(day("2024-01-10").plusDays(i.toLong).toString, "1"))
        val body = BondTermsBody("1000", uah, "2024-01-10", "2030-12-09", many)
        for {
          size    <- violations(BondBodyValidation.terms, body)
          nonPos  <- violations(BondBodyValidation.terms, body.copy(coupons = List(CouponBody("2025-01-10", "0"), CouponBody("2025-02-10", "-1"))))
          ordered <- BondBodyValidation.terms.validate(body.copy(coupons = List(CouponBody("2025-02-10", "2"), CouponBody("2025-01-10", "1")))).either
        } yield assertTrue(
          size == List("coupons"),
          nonPos == List("coupons[0].amount", "coupons[1].amount"),
          ordered.exists(_.coupons.map(_.date) == List(day("2025-02-10"), day("2025-01-10")))
        )
      }
    ),
    suite("holding settings body")(
      test("invalid taxes are reported together") {
        val body = HoldingSettingsBody(
          Nil,
          coupons,
          List(TaxBody("ПДФО", "100", pdfo), TaxBody(" пдфо ", "5", levy))
        )
        violations(HoldingsValidation.settings, body).map(fields => assertTrue(fields == List("taxes[0].rate", "taxes[1].name")))
      },
      test("one payout rule per holding account, at most fifty") {
        val rule = PayoutRuleBody(mono, coupons)
        for {
          twice <- violations(HoldingsValidation.settings, HoldingSettingsBody(List(rule, PayoutRuleBody(broker, coupons), rule), coupons, Nil))
          many  <- violations(
            HoldingsValidation.settings,
            HoldingSettingsBody((1 to 51).toList.map(i => PayoutRuleBody(AccountId.fromLong(100L + i), coupons)), coupons, Nil)
          )
          ok <- HoldingsValidation.settings.validate(HoldingSettingsBody(List(rule), coupons, Nil)).either
        } yield assertTrue(twice == List("payouts[2].account"), many == List("payouts"), ok.exists(_.payouts == List(PayoutRule(mono, coupons))))
      },
      test("a payment body takes a date, a type and optional amounts") {
        for {
          ok <-
            HoldingsValidation.payment
              .validate(PaymentBody("2026-06-10", "Coupon", mono, Some("2485.49"), Some(List("0", "1.50")), None, Some(" ")))
              .either
          bad <- violations(HoldingsValidation.payment, PaymentBody("10.06.2026", "Bonus", mono, Some("0"), Some(List("-1")), None, None))
        } yield assertTrue(
          ok.exists(d => d.key.account == mono && d.gross.nonEmpty && d.taxes.exists(_.size == 2) && d.description.isEmpty),
          bad == List("date", "gross", "taxes[0]", "type")
        )
      }
    ),
    suite("payment schedule")(
      test("a due coupon of 30 units, then the upcoming coupon and the redemption") {
        val rows = build(settings(), "2026-06-12", thirty)
        assertTrue(
          rows.map(r => (r.date, r.`type`, r.status)) == List(
            (day("2026-06-10"), PaymentType.Coupon, PaymentStatus.Due),
            (day("2026-12-09"), PaymentType.Coupon, PaymentStatus.Upcoming),
            (day("2026-12-09"), PaymentType.Redemption, PaymentStatus.Upcoming)
          ),
          rows.head.units.value == BigDecimal(30),
          rows.head.gross.value.toString == "2485.50",
          rows.head.net.value.toString == "2485.50",
          rows.head.taxes.isEmpty,
          rows(1).units.value == BigDecimal(30),
          rows(2).gross.value.toString == "30000.00",
          rows(2).taxes.isEmpty
        )
      },
      test("a taxed coupon splits into taxes and net") {
        val payment = PaymentPerUnit(day("2026-06-10"), PaymentType.Coupon, uah, Total.from("100").get, taxable = true)
        val rows    = build(settings(taxed), "2026-06-12", List(balance(mono, "2026-05-05", "10")), payments = List(payment))
        assertTrue(
          rows.map(_.gross.value.toString) == List("1000.00"),
          rows.head.taxes.map(_.value.toString) == List("180.00", "50.00"),
          rows.head.net.value.toString == "770.00"
        )
      },
      test("a distribution finer than the currency gives whole-kopeck amounts") {
        val payment   = PaymentPerUnit(day("2026-06-10"), PaymentType.Distribution, uah, Total.from("0.0835").get, taxable = true)
        val fundTaxes = List(
          WithheldTax(TaxName.from("ПДФО").get, TaxRate.from("9").get, pdfo),
          WithheldTax(TaxName.from("Військовий збір").get, TaxRate.from("5").get, levy)
        )
        val rows = build(settings(fundTaxes), "2026-06-12", List(balance(mono, "2026-05-05", "100000")), payments = List(payment))
        assertTrue(
          rows.map(_.gross.value.toString) == List("8350.00"),
          rows.head.taxes.map(_.value.toString) == List("751.50", "417.50"),
          rows.head.net.value.toString == "7181.00"
        )
      },
      test("units are counted across accounts, as of the day before the payment") {
        val steps = List(balance(mono, "2026-05-05", "20"), balance(broker, "2026-06-09", "10"), balance(broker, "2026-06-10", "15"))
        val rows  = build(settings(), "2026-06-12", steps)
        assertTrue(rows.head.units.value == BigDecimal(30), rows.last.units.value == BigDecimal(35))
      },
      test("payments before the purchase are hidden, a future one with no units is not") {
        val before = build(settings(), "2026-06-12", thirty)
        val none   = build(settings(), "2026-06-12", Nil)
        assertTrue(
          !before.exists(_.date == day("2025-12-10")),
          none.map(_.status) == List(PaymentStatus.Upcoming, PaymentStatus.Upcoming),
          none.forall(_.units.value.signum == 0)
        )
      },
      test("a recorded coupon keeps its units and amounts when the terms move its date") {
        val entry  = online.walletstate.wallets.api.EntryId.fromLong(50)
        val record = Map(
          mono -> ClosedPart(
            PartStatus.Recorded,
            JBigDecimal.valueOf(25),
            Some(mono),
            Some(RecordedAmounts(entry, uah, new JBigDecimal("2071.25"), Nil, new JBigDecimal("2071.25")))
          )
        )
        val moved = BondPayments.of(terms.copy(coupons = List(Coupon(day("2026-06-11"), amount("82.85"))))).payments
        val rows  = build(settings(), "2026-06-12", thirty, Map((day("2026-06-10"), PaymentType.Coupon) -> record), moved)
        assertTrue(
          rows.map(r => (r.date, r.status)) == List(
            (day("2026-06-10"), PaymentStatus.Closed),
            (day("2026-06-11"), PaymentStatus.Due),
            (day("2026-12-09"), PaymentStatus.Upcoming)
          ),
          rows.head.units.value == BigDecimal(25),
          rows.head.gross.value.toString == "2071.25",
          rows.head.perUnit.isEmpty,
          rows.head.parts.map(p => (p.status, p.entry)) == List((PartStatus.Recorded, Some(entry)))
        )
      },
      test("a recorded payment is listed even when nothing was held") {
        val entry  = online.walletstate.wallets.api.EntryId.fromLong(51)
        val record = Map(
          mono -> ClosedPart(
            PartStatus.Recorded,
            JBigDecimal.ONE,
            Some(mono),
            Some(RecordedAmounts(entry, uah, new JBigDecimal("82.85"), Nil, new JBigDecimal("82.85")))
          )
        )
        val rows = build(settings(), "2026-06-12", Nil, Map((day("2026-06-10"), PaymentType.Coupon) -> record))
        assertTrue(rows.head.status == PaymentStatus.Closed, rows.head.perUnit.nonEmpty)
      },
      test("the redemption sorts after a coupon of the same day") {
        val rows = build(settings(), "2026-12-10", thirty)
        assertTrue(
          rows.takeRight(2).map(_.`type`) == List(PaymentType.Coupon, PaymentType.Redemption),
          rows.forall(_.status != PaymentStatus.Upcoming)
        )
      },
      test("a date after today counts today's units") {
        val rows = build(settings(), "2026-05-20", List(balance(mono, "2026-05-05", "30"), balance(mono, "2026-05-25", "40")))
        assertTrue(rows.forall(_.units.value == BigDecimal(30)))
      },
      test("amounts scale with units, taxes and net add up to the gross, and the order holds") {
        val perUnit = Gen.bigDecimal(BigDecimal("0.01"), BigDecimal("5000")).map(_.setScale(2, BigDecimal.RoundingMode.HALF_UP))
        check(Gen.int(1, 100000), perUnit) { (units, per) =>
          val payment = PaymentPerUnit(day("2026-06-10"), PaymentType.Coupon, uah, Total.unchecked(per), taxable = true)
          val rows    = build(settings(taxed), "2026-06-12", List(balance(mono, "2026-05-05", units.toString)), payments = List(payment))
          val r       = rows.head
          val gross   = r.gross.value.bigDecimal
          val sum     = r.taxes.foldLeft(r.net.value.bigDecimal)((s, t) => s.add(t.value.bigDecimal))
          assertTrue(
            gross == BigDecimal(units).bigDecimal.multiply(per.bigDecimal).setScale(2, java.math.RoundingMode.HALF_UP),
            sum.compareTo(gross) == 0,
            r.units.value == BigDecimal(units)
          )
        }
      },
      test("zero units give no due row and zero upcoming amounts") {
        check(Gen.int(0, 3)) { _ =>
          val rows = build(settings(taxed), "2026-06-12", Nil)
          assertTrue(rows.forall(r => r.status == PaymentStatus.Upcoming && r.gross.value.signum == 0 && r.net.value.signum == 0))
        }
      },
      test("the schedule is ordered by date whatever the order of the payments") {
        check(Gen.listOfN(5)(Gen.int(0, 700))) { offsets =>
          val payments = offsets.map(o =>
            PaymentPerUnit(day("2026-01-01").plusDays(o.toLong), PaymentType.Coupon, uah, Total.from("1").get, taxable = true)
          )
          val rows = build(settings(), "2026-06-12", thirty, payments = payments.distinctBy(_.date))
          assertTrue(rows.map(_.date) == rows.map(_.date).sorted)
        }
      }
    ),
    suite("payout of a holding account")(
      test("the rule wins, the account itself is the default, anything else has none") {
        val withRule = settings().copy(payouts = List(PayoutRule(broker, mono)))
        val known    = Map(
          mono    -> account(20, supports = List(uah, bond)),
          broker  -> account(21, supports = List(bond)),
          other   -> account(22, supports = Nil),
          retired -> account(23, active = false),
          system  -> account(24, role = Some(AccountRole.Opening)),
          cash    -> account(25, tpe = AccountType.Liability)
        )
        def of(s: HoldingSettings, a: AccountId, asset: Option[AssetId] = Some(uah)) = s.payoutOf(a, known, asset)
        assertTrue(
          of(withRule, broker).contains(mono),
          of(settings(), mono).contains(mono),
          of(settings(), broker).isEmpty,
          of(settings(), broker, None).contains(broker),
          of(settings(), other).contains(other),
          of(settings(), retired).isEmpty,
          of(settings(), system).isEmpty,
          of(settings(), cash).isEmpty,
          of(settings(), AccountId.fromLong(99)).isEmpty
        )
      }
    ),
    suite("payment parts")(
      test("each part is rounded on its own and the payment sums them") {
        val payment = PaymentPerUnit(day("2026-06-10"), PaymentType.Distribution, uah, Total.from("0.0835").get, taxable = true)
        val steps   = List(balance(mono, "2026-05-05", "1001"), balance(broker, "2026-05-05", "2001"), balance(other, "2026-05-05", "3001"))
        val rows    = build(settings(), "2026-06-12", steps, payments = List(payment))
        assertTrue(
          rows.head.parts.map(p => (p.account, p.units.value.toString, p.gross.value.toString)) == List(
            (mono, "1001", "83.58"),
            (broker, "2001", "167.08"),
            (other, "3001", "250.58")
          ),
          rows.head.gross.value.toString == "501.24",
          rows.head.net.value.toString == "501.24",
          rows.head.units.value == BigDecimal(6003)
        )
      },
      test("the payout of a part follows its rule, the default or nothing") {
        val steps = List(balance(mono, "2026-05-05", "20"), balance(broker, "2026-05-05", "10"), balance(other, "2026-05-05", "5"))
        val rows  = build(
          settings(),
          "2026-06-12",
          steps,
          payoutOf = (account, _) => if (account == broker) Some(mono) else if (account == mono) Some(mono) else None
        )
        assertTrue(rows.head.parts.map(p => (p.account, p.payoutAccount, p.status)) == List(
          (mono, Some(mono), PartStatus.Due),
          (broker, Some(mono), PartStatus.Due),
          (other, None, PartStatus.Due)
        ))
      },
      test("units are counted per account on the record date") {
        val payment = PaymentPerUnit(day("2026-06-20"), PaymentType.Distribution, uah, Total.from("1").get, taxable = true, Some(day("2026-05-31")))
        val steps   = List(balance(mono, "2026-01-05", "100"), balance(mono, "2026-06-05", "60"), balance(broker, "2026-06-01", "10"))
        val rows    = build(settings(), "2026-06-21", steps, payments = List(payment))
        assertTrue(rows.head.parts.map(p => (p.account, p.units.value.toString)) == List((mono, "100")), rows.head.units.value == BigDecimal(100))
      },
      test("a payment with one closed part stays due, with every part closed it is closed, and skipped parts leave the totals") {
        val entry    = online.walletstate.wallets.api.EntryId.fromLong(52)
        val recorded = ClosedPart(
          PartStatus.Recorded,
          JBigDecimal.valueOf(20),
          Some(mono),
          Some(RecordedAmounts(entry, uah, new JBigDecimal("1657.00"), Nil, new JBigDecimal("1657.00")))
        )
        val skipped = ClosedPart(PartStatus.Skipped, JBigDecimal.valueOf(10), None, None)
        val steps   = List(balance(mono, "2026-05-05", "20"), balance(broker, "2026-05-05", "10"))
        val key     = (day("2026-06-10"), PaymentType.Coupon)
        val partly  = build(settings(), "2026-06-12", steps, Map(key -> Map(mono -> recorded)))
        val closed  = build(settings(), "2026-06-12", steps, Map(key -> Map(mono -> recorded, broker -> skipped)))
        assertTrue(
          partly.head.status == PaymentStatus.Due,
          partly.head.parts.map(p => (p.account, p.status)) == List((mono, PartStatus.Recorded), (broker, PartStatus.Due)),
          partly.head.gross.value.toString == "2485.50",
          closed.head.status == PaymentStatus.Closed,
          closed.head.parts.map(_.status) == List(PartStatus.Recorded, PartStatus.Skipped),
          closed.head.parts(1).gross.value.toString == "828.50",
          closed.head.gross.value.toString == "1657.00",
          closed.head.units.value == BigDecimal(20),
          closed.head.net.value.toString == "1657.00"
        )
      },
      test("a skipped part of a payment the security no longer has is left out, a recorded one is listed") {
        val entry    = online.walletstate.wallets.api.EntryId.fromLong(53)
        val skipped  = ClosedPart(PartStatus.Skipped, JBigDecimal.valueOf(10), None, None)
        val recorded = ClosedPart(
          PartStatus.Recorded,
          JBigDecimal.valueOf(20),
          Some(mono),
          Some(RecordedAmounts(entry, uah, new JBigDecimal("5.00"), Nil, new JBigDecimal("5.00")))
        )
        val closed = Map(
          (day("2026-03-10"), PaymentType.Coupon) -> Map(broker -> skipped),
          (day("2026-04-10"), PaymentType.Coupon) -> Map(broker -> skipped, mono -> recorded)
        )
        val rows = build(settings(), "2026-06-12", thirty, closed)
        val gone = rows.filter(_.date.isBefore(day("2026-06-01")))
        assertTrue(gone.map(_.date) == List(day("2026-04-10")), gone.head.parts.map(_.account) == List(mono))
      }
    ),
    suite("link candidates")(
      test("an inflow against unsorted, a category or an expense is a candidate, a transfer and a split are not") {
        val known = Map(
          mono    -> account(20, supports = List(uah)),
          broker  -> account(21, supports = List(uah)),
          system  -> account(24, role = Some(AccountRole.Unsorted)),
          coupons -> account(30, tpe = AccountType.Income),
          pdfo    -> account(31, tpe = AccountType.Expense)
        )
        def posting(a: AccountId, amount: String, asset: AssetId = uah): Posting = Posting(a, asset, Amount.from(amount).get, None, Tags.empty)
        def inflow(ps: Posting*) = LinkCandidates.inflowOf(entryOf(1, ps.toList), mono, uah, known).map(_.account)
        assertTrue(
          inflow(posting(mono, "100"), posting(system, "-100")).contains(mono),
          inflow(posting(mono, "100"), posting(coupons, "-100")).contains(mono),
          inflow(posting(mono, "100"), posting(pdfo, "-100")).contains(mono),
          inflow(posting(mono, "100"), posting(broker, "-100")).isEmpty,
          inflow(posting(mono, "-100"), posting(system, "100")).isEmpty,
          inflow(posting(mono, "100", bond), posting(system, "-100", bond)).isEmpty,
          inflow(posting(mono, "60"), posting(mono, "40"), posting(system, "-100")).isEmpty,
          inflow(posting(mono, "100"), posting(system, "-100", bond), posting(system, "100", bond)).isEmpty
        )
      },
      test("the closest inflow comes first, then the closest date, linked entries are not offered, at most twenty") {
        val known = Map(mono -> account(20, supports = List(uah)), system -> account(24, role = Some(AccountRole.Unsorted)))
        def at(id: Long, date: String, amount: String): Entry =
          entryOf(
            id,
            List(Posting(mono, uah, Amount.from(amount).get, None, Tags.empty), Posting(system, uah, Amount.from(s"-$amount").get, None, Tags.empty)),
            s"${date}T09:00:00Z"
          )
        val entries =
          List(at(1, "2026-06-10", "1650.00"), at(2, "2026-06-11", "1657.00"), at(3, "2026-06-09", "1657.00"), at(4, "2026-06-10", "1657.00"))
        val near   = Closeness(new JBigDecimal("1657.00"), day("2026-06-10"), java.time.ZoneId.of("Europe/Kyiv"))
        val found  = LinkCandidates.of(entries, mono, uah, known, Set(EntryId.fromLong(4)), Some(near))
        val newest = LinkCandidates.of(entries, mono, uah, known, Set.empty, None)
        val many   = LinkCandidates.of((1L to 30L).toList.map(i => at(i, "2026-06-10", "1")), mono, uah, known, Set.empty, Some(near))
        assertTrue(
          found.map(_.entry.toLong) == List(2L, 3L, 1L),
          found.head.inflow.value.toString == "1657.00",
          found.head.accounts == List(system),
          newest.map(_.entry.toLong) ==
            List(2L, 3L, 4L, 1L).sortBy(id => entries.find(_.id.toLong == id).map(e => (-e.datetime.toEpochMilli, -id)).get),
          many.size == 20
        )
      }
    ),
    suite("linked amounts")(
      test("the bank paid less than computed: the taxes stay, the gross is the inflow plus them") {
        val payment  = PaymentPerUnit(day("2026-06-10"), PaymentType.Coupon, uah, Total.from("100").get, taxable = true)
        val pdfoOnly = settings(taxed.take(1))
        val one      = HoldingSchedule.linkedAmounts(payment, pdfoOnly, 2, JBigDecimal.TEN, new JBigDecimal("819.50"), None, None)
        val both     = HoldingSchedule.linkedAmounts(payment, settings(taxed), 2, JBigDecimal.TEN, new JBigDecimal("819.50"), None, None)
        assertTrue(
          one.exists(a => a.gross.toString == "999.50" && a.taxes.map(_.toString) == List("180.00")),
          both.exists(a => a.gross.toString == "1049.50" && a.taxes.map(_.toString) == List("180.00", "50.00"))
        )
      },
      test("a given gross has its taxes computed, and gross minus taxes must be the inflow") {
        val payment = PaymentPerUnit(day("2026-06-10"), PaymentType.Coupon, uah, Total.from("100").get, taxable = true)
        def of(inflow: String, gross: Option[String], taxes: Option[List[String]]) =
          HoldingSchedule.linkedAmounts(
            payment,
            settings(taxed),
            2,
            JBigDecimal.TEN,
            new JBigDecimal(inflow),
            gross.map(new JBigDecimal(_)),
            taxes.map(_.map(new JBigDecimal(_)))
          )
        assertTrue(
          of("770.00", Some("1000.00"), None).exists(_.taxes.map(_.toString) == List("180.00", "50.00")),
          of("819.50", Some("1000.00"), Some(List("180.00", "50.00"))).left.exists(_.field == "gross"),
          of("770.00", None, Some(List("180.00"))).left.exists(_.field == "taxes"),
          of("770.00", Some("1000.001"), None).left.exists(_.field == "gross"),
          of("770.00", Some("1000.00"), Some(List("180.00", "50.001"))).left.exists(_.field == "taxes[1]"),
          of("700.00", None, Some(List("200.00", "100.00"))).exists(_.gross.toString == "1000.00")
        )
      },
      test("an untaxed payment takes the inflow as its gross and no taxes") {
        val payment = PaymentPerUnit(day("2026-12-09"), PaymentType.Redemption, uah, Total.from("1000").get, taxable = false)
        def of(gross: Option[String], taxes: Option[List[String]]) =
          HoldingSchedule.linkedAmounts(
            payment,
            settings(),
            2,
            JBigDecimal.TEN,
            new JBigDecimal("10000.00"),
            gross.map(new JBigDecimal(_)),
            taxes.map(_.map(new JBigDecimal(_)))
          )
        assertTrue(
          of(None, None).exists(a => a.gross.toString == "10000.00" && a.taxes.isEmpty),
          of(Some("9999.00"), None).left.exists(_.field == "gross"),
          of(None, Some(List("1"))).left.exists(_.field == "taxes")
        )
      },
      test("a linked entry keeps the inflow and balances against the payment's side") {
        val inflow = Posting(mono, uah, Amount.from("819.50").get, None, Tags.empty)
        val posted = HoldingSchedule.linkedIncomePostings(
          settings(taxed),
          subject,
          uah,
          inflow,
          new JBigDecimal("1049.50"),
          List(new JBigDecimal("180.00"), new JBigDecimal("50.00"))
        )
        val redemption = BondPayments
          .untaxed(UntaxedPayment(
            subject,
            PaymentType.Redemption,
            bond,
            uah,
            new JBigDecimal("20000.00"),
            mono,
            AccountId.fromLong(99),
            List((broker, JBigDecimal.valueOf(20)))
          ))
          .map(HoldingSchedule.linkedUntaxed(_, mono, uah, Posting(mono, uah, Amount.from("20000.00").get, None, Tags.empty)))
        assertTrue(
          posted.map(p => (p.account.toLong, p.amount.value.toString, p.subject.nonEmpty)) ==
            List((20L, "819.50", false), (31L, "180.00", true), (32L, "50.00", true), (30L, "-1049.50", true)),
          Ledger.imbalances(posted).isEmpty,
          redemption.exists(e =>
            Ledger.imbalances(e.postings).isEmpty && e.postings.last.subject.isEmpty && e.postings.last.account == mono &&
              e.kind == EntryKind.Exchange
          )
        )
      }
    ),
    suite("recorded amounts and postings")(
      test("a redemption part is balanced and takes the units out of its account") {
        val entry = BondPayments
          .untaxed(
            UntaxedPayment(
              subject,
              PaymentType.Redemption,
              bond,
              uah,
              new JBigDecimal("10000.00"),
              mono,
              AccountId.fromLong(99),
              List((broker, JBigDecimal.valueOf(10)))
            )
          )
          .get
        val posted = entry.postings.map(p => (p.account.toLong, p.asset.toLong, p.amount.value.toString, p.subject.map(_.toLong)))
        assertTrue(
          entry.kind == EntryKind.Exchange,
          Ledger.imbalances(entry.postings).isEmpty,
          posted == List(
            (21L, 10L, "-10", Some(40L)),
            (99L, 10L, "10", None),
            (99L, 11L, "-10000.00", None),
            (20L, 11L, "10000.00", Some(40L))
          )
        )
      },
      test("a coupon is not posted as an untaxed payment") {
        val none = BondPayments.untaxed(UntaxedPayment(subject, PaymentType.Coupon, bond, uah, JBigDecimal.TEN, mono, AccountId.fromLong(99), Nil))
        assertTrue(none.isEmpty)
      },
      test("the income postings carry the subject on the taxes and the income, not on the payout") {
        val posted = HoldingSchedule.incomePostings(
          settings(taxed),
          subject,
          uah,
          mono,
          new JBigDecimal("1000.00"),
          List(new JBigDecimal("180.00"), JBigDecimal.ZERO),
          new JBigDecimal("820.00")
        )
        assertTrue(
          posted.map(p => (p.account.toLong, p.amount.value.toString, p.subject.nonEmpty)) == List(
            (20L, "820.00", false),
            (31L, "180.00", true),
            (30L, "-1000.00", true)
          ),
          Ledger.imbalances(posted).isEmpty
        )
      }
    )
  )
}
