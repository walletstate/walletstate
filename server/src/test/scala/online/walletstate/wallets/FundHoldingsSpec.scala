package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object FundHoldingsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private def on(date: String): UIO[Unit] = TestClock.setTime(Instant.parse(s"${date}T10:00:00Z"))

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def asset(c: TestApp.Caller, tpe: String, ticker: String, scale: Option[Int] = None) =
    c.post(
      "/api/assets",
      s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]${scale.fold("")(s => s""","scale":$s""")}}"""
    )

  private def account(c: TestApp.Caller, tpe: String, name: String, assets: List[String] = Nil) =
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""")

  private def subject(c: TestApp.Caller, name: String, link: String) =
    c.post("/api/subjects", s"""{"name":"$name","link":{"type":"Asset","asset":"$link"},"tags":[]}""")

  private def entry(c: TestApp.Caller, at: String, postings: List[(String, String, String)]) = {
    val ps = postings.map((a, s, amount) => s"""{"account":"$a","asset":"$s","amount":"$amount","tags":[]}""").mkString(",")
    c.post("/api/entries", s"""{"datetime":"$at","tags":[],"postings":[$ps]}""")
  }

  private final case class World(
      uah: String,
      fund: String,
      mono: String,
      broker: String,
      capital: String,
      income: String,
      pdfo: String,
      levy: String,
      subject: String
  )

  private def pay(w: World, payDate: String, amount: String, record: Option[String] = None) =
    s"""{${record.fold("")(r => s""""recordDate":"$r",""")}"payDate":"$payDate","amount":"$amount","asset":"${w.uah}"}"""

  private def announce(c: TestApp.Caller, w: World, frequency: String, payments: List[String]) =
    c.put(s"/api/assets/${w.fund}/distributions", s"""{"frequency":"$frequency","payments":[${payments.mkString(",")}]}""")

  // The fund «Inzhur REIT» with its subject; nothing announced and nothing held yet.
  private def world(c: TestApp.Caller, tpe: String = "Fund", scale: Option[Int] = None): Task[World] =
    for {
      uah     <- asset(c, "Fiat", "UAH").map(id)
      fund    <- asset(c, tpe, "INZHUR", scale).map(id)
      mono    <- account(c, "Asset", "Mono Savings", List(uah, fund)).map(id)
      broker  <- account(c, "Asset", "ICU Broker", List(fund)).map(id)
      capital <- account(c, "Equity", "Капітал").map(id)
      income  <- account(c, "Income", "Дивіденди й виплати фондів").map(id)
      pdfo    <- account(c, "Expense", "ПДФО").map(id)
      levy    <- account(c, "Expense", "Військовий збір").map(id)
      sub     <- subject(c, "Inzhur REIT", fund).map(id)
    } yield World(uah, fund, mono, broker, capital, income, pdfo, levy, sub)

  private def buy(c: TestApp.Caller, w: World, account: String, units: String, at: String) =
    entry(c, s"${at}T10:00:00Z", List((account, w.fund, units), (w.capital, w.fund, s"-$units")))

  private def sell(c: TestApp.Caller, w: World, account: String, units: String, at: String) =
    entry(c, s"${at}T10:00:00Z", List((account, w.fund, s"-$units"), (w.capital, w.fund, units)))

  private def taxesJson(w: World): String =
    s"""[{"name":"ПДФО","rate":"9","account":"${w.pdfo}"},{"name":"Військовий збір","rate":"5","account":"${w.levy}"}]"""

  private def settings(w: World, taxes: String = "[]", payouts: String = "[]") =
    s"""{"payouts":$payouts,"incomeAccount":"${w.income}","taxes":$taxes}"""

  private def setSettings(c: TestApp.Caller, w: World, taxes: String = "[]") = c.put(s"/api/subjects/${w.subject}/holding", settings(w, taxes))

  private def schedule(c: TestApp.Caller, subject: String) = c.get(s"/api/subjects/$subject/holding/schedule")

  // The part of the account `mono` of the world.
  private def record(c: TestApp.Caller, w: World, body: String) =
    c.post(s"/api/subjects/${w.subject}/holding/payments", body.replaceFirst("\\{", s"""{"account":"${w.mono}","""))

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
    (suite("Fund and stock holdings")(
      test("a subject linked to a fund or a stock becomes a holding of that kind") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          stock   <- asset(c, "Stock", "AAPL").map(id)
          sub2    <- subject(c, "Apple", stock).map(id)
          before  <- c.get("/api/subjects")
          fundOk  <- setSettings(c, w)
          stkOk   <- c.put(s"/api/subjects/$sub2/holding", settings(w))
          after   <- c.get("/api/subjects")
          renamed <- c.put(
            s"/api/subjects/${w.subject}",
            s"""{"name":"Inzhur","link":{"type":"Asset","asset":"${w.fund}"},"tags":[]}"""
          )
        } yield assertTrue(
          objects(Some(before.json)).flatMap(field(_, "kind")).toSet == Set("General"),
          fundOk.status == Status.Ok,
          stkOk.status == Status.Ok,
          objects(Some(after.json)).map(o => field(o, "name").get -> field(o, "kind").get).toMap == Map("Inzhur REIT" -> "Fund", "Apple" -> "Stock"),
          renamed.str("kind").contains("Fund")
        )
      },
      test("units are counted on the record date, else the day before the payment") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          _      <- sell(c, w, w.mono, "40", "2026-06-05")
          _      <- announce(
            c,
            w,
            "Monthly",
            List(
              pay(w, "2026-05-20", "1.00"),
              pay(w, "2026-06-20", "1.10", Some("2026-05-31"))
            )
          )
          _ <- setSettings(c, w)
          r <- schedule(c, w.subject)
        } yield {
          val ps = payments(r).filterNot(p => p.get("forecast").contains(Json.Bool(true)))
          assertTrue(
            r.str("units").contains("60"),
            ps.map(p => (field(p, "date").get, field(p, "units").get, field(p, "type").get, field(p, "status").get)) == List(
              ("2026-05-20", "100", "Distribution", "Due"),
              ("2026-06-20", "100", "Distribution", "Due")
            ),
            field(ps(1), "recordDate").contains("2026-05-31"),
            ps(0).get("recordDate").forall(_ == Json.Null),
            amountsOf(ps(1)) == List("110.00", "110.00")
          )
        }
      },
      test("without a record date the units of the day before count") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          _      <- sell(c, w, w.mono, "40", "2026-06-05")
          _      <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10")))
          _      <- setSettings(c, w)
          r      <- schedule(c, w.subject)
        } yield assertTrue(field(payments(r).head, "units").contains("60"), amountsOf(payments(r).head) == List("66.00", "66.00"))
      },
      test("the forecast repeats the last announced payment at the frequency and is never recorded") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          _      <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10", Some("2026-05-31"))))
          _      <- setSettings(c, w)
          r      <- schedule(c, w.subject)
          fc = payments(r).filter(_.get("forecast").contains(Json.Bool(true)))
          up        <- record(c, w, """{"date":"2026-07-20","type":"Distribution"}""")
          wrongType <- record(c, w, """{"date":"2026-06-20","type":"Dividend"}""")
          entries   <- c.get("/api/entries")
        } yield assertTrue(
          fc.size == 12,
          field(fc.head, "date").contains("2026-07-20"),
          field(fc.last, "date").contains("2027-06-20"),
          fc.forall(p => field(p, "status").contains("Upcoming") && field(p, "perUnit").contains("1.10") && field(p, "asset").contains(w.uah)),
          fc.forall(p => p.get("recordDate").forall(_ == Json.Null) && p.get("entry").forall(_ == Json.Null)),
          amountsOf(fc.head) == List("110.00", "110.00"),
          up.status == Status.NotFound,
          up.str("error").contains("HoldingPaymentNotFound"),
          wrongType.str("error").contains("HoldingPaymentNotFound"),
          objects(entries.at("items")).size == 1
        )
      },
      test("an irregular fund has no forecast") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          _      <- announce(c, w, "Irregular", List(pay(w, "2026-06-20", "1.10")))
          _      <- setSettings(c, w)
          r      <- schedule(c, w.subject)
        } yield assertTrue(payments(r).size == 1)
      },
      test("recording a distribution posts the income with the taxes, a stock's dividend likewise") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          _      <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10", Some("2026-05-31"))))
          _      <- setSettings(c, w, taxesJson(w))
          r      <- record(c, w, """{"date":"2026-06-20","type":"Distribution","description":"Виплата за травень"}""")
          e      <- c.get(s"/api/entries/${r.str("entry").getOrElse("0")}")
          after  <- schedule(c, w.subject)
          again  <- record(c, w, """{"date":"2026-06-20","type":"Distribution"}""")
          stored <- TestSql.strings("SELECT type FROM holding_payments")
        } yield assertTrue(
          r.status == Status.Created,
          r.str("account").contains(w.mono),
          r.str("units").contains("100"),
          r.str("gross").contains("110.00"),
          r.str("net").contains("94.60"),
          e.str("kind").contains("Income"),
          e.str("datetime").contains("2026-06-20T09:00:00Z"),
          postingsOf(e) == List(
            (w.mono, w.uah, "94.60", None),
            (w.pdfo, w.uah, "9.90", Some(w.subject)),
            (w.levy, w.uah, "5.50", Some(w.subject)),
            (w.income, w.uah, "-110.00", Some(w.subject))
          ),
          field(payments(after).head, "status").contains("Closed"),
          field(payments(after).head, "recordDate").contains("2026-05-31"),
          parts(payments(after).head).forall(_.get("reinvested").forall(_ == Json.Null)),
          again.str("error").contains("HoldingPartClosed"),
          stored == List("Distribution")
        )
      },
      test("a stock's announced payment is a dividend with the holding's taxes") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c, "Stock")
          _      <- buy(c, w, w.mono, "10", "2026-01-05")
          _      <- announce(c, w, "Quarterly", List(pay(w, "2026-06-20", "0.25")))
          _      <- setSettings(c, w, taxesJson(w))
          r      <- schedule(c, w.subject)
          rec    <- record(c, w, """{"date":"2026-06-20","type":"Dividend"}""")
          wrong  <- record(c, w, """{"date":"2026-06-20","type":"Distribution"}""")
        } yield assertTrue(
          field(payments(r).head, "type").contains("Dividend"),
          amountsOf(payments(r).head) == List("2.50", "0.23", "0.13", "2.14"),
          rec.status == Status.Created,
          wrong.str("error").contains("HoldingPaymentNotFound")
        )
      },
      test("a member records a distribution and reinvests it: postings, balances, read-back and derived price") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          _      <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10", Some("2026-05-31"))))
          _      <- setSettings(c, w, taxesJson(w))
          r      <- record(
            c,
            w,
            s"""{"date":"2026-06-20","type":"Distribution","reinvest":{"units":"9","cost":"94.50","account":"${w.broker}"}}"""
          )
          e     <- c.get(s"/api/entries/${r.str("entry").getOrElse("0")}")
          after <- schedule(c, w.subject)
          mono  <- balanceOf(c, w.mono, w.uah)
          fundB <- balanceOf(c, w.broker, w.fund)
          price <- c.get(s"/api/prices?asset=${w.fund}")
          held  <- c.get("/api/holdings")
        } yield {
          val ps = postingsOf(e)
          val p  = payments(after).head
          assertTrue(
            r.status == Status.Created,
            r.str("net").contains("94.60"),
            r.str("reinvested").contains("9"),
            e.str("kind").contains("Income"),
            ps.size == 8,
            ps.take(4) == List(
              (w.mono, w.uah, "94.60", None),
              (w.pdfo, w.uah, "9.90", Some(w.subject)),
              (w.levy, w.uah, "5.50", Some(w.subject)),
              (w.income, w.uah, "-110.00", Some(w.subject))
            ),
            ps(4) == (w.mono, w.uah, "-94.50", Some(w.subject)),
            ps(5)._2 == w.uah && ps(5)._3 == "94.50" && ps(5)._4.isEmpty,
            ps(6)._1 == ps(5)._1 && ps(6)._2 == w.fund && ps(6)._3 == "-9" && ps(6)._4.isEmpty,
            ps(7) == (w.broker, w.fund, "9", Some(w.subject)),
            field(p, "status").contains("Closed"),
            amountsOf(p) == List("110.00", "9.90", "5.50", "94.60"),
            parts(p).map(field(_, "reinvested")) == List(Some("9")),
            mono == "0.10",
            fundB == "9",
            objects(price.at("items")).exists(o =>
              field(o, "source").contains("Derived") && field(o, "quote").contains(w.fund) && field(o, "base").contains(w.uah)
            ),
            objects(Some(held.json)).head.get("units").contains(Json.Str("109"))
          )
        }
      },
      test("reinvestment is checked: cost, account, units, type; nothing is recorded on refusal") {
        for {
          _       <- on("2026-06-21")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c, scale = Some(0))
          any     <- account(c, "Asset", "Будь-який").map(id)
          retired <- account(c, "Asset", "Старий", List(w.fund)).map(id)
          _       <- c.post(s"/api/accounts/$retired/retire")
          usdOnly <- account(c, "Asset", "Гривні", List(w.uah)).map(id)
          bond    <- asset(c, "Bond", "UZ").map(id)
          bsub    <- subject(c, "ОВДП", bond).map(id)
          _       <- c.put(
            s"/api/assets/$bond/bond",
            s"""{"faceValue":"1000","faceAsset":"${w.uah}","issuedOn":"2024-01-10","maturesOn":"2026-12-09","coupons":[{"date":"2026-06-10","amount":"82.85"}]}"""
          )
          _ <- entry(c, "2026-01-05T10:00:00Z", List((any, bond, "30"), (w.capital, bond, "-30")))
          _ <- c.put(
            s"/api/subjects/$bsub/holding",
            s"""{"payouts":[],"incomeAccount":"${w.income}","taxes":[]}"""
          )
          _ <- buy(c, w, w.mono, "100", "2026-01-05")
          _ <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10", Some("2026-05-31"))))
          _ <- setSettings(c, w, taxesJson(w))
          body = (reinvest: String) => s"""{"date":"2026-06-20","type":"Distribution","reinvest":$reinvest}"""
          costHigh    <- record(c, w, body(s"""{"units":"9","cost":"94.61","account":"${w.broker}"}"""))
          costFine    <- record(c, w, body(s"""{"units":"9","cost":"94.505","account":"${w.broker}"}"""))
          unitsFine   <- record(c, w, body(s"""{"units":"9.5","account":"${w.broker}"}"""))
          wrongKind   <- record(c, w, body(s"""{"units":"9","account":"${w.pdfo}"}"""))
          retiredAcc  <- record(c, w, body(s"""{"units":"9","account":"$retired"}"""))
          unsupported <- record(c, w, body(s"""{"units":"9","account":"$usdOnly"}"""))
          system      <-
            c.get("/api/accounts").map(r => objects(Some(r.json)).find(a => field(a, "role").contains("Conversion")).flatMap(field(_, "id")).get)
          asSystem <- record(c, w, body(s"""{"units":"9","account":"$system"}"""))
          unknown  <- record(c, w, body("""{"units":"9","account":"12345"}"""))
          coupon   <- c.post(
            s"/api/subjects/$bsub/holding/payments",
            s"""{"account":"$any","date":"2026-06-10","type":"Coupon","reinvest":{"units":"1","account":"$any"}}"""
          )
          zero  <- record(c, w, body(s"""{"units":"0","account":"${w.broker}"}"""))
          ok    <- record(c, w, body(s"""{"units":"9","cost":"94.60","account":"${w.broker}"}"""))
          links <- TestSql.count("holding_payments")
        } yield assertTrue(
          costHigh.status == Status.Conflict,
          costHigh.str("error").contains("HoldingReinvestInvalid"),
          costHigh.at("details", "field").contains(Json.Str("reinvest.cost")),
          costFine.at("details", "field").contains(Json.Str("reinvest.cost")),
          unitsFine.at("details", "field").contains(Json.Str("reinvest.units")),
          List(wrongKind, retiredAcc, unsupported, asSystem, unknown).forall(r =>
            r.str("error").contains("HoldingReinvestInvalid") && r.at("details", "field").contains(Json.Str("reinvest.account"))
          ),
          coupon.status == Status.Conflict,
          coupon.str("error").contains("HoldingReinvestInvalid"),
          coupon.at("details", "field").contains(Json.Str("reinvest")),
          zero.status == Status.BadRequest,
          zero.str("error").contains("ValidationFailed"),
          ok.status == Status.Created,
          links == 1
        )
      },
      test("the payout account follows the asset the payments are paid in now") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          usd     <- asset(c, "Fiat", "USD").map(id)
          uahOnly <- account(c, "Asset", "Гривні", List(w.uah, w.fund)).map(id)
          oldUsd = s"""{"payDate":"2025-01-20","amount":"1.00","asset":"$usd"}"""
          _  <- announce(c, w, "Monthly", List(oldUsd, pay(w, "2026-05-20", "1.10"), pay(w, "2026-06-20", "1.10")))
          ok <- c.put(
            s"/api/subjects/${w.subject}/holding",
            s"""{"payouts":[{"account":"${w.broker}","payoutAccount":"$uahOnly"}],"incomeAccount":"${w.income}","taxes":[]}"""
          )
        } yield assertTrue(ok.status == Status.Ok)
      },
      test("a distribution reinvested into the payout account itself balances and reads back") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          _      <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10", Some("2026-05-31"))))
          _      <- setSettings(c, w, taxesJson(w))
          r      <- record(
            c,
            w,
            s"""{"date":"2026-06-20","type":"Distribution","reinvest":{"units":"9","cost":"94.50","account":"${w.mono}"}}"""
          )
          e     <- c.get(s"/api/entries/${r.str("entry").getOrElse("0")}")
          after <- schedule(c, w.subject)
          mono  <- balanceOf(c, w.mono, w.fund)
        } yield {
          val ps      = postingsOf(e)
          val p       = payments(after).head
          val byAsset = ps.groupBy(_._2).view.mapValues(_.map(x => BigDecimal(x._3)).sum).toMap
          assertTrue(
            r.status == Status.Created,
            byAsset.values.forall(_ == BigDecimal(0)),
            amountsOf(p) == List("110.00", "9.90", "5.50", "94.60"),
            parts(p).map(field(_, "reinvested")) == List(Some("9")),
            mono == "109"
          )
        }
      },
      test("the overview shows the distributions summary and a forecast as the next payment") {
        for {
          _      <- on("2026-06-21")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- buy(c, w, w.mono, "100", "2026-01-05")
          none   <- setSettings(c, w)
          bare   <- c.get("/api/holdings")
          _      <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10", Some("2026-05-31"))))
          r      <- c.get("/api/holdings")
          _      <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10"), pay(w, "2026-07-20", "1.15")))
          next   <- c.get("/api/holdings")
        } yield {
          val item = objects(Some(r.json)).head
          assertTrue(
            none.status == Status.Ok,
            objects(Some(bare.json)).head.get("distributions").contains(Json.Null),
            objects(Some(bare.json)).head.get("nextPayment").contains(Json.Null),
            field(item, "kind").contains("Fund"),
            item.get("bond").contains(Json.Null),
            item.get("distributions").exists(_.toString == s"""{"frequency":"Monthly","date":"2026-06-20","perUnit":"1.10","asset":"${w.uah}"}"""),
            item.get("nextPayment").exists(_.toString == """{"date":"2026-07-20","type":"Distribution","net":"110.00","forecast":true}"""),
            objects(item.get("due")).map(p => field(p, "date").get) == List("2026-06-20"),
            objects(Some(next.json)).head.get("nextPayment").exists(_.toString ==
              """{"date":"2026-07-20","type":"Distribution","net":"115.00","forecast":false}""")
          )
        }
      },
      test("a fund keeps its type while a holding uses it") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setSettings(c, w)
          put = (tpe: String) =>
            c.put(s"/api/assets/${w.fund}", s"""{"type":"$tpe","ticker":"INZHUR","name":"INZHUR","identifiers":[],"isActive":true}""")
          locked <- put("Stock")
          _      <- c.delete(s"/api/subjects/${w.subject}/holding")
          freed  <- put("Stock")
        } yield assertTrue(locked.status == Status.Conflict, locked.str("error").contains("AssetTypeLocked"), freed.status == Status.Ok)
      },
      test("a global fund held in a wallet keeps its type") {
        for {
          routes  <- fixture
          a       <- TestApp.caller(routes)
          _       <- a.register("root")
          _       <- TestSql.execute("UPDATE users SET role = 'Admin' WHERE username = 'root'")
          gfund   <- a.post("/api/admin/assets", """{"type":"Fund","ticker":"INZHUR","name":"INZHUR","identifiers":[]}""").map(id)
          (c, _)  <- member(routes, "alice")
          uah     <- asset(c, "Fiat", "UAH").map(id)
          _       <- c.post("/api/wallet-assets", s"""{"asset":"$gfund"}""")
          _       <- account(c, "Asset", "Mono Savings", List(uah, gfund))
          income  <- account(c, "Income", "Дивіденди").map(id)
          sub     <- subject(c, "Inzhur REIT", gfund).map(id)
          held    <- c.put(s"/api/subjects/$sub/holding", s"""{"payouts":[],"incomeAccount":"$income","taxes":[]}""")
          locked  <- a.put(s"/api/admin/assets/$gfund", """{"type":"Crypto","ticker":"INZHUR","name":"INZHUR","identifiers":[],"isActive":true}""")
          kept    <- c.get(s"/api/assets/$gfund")
          renamed <- a.put(s"/api/admin/assets/$gfund", """{"type":"Fund","ticker":"INZHUR","name":"Inzhur","identifiers":[],"isActive":true}""")
          rows    <- TestSql.count("holding_settings")
        } yield assertTrue(
          held.status == Status.Ok,
          locked.status == Status.Conflict,
          locked.str("error").contains("AssetTypeLocked"),
          kept.str("type").contains("Fund"),
          renamed.status == Status.Ok,
          rows == 1
        )
      },
      test("the payout account of a fund holding must accept the announced payment asset") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          usd     <- asset(c, "Fiat", "USD").map(id)
          usdOnly <- account(c, "Asset", "Долари", List(usd, w.fund)).map(id)
          _       <- announce(c, w, "Monthly", List(pay(w, "2026-06-20", "1.10")))
          bad     <- c.put(
            s"/api/subjects/${w.subject}/holding",
            s"""{"payouts":[{"account":"${w.mono}","payoutAccount":"$usdOnly"}],"incomeAccount":"${w.income}","taxes":[]}"""
          )
          ok <- setSettings(c, w)
        } yield assertTrue(
          bad.str("error").contains("HoldingReferenceInvalid"),
          bad.at("details", "field").contains(Json.Str("payouts[0].payoutAccount")),
          ok.status == Status.Ok
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
