package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object HoldingsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field")).sorted

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private def on(date: String): UIO[Unit] = TestClock.setTime(Instant.parse(s"${date}T10:00:00Z"))

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def asset(c: TestApp.Caller, tpe: String, ticker: String) =
    c.post("/api/assets", s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def account(c: TestApp.Caller, tpe: String, name: String, assets: List[String] = Nil) =
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""")

  private def subject(c: TestApp.Caller, name: String, link: Option[String]) =
    c.post("/api/subjects", s"""{"name":"$name"${link.fold("")(a => s""","link":{"type":"Asset","asset":"$a"}""")},"tags":[]}""")

  private def entry(c: TestApp.Caller, at: String, postings: List[(String, String, String)]) = {
    val ps = postings.map((a, s, amount) => s"""{"account":"$a","asset":"$s","amount":"$amount","tags":[]}""").mkString(",")
    c.post("/api/entries", s"""{"datetime":"$at","tags":[],"postings":[$ps]}""")
  }

  private final case class World(
      uah: String,
      bond: String,
      mono: String,
      broker: String,
      capital: String,
      income: String,
      pdfo: String,
      levy: String,
      subject: String
  )

  private def coupon(date: String, amount: String = "82.85") = s"""{"date":"$date","amount":"$amount"}"""

  private def bondTerms(w: World, coupons: List[String]): String =
    s"""{"faceValue":"1000","faceAsset":"${w.uah}","issuedOn":"2024-01-10","maturesOn":"2026-12-09","coupons":[${coupons.mkString(",")}]}"""

  // A bond «ОВДП 238968» with its terms, and the subject linked to it; nothing held yet.
  private def world(c: TestApp.Caller, terms: Boolean = true, coupons: List[String] = List(coupon("2026-06-10"), coupon("2026-12-09"))): Task[World] =
    for {
      uah     <- asset(c, "Fiat", "UAH").map(id)
      bond    <- asset(c, "Bond", "UA4000238968").map(id)
      mono    <- account(c, "Asset", "Mono Savings", List(uah, bond)).map(id)
      broker  <- account(c, "Asset", "ICU Broker", List(bond)).map(id)
      capital <- account(c, "Equity", "Капітал").map(id)
      income  <- account(c, "Income", "Купони").map(id)
      pdfo    <- account(c, "Expense", "ПДФО").map(id)
      levy    <- account(c, "Expense", "Військовий збір").map(id)
      sub     <- subject(c, "ОВДП 238968", Some(bond)).map(id)
      w = World(uah, bond, mono, broker, capital, income, pdfo, levy, sub)
      _ <- ZIO.when(terms)(c.put(s"/api/assets/$bond/bond", bondTerms(w, coupons)))
    } yield w

  private def buy(c: TestApp.Caller, w: World, account: String, units: String, at: String) =
    entry(c, s"${at}T10:00:00Z", List((account, w.bond, units), (w.capital, w.bond, s"-$units")))

  private def taxesJson(w: World): String =
    s"""[{"name":"ПДФО","rate":"18","account":"${w.pdfo}"},{"name":"Військовий збір","rate":"5","account":"${w.levy}"}]"""

  private def payoutsJson(rules: List[(String, String)]): String =
    rules.map((account, payout) => s"""{"account":"$account","payoutAccount":"$payout"}""").mkString("[", ",", "]")

  private def settings(w: World, payouts: List[(String, String)] = Nil, income: Option[String] = None, taxes: String = "[]") =
    s"""{"payouts":${payoutsJson(payouts)},"incomeAccount":"${income.getOrElse(w.income)}","taxes":$taxes}"""

  private def setSettings(c: TestApp.Caller, subject: String, body: String) = c.put(s"/api/subjects/$subject/holding", body)

  private def schedule(c: TestApp.Caller, subject: String) = c.get(s"/api/subjects/$subject/holding/schedule")

  // The part of the account of the world's `mono` unless the body names one.
  private def record(c: TestApp.Caller, w: World, body: String) =
    c.post(
      s"/api/subjects/${w.subject}/holding/payments",
      if (body.contains("\"account\"")) body else body.replaceFirst("\\{", s"""{"account":"${w.mono}",""")
    )

  private def payments(r: TestResponse): List[Json.Obj] = objects(r.at("payments"))

  private def parts(p: Json.Obj): List[Json.Obj] = objects(p.get("parts"))

  private def amountsOf(p: Json.Obj): List[String] =
    (p.get("gross").toList ++ p.get("taxes").toList.flatMap { case Json.Arr(xs) => xs.toList; case _ => Nil } ++ p.get("net").toList).collect {
      case Json.Str(s) => s
    }

  private def postingsOf(r: TestResponse): List[(String, String, String, Option[String])] =
    objects(r.at("postings")).map(p => (field(p, "account").get, field(p, "asset").get, field(p, "amount").get, field(p, "subject")))

  private def balanceOf(c: TestApp.Caller, account: String, asset: String): Task[String] =
    c.get(s"/api/balances?account=$account").map(r =>
      objects(Some(r.json)).find(field(_, "asset").contains(asset)).flatMap(field(_, "amount")).getOrElse("0")
    )

  private def fixture = TestApp.routes()

  def spec =
    (suite("Holdings")(
      test("a member turns a subject into a bond holding, replaces and removes the settings") {
        for {
          _       <- on("2026-06-12")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          before  <- c.get("/api/subjects")
          set     <- setSettings(c, w.subject, settings(w, payouts = List((w.broker, w.mono)), taxes = taxesJson(w)))
          read    <- c.get(s"/api/subjects/${w.subject}/holding")
          after   <- c.get("/api/subjects")
          again   <- setSettings(c, w.subject, settings(w))
          gone    <- c.delete(s"/api/subjects/${w.subject}/holding")
          missing <- c.get(s"/api/subjects/${w.subject}/holding")
          last    <- c.get("/api/subjects")
          taxes   <- TestSql.count("holding_taxes")
          rules   <- TestSql.count("holding_payouts")
          rows    <- TestSql.count("holding_settings")
        } yield assertTrue(
          objects(Some(before.json)).flatMap(field(_, "kind")) == List("General"),
          set.status == Status.Ok,
          set.str("subject").contains(w.subject),
          set.str("asset").contains(w.bond),
          set.at("payouts").exists(_.toString == s"""[{"account":"${w.broker}","payoutAccount":"${w.mono}"}]"""),
          read.at("payouts").map(_.toString) == set.at("payouts").map(_.toString),
          set.at("zone").isEmpty,
          set.at("taxes").exists(_.toString ==
            s"""[{"name":"ПДФО","rate":"18","account":"${w.pdfo}"},{"name":"Військовий збір","rate":"5","account":"${w.levy}"}]"""),
          read.at("taxes").map(_.toString) == set.at("taxes").map(_.toString),
          objects(Some(after.json)).flatMap(field(_, "kind")) == List("Bond"),
          again.status == Status.Ok,
          again.at("taxes").contains(Json.Arr()),
          again.at("payouts").contains(Json.Arr()),
          gone.status == Status.NoContent,
          missing.status == Status.NotFound,
          missing.str("error").contains("HoldingSettingsNotFound"),
          objects(Some(last.json)).flatMap(field(_, "kind")) == List("General"),
          objects(Some(last.json)).flatMap(o => o.get("link").map(_.toString)).forall(_.contains(w.bond)),
          taxes == 0,
          rules == 0,
          rows == 0
        )
      },
      test("a subject must be linked to a wallet bond that no other holding uses") {
        for {
          routes   <- fixture
          (c, _)   <- member(routes, "alice")
          w        <- world(c)
          none     <- subject(c, "Без зв'язку", None).map(id)
          byFiat   <- subject(c, "На гривні", Some(w.uah)).map(id)
          byAcct   <- c.post("/api/subjects", s"""{"name":"На рахунку","link":{"type":"Account","account":"${w.mono}"},"tags":[]}""").map(id)
          off      <- asset(c, "Bond", "OFF").map(id)
          disabled <- subject(c, "Вимкнена", Some(off)).map(id)
          _        <- c.post(s"/api/wallet-assets/$off/disable")
          mine     <- setSettings(c, w.subject, settings(w))
          twin     <- subject(c, "Двійник", Some(w.bond)).map(id)
          refused  <- ZIO.foreach(List(none, byFiat, byAcct, disabled, twin))(s => setSettings(c, s, settings(w)))
          count    <- TestSql.count("holding_settings")
        } yield assertTrue(
          mine.status == Status.Ok,
          refused.forall(r => r.status == Status.Conflict && r.str("error").contains("HoldingSubjectInvalid")),
          refused.size == 5,
          count == 1
        )
      },
      test("an update keeps working after the bond was disabled") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setSettings(c, w.subject, settings(w))
          _      <- c.post(s"/api/wallet-assets/${w.bond}/disable")
          kept   <- setSettings(c, w.subject, settings(w, taxes = taxesJson(w)))
          _      <- c.delete(s"/api/subjects/${w.subject}/holding")
          fresh  <- setSettings(c, w.subject, settings(w))
        } yield assertTrue(kept.status == Status.Ok, fresh.status == Status.Conflict, fresh.str("error").contains("HoldingSubjectInvalid"))
      },
      test("the link of a holding cannot change, its name can") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          other  <- asset(c, "Bond", "OTHER").map(id)
          _      <- setSettings(c, w.subject, settings(w))
          link = s""","link":{"type":"Asset","asset":"${w.bond}"}"""
          moved    <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"ОВДП","link":{"type":"Asset","asset":"$other"},"tags":[]}""")
          unlinked <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"ОВДП","tags":[]}""")
          renamed  <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"ОВДП новий"$link,"tags":[]}""")
          _        <- c.delete(s"/api/subjects/${w.subject}/holding")
          free     <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"ОВДП новий","tags":[]}""")
          _        <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"ОВДП новий"$link,"tags":[]}""")
          _        <- setSettings(c, w.subject, settings(w))
          direct   <- TestSql.execute(s"UPDATE subjects SET link_asset_id = $other WHERE id = ${w.subject}").either
        } yield assertTrue(
          moved.status == Status.Conflict,
          moved.str("error").contains("SubjectLinkLocked"),
          unlinked.str("error").contains("SubjectLinkLocked"),
          renamed.status == Status.Ok,
          renamed.str("kind").contains("Bond"),
          free.status == Status.Ok,
          direct.isLeft
        )
      },
      test("references must be of the right type and accept the payment asset") {
        for {
          routes      <- fixture
          (c, _)      <- member(routes, "alice")
          w           <- world(c)
          usd         <- asset(c, "Fiat", "USD").map(id)
          usdOnly     <- account(c, "Asset", "Долари", List(usd)).map(id)
          retired     <- account(c, "Asset", "Старий").map(id)
          _           <- c.post(s"/api/accounts/$retired/retire")
          closed      <- account(c, "Expense", "Закритий").map(id)
          _           <- c.post(s"/api/accounts/$closed/retire")
          unsupported <- setSettings(c, w.subject, settings(w, payouts = List((w.broker, w.mono), (w.mono, usdOnly))))
          asExpense   <- setSettings(c, w.subject, settings(w, payouts = List((w.mono, w.pdfo))))
          retiredPay  <- setSettings(c, w.subject, settings(w, payouts = List((w.mono, retired))))
          expenseAcct <- setSettings(c, w.subject, settings(w, payouts = List((w.pdfo, w.mono))))
          retiredAcct <- setSettings(c, w.subject, settings(w, payouts = List((retired, w.mono))))
          asIncome    <- setSettings(c, w.subject, settings(w, income = Some(w.pdfo)))
          incomeTax   <- setSettings(c, w.subject, settings(w, taxes = s"""[{"name":"Т","rate":"1","account":"${w.income}"}]"""))
          closedTax   <- setSettings(
            c,
            w.subject,
            settings(w, taxes = s"""[{"name":"А","rate":"1","account":"${w.pdfo}"},{"name":"Т","rate":"1","account":"$closed"}]""")
          )
          unknown <- setSettings(c, w.subject, settings(w, payouts = List((w.mono, "12345"))))
          ok      <- setSettings(c, w.subject, settings(w))
          rows    <- TestSql.count("holding_settings")
        } yield assertTrue(
          List(unsupported, asExpense, retiredPay, expenseAcct, retiredAcct, asIncome, incomeTax, closedTax, unknown).forall(r =>
            r.status == Status.Conflict && r.str("error").contains("HoldingReferenceInvalid")
          ),
          unsupported.at("details", "field").contains(Json.Str("payouts[1].payoutAccount")),
          asExpense.at("details", "field").contains(Json.Str("payouts[0].payoutAccount")),
          retiredPay.at("details", "field").contains(Json.Str("payouts[0].payoutAccount")),
          expenseAcct.at("details", "field").contains(Json.Str("payouts[0].account")),
          retiredAcct.at("details", "field").contains(Json.Str("payouts[0].account")),
          asIncome.at("details", "field").contains(Json.Str("incomeAccount")),
          incomeTax.at("details", "field").contains(Json.Str("taxes[0].account")),
          closedTax.at("details", "field").contains(Json.Str("taxes[1].account")),
          unknown.at("details", "field").contains(Json.Str("payouts[0].payoutAccount")),
          ok.status == Status.Ok,
          rows == 1
        )
      },
      test("a bond with holding settings keeps its type, also without terms") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c, terms = false)
          _      <- setSettings(c, w.subject, settings(w))
          locked <-
            c.put(s"/api/assets/${w.bond}", """{"type":"Stock","ticker":"UA4000238968","name":"UA4000238968","identifiers":[],"isActive":true}""")
          _     <- c.delete(s"/api/subjects/${w.subject}/holding")
          freed <-
            c.put(s"/api/assets/${w.bond}", """{"type":"Stock","ticker":"UA4000238968","name":"UA4000238968","identifiers":[],"isActive":true}""")
        } yield assertTrue(locked.status == Status.Conflict, locked.str("error").contains("AssetTypeLocked"), freed.status == Status.Ok)
      },
      test("a bond without terms accepts any payout account") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c, terms = false)
          usd     <- asset(c, "Fiat", "USD").map(id)
          usdOnly <- account(c, "Asset", "Долари", List(usd)).map(id)
          ok      <- setSettings(c, w.subject, settings(w, payouts = List((w.broker, usdOnly))))
        } yield assertTrue(ok.status == Status.Ok)
      },
      test("invalid bodies are reported together and store nothing") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          taxes  <- setSettings(
            c,
            w.subject,
            settings(w, taxes = s"""[{"name":"ПДФО","rate":"100","account":"${w.pdfo}"},{"name":" пдфо ","rate":"5","account":"${w.levy}"}]""")
          )
          many <- setSettings(
            c,
            w.subject,
            settings(w, taxes = (1 to 6).map(i => s"""{"name":"Т$i","rate":"1","account":"${w.pdfo}"}""").mkString("[", ",", "]"))
          )
          twice <- setSettings(c, w.subject, settings(w, payouts = List((w.broker, w.mono), (w.mono, w.mono), (w.broker, w.mono))))
          lots  <- setSettings(c, w.subject, settings(w, payouts = (1 to 51).toList.map(i => (s"${1000 + i}", w.mono))))
          rec   <- record(c, w, """{"date":"10.06.2026","type":"Bonus","gross":"0","taxes":["-1"]}""")
          rows  <- TestSql.count("holding_settings")
        } yield assertTrue(
          taxes.status == Status.BadRequest,
          taxes.str("error").contains("ValidationFailed"),
          violated(taxes) == List("taxes[0].rate", "taxes[1].name"),
          violated(many) == List("taxes"),
          violated(twice) == List("payouts[2].account"),
          violated(lots) == List("payouts"),
          violated(rec) == List("date", "gross", "taxes[0]", "type"),
          rows == 0
        )
      },
      test("unknown and foreign subjects are not found on every route") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          theirs <- world(x)
          p = "/holding"
          reads <- ZIO.foreach(List(
            s"/api/subjects/${theirs.subject}$p",
            s"/api/subjects/${theirs.subject}$p/schedule",
            "/api/subjects/12345/holding"
          ))(c.get(_))
          put    <- setSettings(c, theirs.subject, settings(w))
          del    <- c.delete(s"/api/subjects/${theirs.subject}$p")
          rec    <- record(c, theirs, """{"date":"2026-06-10","type":"Coupon"}""")
          noSets <- ZIO.foreach(List(
            c.get(s"/api/subjects/${w.subject}$p"),
            c.get(s"/api/subjects/${w.subject}$p/schedule"),
            c.delete(s"/api/subjects/${w.subject}$p"),
            record(c, w, """{"date":"2026-06-10","type":"Coupon"}""")
          ))(identity)
        } yield assertTrue(
          (reads ++ List(put, del, rec)).forall(r => r.status == Status.NotFound && r.str("error").contains("SubjectNotFound")),
          noSets.forall(r => r.status == Status.NotFound && r.str("error").contains("HoldingSettingsNotFound"))
        )
      },
      test("a due coupon of the units held on every account, then the upcoming payments") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c, coupons = List(coupon("2025-12-10"), coupon("2026-06-10"), coupon("2026-12-09")))
          _      <- buy(c, w, w.mono, "20", "2026-05-05")
          _      <- buy(c, w, w.broker, "10", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w, taxes = taxesJson(w)))
          r      <- schedule(c, w.subject)
        } yield {
          val ps = payments(r)
          assertTrue(
            r.status == Status.Ok,
            r.str("units").contains("30"),
            ps.map(p => (field(p, "date").get, field(p, "type").get, field(p, "status").get)) == List(
              ("2026-06-10", "Coupon", "Due"),
              ("2026-12-09", "Coupon", "Upcoming"),
              ("2026-12-09", "Redemption", "Upcoming")
            ),
            ps.forall(p => field(p, "asset").contains(w.uah) && field(p, "units").contains("30")),
            field(ps.head, "perUnit").contains("82.85"),
            parts(ps.head).map(p => (field(p, "account").get, field(p, "units").get, field(p, "payoutAccount"), field(p, "status").get)) == List(
              (w.mono, "20", Some(w.mono), "Due"),
              (w.broker, "10", None, "Due")
            ),
            parts(ps.head).map(amountsOf) == List(List("1657.00", "298.26", "82.85", "1275.89"), List("828.50", "149.13", "41.43", "637.94")),
            parts(ps(1)).map(field(_, "status").get) == List("Upcoming", "Upcoming"),
            amountsOf(ps.head) == List("2485.50", "447.39", "124.28", "1913.83"),
            amountsOf(ps(2)) == List("30000.00", "30000.00"),
            parts(ps(2)).forall(p => p.get("entry").forall(_ == Json.Null))
          )
        }
      },
      test("a bond without terms has an empty schedule") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c, terms = false)
          _      <- buy(c, w, w.mono, "20", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          r      <- schedule(c, w.subject)
        } yield assertTrue(r.status == Status.Ok, payments(r).isEmpty)
      },
      test("recording a coupon creates the income entry with the subject on the income") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "30", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          r      <- record(c, w, """{"date":"2026-06-10","type":"Coupon","description":"Купон за червень"}""")
          e      <- c.get(s"/api/entries/${r.str("entry").getOrElse("0")}")
          after  <- schedule(c, w.subject)
          report <- c.get(s"/api/subjects/${w.subject}/report?period=Year")
          bal    <- balanceOf(c, w.mono, w.uah)
          links  <- TestSql.count("holding_payments")
          stored <- TestSql.strings("SELECT units FROM holding_payments")
        } yield assertTrue(
          r.status == Status.Created,
          r.str("status").contains("Recorded"),
          r.str("account").contains(w.mono),
          r.str("payoutAccount").contains(w.mono),
          r.str("units").contains("30"),
          r.str("gross").contains("2485.50"),
          r.str("net").contains("2485.50"),
          e.str("kind").contains("Income"),
          e.str("datetime").contains("2026-06-10T09:00:00Z"),
          e.at("zone").isEmpty,
          e.str("description").contains("Купон за червень"),
          postingsOf(e) == List((w.mono, w.uah, "2485.50", None), (w.income, w.uah, "-2485.50", Some(w.subject))),
          bal == "2485.50",
          field(payments(after).head, "status").contains("Closed"),
          parts(payments(after).head).map(p => (field(p, "status"), field(p, "entry"))) == List((Some("Recorded"), r.str("entry"))),
          field(payments(after)(1), "status").contains("Upcoming"),
          objects(report.at("rows")).map(o => (field(o, "account").get, field(o, "amount").get)).toSet == Set((w.income, "-2485.50")),
          links == 1,
          stored.map(BigDecimal(_)) == List(BigDecimal(30))
        )
      },
      test("a taxed coupon is posted with its taxes, and the amounts can be corrected") {
        for {
          _        <- on("2026-06-12")
          routes   <- fixture
          (c, _)   <- member(routes, "alice")
          w        <- world(c, coupons = List(coupon("2026-06-10"), coupon("2026-06-11"), coupon("2026-06-12")))
          _        <- buy(c, w, w.mono, "10", "2026-05-05")
          _        <- setSettings(c, w.subject, settings(w, taxes = taxesJson(w)))
          first    <- record(c, w, """{"date":"2026-06-10","type":"Coupon"}""")
          e1       <- c.get(s"/api/entries/${first.str("entry").getOrElse("0")}")
          explicit <- record(c, w, """{"date":"2026-06-11","type":"Coupon","gross":"1000.00","taxes":["180.00","50.00"]}""")
          e2       <- c.get(s"/api/entries/${explicit.str("entry").getOrElse("0")}")
          alone    <- record(c, w, """{"date":"2026-06-12","type":"Coupon","gross":"1000.00"}""")
          e3       <- c.get(s"/api/entries/${alone.str("entry").getOrElse("0")}")
          after    <- schedule(c, w.subject)
        } yield assertTrue(
          first.status == Status.Created,
          postingsOf(e1) == List(
            (w.mono, w.uah, "637.94", None),
            (w.pdfo, w.uah, "149.13", Some(w.subject)),
            (w.levy, w.uah, "41.43", Some(w.subject)),
            (w.income, w.uah, "-828.50", Some(w.subject))
          ),
          postingsOf(e2).map(p => (p._3, p._4.nonEmpty)) == List(("770.00", false), ("180.00", true), ("50.00", true), ("-1000.00", true)),
          postingsOf(e3).map(_._3) == List("770.00", "180.00", "50.00", "-1000.00"),
          payments(after).take(3).map(amountsOf) == List(
            List("828.50", "149.13", "41.43", "637.94"),
            List("1000.00", "180.00", "50.00", "770.00"),
            List("1000.00", "180.00", "50.00", "770.00")
          )
        )
      },
      test("a corrected gross without taxes follows the amount") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "30", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          r      <- record(c, w, """{"date":"2026-06-10","type":"Coupon","gross":"2485.49"}""")
          after  <- schedule(c, w.subject)
        } yield assertTrue(
          r.status == Status.Created,
          r.str("gross").contains("2485.49"),
          amountsOf(payments(after).head) == List("2485.49", "2485.49")
        )
      },
      test("given amounts must fit the settings, the scale and the gross") {
        for {
          _       <- on("2026-12-10")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          _       <- buy(c, w, w.mono, "30", "2026-05-05")
          _       <- setSettings(c, w.subject, settings(w, taxes = taxesJson(w)))
          count   <- record(c, w, """{"date":"2026-06-10","type":"Coupon","gross":"1000","taxes":["1"]}""")
          fine    <- record(c, w, """{"date":"2026-06-10","type":"Coupon","gross":"100.001"}""")
          taxFine <- record(c, w, """{"date":"2026-06-10","type":"Coupon","gross":"1000","taxes":["1","0.001"]}""")
          net     <- record(c, w, """{"date":"2026-06-10","type":"Coupon","gross":"100","taxes":["60","40"]}""")
          untaxed <- record(c, w, """{"date":"2026-12-09","type":"Redemption","taxes":["1"]}""")
          entries <- c.get("/api/entries")
        } yield assertTrue(
          List(count, fine, taxFine, net, untaxed).forall(r =>
            r.status == Status.Conflict && r.str("error").contains("HoldingPaymentAmountsInvalid")
          ),
          count.at("details", "field").contains(Json.Str("taxes")),
          fine.at("details", "field").contains(Json.Str("gross")),
          taxFine.at("details", "field").contains(Json.Str("taxes[1]")),
          net.at("details", "field").contains(Json.Str("gross")),
          untaxed.at("details", "field").contains(Json.Str("taxes")),
          objects(entries.at("items")).size == 1
        )
      },
      test("the redemption is recorded per part, each taking the units out of its account to its payout account") {
        for {
          _      <- on("2026-12-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "20", "2026-05-05")
          _      <- buy(c, w, w.broker, "10", "2026-06-01")
          _      <- setSettings(c, w.subject, settings(w, payouts = List((w.broker, w.mono)), taxes = taxesJson(w)))
          r1     <- record(c, w, """{"date":"2026-12-09","type":"Redemption"}""")
          half   <- schedule(c, w.subject)
          r2     <- record(c, w, s"""{"date":"2026-12-09","type":"Redemption","account":"${w.broker}"}""")
          e1     <- c.get(s"/api/entries/${r1.str("entry").getOrElse("0")}")
          e2     <- c.get(s"/api/entries/${r2.str("entry").getOrElse("0")}")
          after  <- schedule(c, w.subject)
          bond   <- balanceOf(c, w.mono, w.bond)
          other  <- balanceOf(c, w.broker, w.bond)
          uah    <- balanceOf(c, w.mono, w.uah)
          again  <- record(c, w, """{"date":"2026-12-09","type":"Redemption"}""")
        } yield {
          val p1 = postingsOf(e1)
          val p2 = postingsOf(e2)
          assertTrue(
            r1.status == Status.Created,
            r1.str("gross").contains("20000.00"),
            r1.at("taxes").contains(Json.Arr()),
            r1.str("net").contains("20000.00"),
            r2.str("payoutAccount").contains(w.mono),
            e1.str("kind").contains("Exchange"),
            e2.str("kind").contains("Exchange"),
            e1.str("datetime").contains("2026-12-09T10:00:00Z"),
            p1.size == 4,
            p1(0) == (w.mono, w.bond, "-20", Some(w.subject)),
            p1(1)._2 == w.bond && p1(1)._3 == "20" && p1(1)._4.isEmpty,
            p1(2) == (p1(1)._1, w.uah, "-20000.00", None),
            p1(3) == (w.mono, w.uah, "20000.00", Some(w.subject)),
            p2(0) == (w.broker, w.bond, "-10", Some(w.subject)),
            p2(3) == (w.mono, w.uah, "10000.00", Some(w.subject)),
            payments(half).find(p => field(p, "type").contains("Redemption")).exists(p =>
              field(p, "status").contains("Due") && parts(p).map(field(_, "status").get) == List("Recorded", "Due")
            ),
            bond == "0",
            other == "0",
            uah == "30000.00",
            after.str("units").contains("0"),
            payments(after).exists(p =>
              field(p, "type").contains("Redemption") && field(p, "status").contains("Closed") && field(p, "units").contains("30") &&
                field(p, "asset").contains(w.uah) && amountsOf(p) == List("30000.00", "30000.00")
            ),
            again.str("error").contains("HoldingPartClosed")
          )
        }
      },
      test("a payment must exist, be due and have units") {
        for {
          _        <- on("2026-06-12")
          routes   <- fixture
          (c, _)   <- member(routes, "alice")
          w        <- world(c, coupons = List(coupon("2025-12-10"), coupon("2026-06-10"), coupon("2026-12-09")))
          _        <- buy(c, w, w.mono, "30", "2026-05-05")
          _        <- setSettings(c, w.subject, settings(w))
          future   <- record(c, w, """{"date":"2026-12-09","type":"Coupon"}""")
          missing  <- record(c, w, """{"date":"2026-06-11","type":"Coupon"}""")
          notRedem <- record(c, w, """{"date":"2026-06-10","type":"Redemption"}""")
          nothing  <- record(c, w, """{"date":"2025-12-10","type":"Coupon"}""")
          entries  <- c.get("/api/entries")
          links    <- TestSql.count("holding_payments")
        } yield assertTrue(
          future.status == Status.Conflict,
          future.str("error").contains("HoldingPaymentNotDue"),
          missing.status == Status.NotFound,
          missing.str("error").contains("HoldingPaymentNotFound"),
          notRedem.str("error").contains("HoldingPaymentNotFound"),
          nothing.status == Status.Conflict,
          nothing.str("error").contains("HoldingNotHeld"),
          objects(entries.at("items")).size == 1,
          links == 0
        )
      },
      test("a payment is recorded once, also under concurrent requests, and deleting the entry frees it") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "30", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          body = """{"date":"2026-06-10","type":"Coupon"}"""
          both  <- ZIO.collectAllPar(List.fill(2)(record(c, w, body)))
          again <- record(c, w, body)
          links <- TestSql.count("holding_payments")
          made = both.find(_.status == Status.Created).flatMap(_.str("entry")).getOrElse("")
          del    <- c.delete(s"/api/entries/$made?version=1")
          freed  <- schedule(c, w.subject)
          links2 <- TestSql.count("holding_payments")
          redo   <- record(c, w, body)
        } yield assertTrue(
          both.map(_.status).toSet == Set(Status.Created, Status.Conflict),
          both.filter(_.status == Status.Conflict).forall(_.str("error").contains("HoldingPartClosed")),
          again.str("error").contains("HoldingPartClosed"),
          again.at("details", "status").contains(Json.Str("Recorded")),
          links == 1,
          del.status == Status.NoContent,
          field(payments(freed).head, "status").contains("Due"),
          parts(payments(freed).head).map(field(_, "status").get) == List("Due"),
          amountsOf(payments(freed).head) == List("2485.50", "2485.50"),
          links2 == 0,
          redo.status == Status.Created
        )
      },
      test("an edited entry changes the amounts its payment shows") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "30", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          r      <- record(c, w, """{"date":"2026-06-10","type":"Coupon"}""")
          made = r.str("entry").getOrElse("")
          ps   =
            s"""[{"account":"${w.mono}","asset":"${w.uah}","amount":"2480.00","tags":[]},{"account":"${w.income}","asset":"${w.uah}","amount":"-2480.00","subject":"${w.subject}","tags":[]}]"""
          edit <- c.put(
            s"/api/entries/$made",
            s"""{"version":1,"datetime":"2026-06-10T09:00:00Z","kind":"Income","tags":[],"postings":$ps}"""
          )
          after <- schedule(c, w.subject)
        } yield assertTrue(
          edit.status == Status.Ok,
          amountsOf(payments(after).head) == List("2480.00", "2480.00"),
          payments(after).head.get("units").contains(Json.Str("30"))
        )
      },
      test("removing the settings keeps the recorded payment and its entry") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "30", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          r      <- record(c, w, """{"date":"2026-06-10","type":"Coupon"}""")
          gone   <- c.delete(s"/api/subjects/${w.subject}/holding")
          e      <- c.get(s"/api/entries/${r.str("entry").getOrElse("0")}")
          report <- c.get(s"/api/subjects/${w.subject}/report?period=Year")
          links  <- TestSql.count("holding_payments")
          again  <- setSettings(c, w.subject, settings(w))
          sched  <- schedule(c, w.subject)
        } yield assertTrue(
          gone.status == Status.NoContent,
          e.status == Status.Ok,
          objects(report.at("rows")).map(o => (field(o, "account").get, field(o, "amount").get)).toSet == Set((w.income, "-2485.50")),
          links == 1,
          again.status == Status.Ok,
          field(payments(sched).head, "status").contains("Closed")
        )
      },
      test("a recorded coupon survives a change of the terms") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "30", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          _      <- record(c, w, """{"date":"2026-06-10","type":"Coupon"}""")
          _      <- c.put(s"/api/assets/${w.bond}/bond", bondTerms(w, List(coupon("2026-06-11"), coupon("2026-12-09"))))
          moved  <- schedule(c, w.subject)
          _      <- c.delete(s"/api/assets/${w.bond}/bond")
          gone   <- schedule(c, w.subject)
        } yield assertTrue(
          payments(moved).take(2).map(p => (field(p, "date").get, field(p, "status").get)) == List(("2026-06-10", "Closed"), ("2026-06-11", "Due")),
          field(payments(moved).head, "units").contains("30"),
          payments(gone).map(p => field(p, "status").get) == List("Closed"),
          payments(gone).head.get("perUnit").contains(Json.Null) || payments(gone).head.get("perUnit").isEmpty
        )
      },
      test("the overview lists the wallet's holdings with units, the next payment and the due ones") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          bare   <- asset(c, "Bond", "BARE").map(id)
          sub2   <- subject(c, "Безумовна", Some(bare)).map(id)
          theirs <- world(x)
          _      <- buy(c, w, w.mono, "30", "2026-05-05")
          _      <- buy(c, w, w.mono, "5", "2026-05-05")
          any    <- account(c, "Asset", "Будь-який").map(id)
          _      <- entry(c, "2026-05-06T10:00:00Z", List((any, bare, "7"), (w.capital, bare, "-7")))
          _      <- buy(x, theirs, theirs.mono, "10", "2026-05-05")
          _      <- setSettings(c, w.subject, settings(w))
          _      <- setSettings(c, sub2, settings(w))
          _      <- setSettings(x, theirs.subject, settings(theirs))
          _      <- c.post(s"/api/subjects/$sub2/retire")
          r      <- c.get("/api/holdings")
          other  <- x.get("/api/holdings")
        } yield {
          val items  = objects(Some(r.json))
          val byName = items.map(o => field(o.get("subject").get.asInstanceOf[Json.Obj], "name").get -> o).toMap
          val priced = byName("ОВДП 238968")
          val bare0  = byName("Безумовна")
          assertTrue(
            r.status == Status.Ok,
            items.size == 2,
            field(priced, "kind").contains("Bond"),
            field(priced, "units").contains("35"),
            priced.get("bond").exists(_.toString.contains(""""faceValue":"1000"""")),
            priced.get("bond").exists(_.toString.contains(""""maturesOn":"2026-12-09"""")),
            priced.get("nextPayment").exists(_.toString == """{"date":"2026-12-09","type":"Coupon","net":"2899.75","forecast":false}"""),
            objects(priced.get("due")).map(p => (field(p, "date").get, field(p, "status").get)) == List(("2026-06-10", "Due")),
            field(bare0, "units").contains("7"),
            bare0.get("bond").contains(Json.Null),
            bare0.get("nextPayment").contains(Json.Null),
            objects(bare0.get("due")).isEmpty,
            bare0.get("subject").exists(_.toString.contains(""""isActive":false""")),
            objects(Some(other.json)).size == 1
          )
        }
      },
      test("holding tables are isolated per wallet and refuse cross-wallet references") {
        for {
          _       <- on("2026-06-12")
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          w       <- world(c)
          theirs  <- world(x)
          _       <- buy(c, w, w.mono, "30", "2026-05-05")
          _       <- buy(x, theirs, theirs.mono, "30", "2026-05-05")
          _       <- setSettings(c, w.subject, settings(w, payouts = List((w.broker, w.mono)), taxes = taxesJson(w)))
          _       <- setSettings(x, theirs.subject, settings(theirs, payouts = List((theirs.broker, theirs.mono)), taxes = taxesJson(theirs)))
          mine    <- record(c, w, """{"date":"2026-06-10","type":"Coupon"}""")
          _       <- record(x, theirs, """{"date":"2026-06-10","type":"Coupon"}""")
          seen    <- ZIO.foreach(List("holding_settings", "holding_taxes", "holding_payouts", "holding_payments"))(t =>
            TestSql.asApp(Map("app.wallet_id" -> cw))(s"SELECT count(*) FROM $t").map(_.head.toInt).zip(TestSql.count(t))
          )
          income  <- TestSql.execute(s"UPDATE holding_settings SET income_account_id = ${theirs.income} WHERE subject_id = ${w.subject}").either
          payout  <- TestSql.execute(s"UPDATE holding_payouts SET payout_account_id = ${theirs.mono} WHERE subject_id = ${w.subject}").either
          ruled   <- TestSql.execute(s"UPDATE holding_payouts SET account_id = ${theirs.broker} WHERE subject_id = ${w.subject}").either
          tax     <- TestSql.execute(s"UPDATE holding_taxes SET tax_account_id = ${theirs.pdfo} WHERE subject_id = ${w.subject} AND idx = 0").either
          entryOf <- TestSql.strings(s"SELECT entry_id FROM holding_payments WHERE subject_id = ${theirs.subject}").map(_.head)
          payment <- TestSql.execute(s"UPDATE holding_payments SET entry_id = $entryOf WHERE subject_id = ${w.subject}").either
          partAcc <- TestSql.execute(s"UPDATE holding_payments SET account_id = ${theirs.mono} WHERE subject_id = ${w.subject}").either
          partOut <- TestSql.execute(s"UPDATE holding_payments SET payout_account_id = ${theirs.mono} WHERE subject_id = ${w.subject}").either
          link    <- TestSql.execute(s"UPDATE subjects SET link_asset_id = ${theirs.bond} WHERE id = ${w.subject}").either
          asset   <- TestSql.execute(s"UPDATE holding_settings SET asset_id = ${theirs.bond} WHERE subject_id = ${w.subject}").either
          planted <- TestSql.asApp(Map("app.wallet_id" -> cw))(
            s"INSERT INTO holding_payments (wallet_id, subject_id, pay_date, type, account_id, status, units, payout_account_id, entry_id) VALUES ($xw, ${theirs.subject}, '2026-01-01', 'Coupon', ${theirs.mono}, 'Recorded', 1, ${theirs.mono}, $entryOf) RETURNING units"
          ).either
        } yield assertTrue(
          mine.status == Status.Created,
          seen.map(_._1) == List(1, 2, 1, 1),
          seen.map(_._2) == List(2, 4, 2, 2),
          income.isLeft,
          payout.isLeft,
          ruled.isLeft,
          partAcc.isLeft,
          partOut.isLeft,
          tax.isLeft,
          payment.isLeft,
          link.isLeft,
          asset.isLeft,
          planted.isLeft
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
