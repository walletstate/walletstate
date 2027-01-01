package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object PlacementsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def number(o: Json.Obj, key: String): Option[String] = field(o, key).map(s => BigDecimal(s).bigDecimal.stripTrailingZeros.toPlainString)

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field")).sorted

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def post(c: TestApp.Caller, path: String, body: String): Task[String] = c.post(path, body).map(id)

  private def asset(c: TestApp.Caller, ticker: String, tpe: String = "Fiat") =
    post(c, "/api/assets", s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def account(c: TestApp.Caller, tpe: String, name: String) =
    post(c, "/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":[],"tags":[]}""")

  private final case class World(
      uah: String,
      usd: String,
      fundA: String,
      fundC: String,
      bond: String,
      btc: String,
      eth: String,
      black: String,
      savings: String,
      brokerage: String,
      salary: String,
      interest: String,
      groceries: String,
      fees: String,
      taxes: String,
      conversion: String,
      opening: String,
      unsorted: String
  ) {
    val assets: Map[String, String] =
      Map(uah -> "UAH", usd -> "USD", fundA -> "Fund A", fundC -> "Fund C", bond -> "Bond B", btc -> "BTC", eth -> "ETH")
  }

  private def world(c: TestApp.Caller): Task[World] =
    for {
      uah       <- asset(c, "UAH")
      usd       <- asset(c, "USD")
      fundA     <- asset(c, "FUNDA", "Fund")
      fundC     <- asset(c, "FUNDC", "Fund")
      bond      <- asset(c, "BONDB", "Bond")
      btc       <- asset(c, "BTC", "Crypto")
      eth       <- asset(c, "ETH", "Crypto")
      black     <- account(c, "Asset", "Mono Black")
      savings   <- account(c, "Asset", "Mono Savings")
      brokerage <- account(c, "Asset", "Брокер")
      salary    <- account(c, "Income", "Зарплата")
      interest  <- account(c, "Income", "Відсотки")
      groceries <- account(c, "Expense", "Продукти")
      fees      <- account(c, "Expense", "Комісії")
      taxes     <- account(c, "Expense", "Податки")
      system    <- c.get("/api/accounts")
      sys = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield World(
      uah,
      usd,
      fundA,
      fundC,
      bond,
      btc,
      eth,
      black,
      savings,
      brokerage,
      salary,
      interest,
      groceries,
      fees,
      taxes,
      sys("Conversion"),
      sys("Opening"),
      sys("Unsorted")
    )

  private def entry(c: TestApp.Caller, at: String, postings: (String, String, String)*): Task[String] = {
    val ps = postings.map((a, s, amount) => s"""{"account":"$a","asset":"$s","amount":"$amount","tags":[]}""").mkString(",")
    post(c, "/api/entries", s"""{"datetime":"${at}T10:00:00Z","tags":[],"postings":[$ps]}""")
  }

  // `paid` of `money` from `from` for `units` of `holding` onto the brokerage; negative amounts are a sale.
  private def buy(c: TestApp.Caller, w: World, at: String, holding: String, units: String, paid: String, money: String, from: String) =
    entry(
      c,
      at,
      (from, money, negated(paid)),
      (w.conversion, money, paid),
      (w.conversion, holding, negated(units)),
      (w.brokerage, holding, units)
    )

  private def negated(amount: String): String = if (amount.startsWith("-")) amount.drop(1) else s"-$amount"

  private final case class Deposit(account: String, subject: String)

  private def deposit(c: TestApp.Caller, w: World, name: String, openedOn: String, payout: Option[String] = None): Task[Deposit] =
    for {
      acc     <- account(c, "Asset", name)
      subject <- post(c, "/api/subjects", s"""{"name":"$name","link":{"type":"Account","account":"$acc"},"tags":[]}""")
      to = payout.fold("\"interestTo\":\"Capitalize\"")(p => s""""interestTo":"Payout","payoutAccount":"$p"""")
      r <- c.put(
        s"/api/subjects/$subject/deposit",
        s"""{"asset":"${w.uah}","openedOn":"$openedOn","term":{"count":24,"unit":"Month"},"autoRenew":false,""" +
          s""""rates":[{"from":"$openedOn","rate":"14"}],"dayCount":"Actual365","interestPeriod":"Monthly",$to,""" +
          s""""incomeAccount":"${w.interest}","taxes":[{"name":"ПДФО","rate":"18","account":"${w.taxes}"}]}"""
      )
      _ <- ZIO.fail(new IllegalStateException(r.body)).unless(r.status == Status.Ok)
    } yield Deposit(acc, subject)

  private def accrue(c: TestApp.Caller, d: Deposit, to: String, gross: String, tax: String) =
    c.post(s"/api/subjects/${d.subject}/deposit/accruals", s"""{"to":"$to","gross":"$gross","taxes":["$tax"]}""")

  private def placements(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/placements?$params")

  // `kind:what:asset:amount[:compared]`, with `deposits` naming the deposit accounts.
  private def rows(r: TestResponse, w: World, deposits: Map[String, String] = Map.empty): List[String] =
    objects(r.at("rows")).map { o =>
      val what     = field(o, "placed").map(w.assets).orElse(field(o, "deposit").map(deposits)).getOrElse("-")
      val compared = number(o, "comparedAmount").fold("")(c => s":$c")
      s"${field(o, "kind").get}:$what:${w.assets(field(o, "asset").get)}:${number(o, "amount").get}$compared"
    }

  private val Nov = "from=2026-11-01&to=2026-11-30"

  private def price(c: TestApp.Caller, base: String, quote: String, at: String, value: String) =
    c.post("/api/prices", s"""{"base":"$base","quote":"$quote","at":"${at}T08:00:00Z","value":"$value"}""")

  def spec =
    (suite("Placed money")(
      suite("Money put into assets")(
        test("Sale and redemption") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- buy(c, w, "2026-11-02", w.fundA, "10", "2000", w.uah, w.black)
            _      <- buy(c, w, "2026-11-20", w.fundA, "-10", "-7000", w.uah, w.black)
            _      <- buy(c, w, "2026-10-05", w.bond, "10", "10000", w.uah, w.black)
            _      <- buy(c, w, "2026-11-15", w.bond, "-10", "-10000", w.uah, w.black)
            r      <- placements(c, Nov)
          } yield assertTrue(r.status == Status.Ok, rows(r, w) == List("Asset:Fund A:UAH:-5000", "Asset:Bond B:UAH:-10000"))
        },
        test("Bond bought with a fee") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(
              c,
              "2026-11-03",
              (w.black, w.uah, "-10050"),
              (w.fees, w.uah, "50"),
              (w.conversion, w.uah, "10000"),
              (w.conversion, w.bond, "-10"),
              (w.savings, w.bond, "10")
            )
            all      <- placements(c, Nov)
            byHolder <- placements(c, s"$Nov&account=${w.savings}")
            category <- placements(c, s"$Nov&category=${w.fees}")
          } yield assertTrue(
            rows(all, w) == List("Asset:Bond B:UAH:10000"),
            rows(byHolder, w) == List("Asset:Bond B:UAH:10000"),
            category.status == Status.Ok,
            rows(category, w) == Nil
          )
        },
        test("Reinvested payment") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(
              c,
              "2026-11-04",
              (w.interest, w.uah, "-110"),
              (w.taxes, w.uah, "15.40"),
              (w.conversion, w.uah, "94.50"),
              (w.conversion, w.fundA, "-1"),
              (w.brokerage, w.fundA, "1"),
              (w.black, w.uah, "0.10")
            )
            r <- placements(c, Nov)
          } yield assertTrue(rows(r, w) == List("Asset:Fund A:UAH:94.5"))
        },
        test("Filter by a category") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            folder <- post(c, "/api/folders", """{"kind":"Expense","parent":null,"name":"Порожня"}""")
            _      <- entry(
              c,
              "2026-11-03",
              (w.black, w.uah, "-10050"),
              (w.fees, w.uah, "50"),
              (w.conversion, w.uah, "10000"),
              (w.conversion, w.bond, "-10"),
              (w.savings, w.bond, "10")
            )
            d      <- deposit(c, w, "Скарбничка", "2026-10-06")
            _      <- entry(c, "2026-11-05", (d.account, w.uah, "500"), (w.black, w.uah, "-550"), (w.fees, w.uah, "50"))
            chosen <- placements(c, s"$Nov&category=${w.fees}")
            byName <- placements(c, s"$Nov&folder=$folder")
          } yield assertTrue(chosen.status == Status.Ok, rows(chosen, w) == Nil, byName.status == Status.Ok, rows(byName, w) == Nil)
        },
        test("Money for money") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(
              c,
              "2026-11-06",
              (w.black, w.uah, "-4200"),
              (w.conversion, w.uah, "4200"),
              (w.conversion, w.usd, "-100"),
              (w.black, w.usd, "100")
            )
            r <- placements(c, Nov)
          } yield assertTrue(r.status == Status.Ok, rows(r, w) == Nil)
        },
        test("a trade is counted whole when the filter names only its holding or an amount") {
          for {
            routes  <- TestApp.routes()
            (c, _)  <- member(routes, "alice")
            w       <- world(c)
            _       <- buy(c, w, "2026-11-06", w.fundA, "10", "5000", w.uah, w.black)
            _       <- buy(c, w, "2026-11-07", w.fundC, "3", "300", w.uah, w.black)
            byAsset <- placements(c, s"$Nov&asset=${w.fundA}")
            bySum   <- placements(c, s"$Nov&amountMin=1000")
          } yield assertTrue(rows(byAsset, w) == List("Asset:Fund A:UAH:5000"), rows(bySum, w) == List("Asset:Fund A:UAH:5000"))
        },
        test("One holding for another") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- price(c, w.btc, w.uah, "2026-11-06", "4000000")
            _      <- entry(
              c,
              "2026-11-06",
              (w.brokerage, w.btc, "-1"),
              (w.conversion, w.btc, "1"),
              (w.conversion, w.eth, "-20"),
              (w.brokerage, w.eth, "20")
            )
            own <- placements(c, Nov)
            in  <- placements(c, s"$Nov&in=${w.uah}")
          } yield assertTrue(
            rows(own, w) == List("Asset:BTC:BTC:-1", "Asset:ETH:BTC:1"),
            rows(in, w) == List("Asset:BTC:UAH:-4000000", "Asset:ETH:UAH:4000000")
          )
        }
      ),
      suite("Money put on deposits")(
        test("Topped up and partly taken") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Скарбничка", "2026-10-06")
            _      <- entry(c, "2026-11-02", (d.account, w.uah, "5000"), (w.black, w.uah, "-5000"))
            _      <- entry(c, "2026-11-12", (d.account, w.uah, "-1000"), (w.black, w.uah, "1000"))
            gone   <- c.post(s"/api/accounts/${d.account}/retire")
            r      <- placements(c, Nov)
          } yield assertTrue(gone.status == Status.Ok, rows(r, w, Map(d.account -> "Скарбничка")) == List("Deposit:Скарбничка:UAH:4000"))
        },
        test("Interest that stays") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Скарбничка", "2026-10-06")
            _      <- entry(c, "2026-10-06", (d.account, w.uah, "10000"), (w.black, w.uah, "-10000"))
            made   <- accrue(c, d, "2026-11-06", "200", "46")
            r      <- placements(c, Nov)
          } yield assertTrue(made.status == Status.Created, rows(r, w, Map(d.account -> "Скарбничка")) == List("Deposit:Скарбничка:UAH:154"))
        },
        test("Interest paid out") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Строковий", "2026-10-06", Some(w.black))
            _      <- entry(c, "2026-10-06", (d.account, w.uah, "10000"), (w.black, w.uah, "-10000"))
            made   <- accrue(c, d, "2026-11-06", "200", "46")
            r      <- placements(c, Nov)
          } yield assertTrue(made.status == Status.Created, r.status == Status.Ok, rows(r, w) == Nil)
        },
        test("Deposit returned") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Строковий", "2025-11-10")
            _      <- entry(c, "2025-11-10", (d.account, w.uah, "20000"), (w.black, w.uah, "-20000"))
            _      <- entry(c, "2026-11-10", (d.account, w.uah, "-20000"), (w.black, w.uah, "20000"))
            r      <- placements(c, Nov)
          } yield assertTrue(rows(r, w, Map(d.account -> "Строковий")) == List("Deposit:Строковий:UAH:-20000"))
        },
        test("a holding on a deposit account is only a trade") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Скарбничка", "2026-10-06")
            _      <- entry(
              c,
              "2026-11-06",
              (w.black, w.uah, "-1000"),
              (w.conversion, w.uah, "1000"),
              (w.conversion, w.bond, "-1"),
              (d.account, w.bond, "1")
            )
            r <- placements(c, Nov)
          } yield assertTrue(rows(r, w) == List("Asset:Bond B:UAH:1000"))
        },
        test("Opening balance of a deposit") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Скарбничка", "2026-10-06")
            _      <- entry(c, "2026-11-01", (d.account, w.uah, "10000"), (w.opening, w.uah, "-10000"))
            _      <- entry(c, "2026-11-02", (d.account, w.uah, "700"), (w.unsorted, w.uah, "-700"))
            r      <- placements(c, Nov)
          } yield assertTrue(r.status == Status.Ok, rows(r, w) == Nil)
        }
      ),
      suite("Totals of placed money")(
        test("Paid in two currencies") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- price(c, w.usd, w.uah, "2026-11-08", "42")
            _      <- buy(c, w, "2026-11-08", w.fundA, "5", "1000", w.uah, w.black)
            _      <- buy(c, w, "2026-11-08", w.fundA, "2", "100", w.usd, w.black)
            own    <- placements(c, Nov)
            in     <- placements(c, s"$Nov&in=${w.uah}")
          } yield assertTrue(
            rows(own, w) == List("Asset:Fund A:UAH:1000", "Asset:Fund A:USD:100"),
            rows(in, w) == List("Asset:Fund A:UAH:5200"),
            own.at("period", "from").contains(Json.Str("2026-11-01")),
            own.at("compared").contains(Json.Null)
          )
        },
        test("Cost, not value") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- buy(c, w, "2026-11-09", w.bond, "10", "10000", w.uah, w.black)
            _      <- price(c, w.bond, w.uah, "2026-11-09", "1020")
            r      <- placements(c, s"$Nov&in=${w.uah}")
          } yield assertTrue(rows(r, w) == List("Asset:Bond B:UAH:10000"))
        },
        test("What is left is the change of money") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Скарбничка", "2026-10-06")
            _      <- buy(c, w, "2026-10-05", w.fundA, "10", "2000", w.uah, w.black)
            _      <- entry(c, "2026-11-01", (w.black, w.uah, "50000"), (w.salary, w.uah, "-50000"))
            _      <- entry(c, "2026-11-02", (w.black, w.uah, "-12000"), (w.groceries, w.uah, "12000"))
            _      <- entry(
              c,
              "2026-11-03",
              (w.black, w.uah, "-10050"),
              (w.fees, w.uah, "50"),
              (w.conversion, w.uah, "10000"),
              (w.conversion, w.bond, "-10"),
              (w.brokerage, w.bond, "10")
            )
            _      <- buy(c, w, "2026-11-04", w.fundA, "-10", "-3000", w.uah, w.black)
            _      <- entry(c, "2026-11-05", (d.account, w.uah, "5000"), (w.black, w.uah, "-5000"))
            _      <- entry(c, "2026-11-06", (d.account, w.uah, "-1000"), (w.black, w.uah, "1000"))
            _      <- accrue(c, d, "2026-11-06", "200", "46")
            cat    <- c.get(s"/api/analytics/categories?$Nov")
            placed <- placements(c, Nov)
            before <- c.get(s"/api/balances?account=${w.black}&at=2026-10-31T23:59:59Z")
            after  <- c.get(s"/api/balances?account=${w.black}")
          } yield {
            val amounts = objects(cat.at("rows")).map(o => field(o, "category").get -> number(o, "amount").get).toMap
            assertTrue(
              amounts == Map(w.salary -> "-50000", w.interest -> "-200", w.groceries -> "12000", w.fees -> "50", w.taxes -> "46"),
              rows(placed, w, Map(d.account -> "Скарбничка")) ==
                List("Asset:Fund A:UAH:-3000", "Asset:Bond B:UAH:10000", "Deposit:Скарбничка:UAH:4154"),
              objects(Some(before.json)).filter(o => field(o, "asset").contains(w.uah)).flatMap(number(_, "amount")) == List("-2000"),
              objects(Some(after.json)).filter(o => field(o, "asset").contains(w.uah)).flatMap(number(_, "amount")) == List("24950")
              // 50200 income - 12096 expenses - 11154 placed = 26950 = 24950 - (-2000)
            )
          }
        },
        test("compared with the period before") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            d      <- deposit(c, w, "Скарбничка", "2026-09-06")
            _      <- buy(c, w, "2026-10-08", w.fundA, "5", "800", w.uah, w.black)
            _      <- entry(c, "2026-11-05", (d.account, w.uah, "300"), (w.black, w.uah, "-300"))
            r      <- placements(c, "period=this-month&compare=previous")
          } yield assertTrue(
            rows(r, w, Map(d.account -> "Скарбничка")) == List("Asset:Fund A:UAH:0:800", "Deposit:Скарбничка:UAH:300:0"),
            r.at("compared", "from").contains(Json.Str("2026-10-01"))
          )
        },
        test("several assets in one entry are one row") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(
              c,
              "2026-11-07",
              (w.black, w.uah, "-5000"),
              (w.conversion, w.uah, "5000"),
              (w.conversion, w.fundA, "-10"),
              (w.conversion, w.fundC, "-4"),
              (w.brokerage, w.fundA, "10"),
              (w.brokerage, w.fundC, "4")
            )
            r <- placements(c, Nov)
          } yield assertTrue(rows(r, w) == List("SeveralAssets:-:UAH:5000"))
        },
        test("Placed money of another wallet") {
          for {
            routes      <- TestApp.routes()
            (alice, _)  <- member(routes, "alice")
            (bob, bobs) <- member(routes, "bob")
            wa          <- world(alice)
            wb          <- world(bob)
            da          <- deposit(alice, wa, "Скарбничка", "2026-10-06")
            db          <- deposit(bob, wb, "Чужий", "2026-10-06")
            _           <- buy(alice, wa, "2026-11-02", wa.fundA, "1", "100", wa.uah, wa.black)
            _           <- buy(bob, wb, "2026-11-02", wb.fundA, "1", "900", wb.uah, wb.black)
            _           <- entry(alice, "2026-11-03", (da.account, wa.uah, "10"), (wa.black, wa.uah, "-10"))
            _           <- entry(bob, "2026-11-03", (db.account, wb.uah, "90"), (wb.black, wb.uah, "-90"))
            own         <- placements(alice, Nov)
            theirs      <- placements(alice, s"$Nov&account=${wb.black}")
            onDeposit   <- placements(alice, s"$Nov&account=${db.account}")
            lost        <- placements(alice, s"$Nov&in=${wb.uah}")
            hidden      <- TestSql.asApp(Map("app.wallet_id" -> bobs))("SELECT count(*) FROM postings WHERE amount IN (100, 10)")
          } yield assertTrue(
            rows(own, wa, Map(da.account -> "Скарбничка")) == List("Asset:Fund A:UAH:100", "Deposit:Скарбничка:UAH:10"),
            theirs.status == Status.Ok,
            rows(theirs, wa) == Nil,
            rows(onDeposit, wa) == Nil,
            lost.status == Status.NotFound,
            lost.str("error").contains("AssetNotFound"),
            hidden == List("0")
          )
        },
        test("Errors are declared and violations are reported together") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            bad    <- placements(c, "period=nope&compare=previous&compareFrom=2026-11-01&in=abc")
            _      <- c.forget
            anon   <- placements(c, Nov)
          } yield assertTrue(
            bad.status == Status.BadRequest,
            violated(bad) == List("compareFrom", "compareTo", "in", "period"),
            anon.status == Status.Unauthorized
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(Instant.parse("2026-11-20T10:00:00Z"))) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
