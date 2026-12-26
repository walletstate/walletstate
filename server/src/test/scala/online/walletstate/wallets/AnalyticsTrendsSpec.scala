package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.LocalDate
import java.time.temporal.ChronoUnit

object AnalyticsTrendsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def count(r: TestResponse, key: String): Option[Long] = r.at("details", key).collect { case Json.Num(n) => n.longValue }

  private def plain(s: String): String = BigDecimal(s).bigDecimal.stripTrailingZeros.toPlainString

  private def number(o: Json.Obj, key: String): BigDecimal = field(o, key).map(BigDecimal(_)).getOrElse(BigDecimal(0))

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- c.createWallet(s"Гаманець $username")
    } yield c

  private final case class W(
      uah: String,
      usd: String,
      gift: String,
      flat: String,
      mono: String,
      cash: String,
      banks: String,
      travel: String,
      cafe: String,
      salary: String,
      trip: String
  )

  private def post(c: TestApp.Caller, path: String, body: String): Task[String] = c.post(path, body).map(id)

  private def account(c: TestApp.Caller, tpe: String, name: String, folder: Option[String] = None): Task[String] =
    post(
      c,
      "/api/accounts",
      s"""{"type":"$tpe","folder":${folder.fold("null")(f => s"\"$f\"")},"name":"$name","supportedAssets":[],"tags":[]}"""
    )

  private def asset(c: TestApp.Caller, tpe: String, ticker: String) =
    post(c, "/api/assets", s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def world(c: TestApp.Caller): Task[W] =
    for {
      uah    <- asset(c, "Fiat", "UAH")
      usd    <- asset(c, "Fiat", "USD")
      gift   <- asset(c, "Fiat", "GFT")
      flat   <- asset(c, "RealEstate", "FLAT")
      banks  <- post(c, "/api/folders", """{"kind":"Accounts","parent":null,"name":"Банки"}""")
      mono   <- account(c, "Asset", "Mono Black", Some(banks))
      cash   <- account(c, "Asset", "Готівка")
      travel <- account(c, "Expense", "Подорожі")
      cafe   <- account(c, "Expense", "Кафе")
      salary <- account(c, "Income", "Зарплата")
      trip   <- post(c, "/api/subjects", """{"name":"Відпустка","tags":[]}""")
    } yield W(uah, usd, gift, flat, mono, cash, banks, travel, cafe, salary, trip)

  private final case class P(account: String, asset: String, amount: String, subject: Option[String] = None)

  private def postings(ps: List[P]): String =
    ps.map(p =>
      s"""{"account":"${p.account}","asset":"${p.asset}","amount":"${p.amount}","subject":${p.subject.fold("null")(s => s"\"$s\"")},"tags":[]}"""
    )
      .mkString(",")

  private def entry(
      c: TestApp.Caller,
      at: String,
      ps: List[P],
      description: Option[String] = None,
      kind: Option[String] = None,
      tags: List[(String, String)] = Nil
  ) = {
    val d = description.fold("")(d => s""","description":"$d"""")
    val k = kind.fold("")(k => s""","kind":"$k"""")
    val t = tags.map((key, value) => s"""{"key":"$key","value":"$value"}""").mkString("[", ",", "]")
    c.post("/api/entries", s"""{"datetime":"$at"$d$k,"tags":$t,"postings":[${postings(ps)}]}""")
  }

  private def spend(c: TestApp.Caller, w: W, category: String, asset: String, amount: String, at: String, from: Option[String] = None) =
    entry(c, at, List(P(from.getOrElse(w.mono), asset, s"-$amount"), P(category, asset, amount)))

  private def earn(c: TestApp.Caller, w: W, asset: String, amount: String, at: String) =
    entry(c, at, List(P(w.mono, asset, amount), P(w.salary, asset, s"-$amount")))

  private def deposit(c: TestApp.Caller, w: W, asset: String, amount: String, at: String, account: Option[String] = None) =
    entry(c, at, List(P(account.getOrElse(w.mono), asset, amount), P(w.salary, asset, s"-$amount")))

  private def price(c: TestApp.Caller, base: String, quote: String, at: String, value: String) =
    c.post("/api/prices", s"""{"base":"$base","quote":"$quote","at":"$at","value":"$value"}""")

  private def totals(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/categories?$params")

  private def flows(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/income-expenses?$params")

  private def worth(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/net-worth?$params")

  // A point of a flow series as "from..to[*]:income/expenses"; `*` marks an unfinished step.
  private def flowPoints(r: TestResponse): List[String] =
    objects(r.at("points")).map { o =>
      s"${field(o, "from").get}..${field(o, "to").get}${if (o.get("complete").contains(Json.Bool(true))) "" else "*"}:${plain(field(o, "income").get)}/${plain(field(o, "expenses").get)}"
    }

  private def worthPoints(r: TestResponse): List[String] =
    objects(r.at("points")).map { o =>
      s"${field(o, "from").get}..${field(o, "to").get}${if (o.get("complete").contains(Json.Bool(true))) "" else "*"}:${plain(field(o, "total").get)}"
    }

  private def unconvertedOf(o: Json.Obj, amount: String): Map[String, BigDecimal] =
    objects(o.get("unconverted")).map(u => field(u, "asset").get -> number(u, amount)).toMap

  private def categoryRows(r: TestResponse, w: W): Set[String] = {
    val names  = Map(w.travel -> "Подорожі", w.cafe -> "Кафе", w.salary -> "Зарплата")
    val assets = Map(w.uah -> "UAH", w.usd -> "USD", w.gift -> "GFT", w.flat -> "FLAT")
    objects(r.at("rows")).map { o =>
      val compared = field(o, "comparedAmount").fold("")(c => s"/${plain(c)}")
      s"${names(field(o, "category").get)}:${assets(field(o, "asset").get)}:${plain(field(o, "amount").get)}$compared"
    }.toSet
  }

  // A global bond and UAH, which the wallet has enabled beside its own assets.
  private final case class Market(admin: TestApp.Caller, c: TestApp.Caller, w: W, uah: String, bond: String)

  private def marketWorld(routes: Routes[Any, Response]): Task[Market] =
    for {
      a <- TestApp.caller(routes)
      _ <- a.register("root")
      _ <- TestSql.execute("UPDATE users SET role = 'Admin' WHERE username = 'root'")
      global = (tpe: String, ticker: String) =>
        post(a, "/api/admin/assets", s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]}""")
      uah  <- global("Fiat", "UAH")
      bond <- global("Bond", "BOND")
      c    <- member(routes, "alice")
      w    <- world(c)
      _    <- ZIO.foreachDiscard(List(uah, bond))(x => c.post("/api/wallet-assets", s"""{"asset":"$x"}"""))
    } yield Market(a, c, w, uah, bond)

  private def marketPrice(m: Market, at: String, value: String) =
    m.admin.post("/api/admin/prices", s"""{"base":"${m.bond}","quote":"${m.uah}","at":"$at","value":"$value"}""")

  // Bonds bought on Mono Black with UAH deposited the same day, so only the bonds stay.
  private def buy(m: Market, units: String, paid: String, at: String) =
    deposit(m.c, m.w, m.uah, paid, at) *> m.c.post(
      "/api/entries/simple",
      s"""{"datetime":"$at","tags":[],"form":{"kind":"Exchange","from":{"account":"${m.w.mono}","asset":"${m.uah}","amount":"$paid"},"to":{"account":"${m.w.mono}","asset":"${m.bond}","amount":"$units"}}}"""
    )

  private def owned(o: Json.Obj): List[String] =
    o.get("ownPriced").collect { case Json.Arr(xs) => xs.toList.collect { case Json.Str(s) => s } }.getOrElse(List("missing"))

  private def totalOn(r: TestResponse, day: String): Option[BigDecimal] =
    objects(r.at("points")).find(field(_, "from").contains(day)).map(number(_, "total"))

  def spec =
    (suite("Analytics trends")(
      suite("Sums in one currency")(
        test("Each day at its own price") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- price(c, w.usd, w.uah, "2026-11-04T08:00:00Z", "41")
            _      <- price(c, w.usd, w.uah, "2026-11-19T08:00:00Z", "42")
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-11-05T10:00:00Z")
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-11-20T10:00:00Z")
            r      <- totals(c, s"from=2026-11-01&to=2026-11-30&in=${w.uah}")
          } yield assertTrue(r.status == Status.Ok, categoryRows(r, w) == Set("Подорожі:UAH:8300"))
        },
        test("Price set during the day") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-11-10T09:00:00Z")
            _      <- price(c, w.usd, w.uah, "2026-11-10T16:00:00Z", "43")
            r      <- totals(c, s"from=2026-11-10&to=2026-11-10&in=${w.uah}")
          } yield assertTrue(categoryRows(r, w) == Set("Подорожі:UAH:4300"))
        },
        test("A price of a later day is not used") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-11-10T09:00:00Z")
            _      <- price(c, w.usd, w.uah, "2026-11-11T00:00:00Z", "43")
            r      <- totals(c, s"from=2026-11-10&to=2026-11-10&in=${w.uah}")
          } yield assertTrue(categoryRows(r, w) == Set("Подорожі:USD:100"))
        },
        test("Priced only later") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.travel, w.gift, "1", "2026-11-05T10:00:00Z")
            _      <- spend(c, w, w.travel, w.gift, "1", "2026-11-15T10:00:00Z")
            _      <- price(c, w.gift, w.uah, "2026-11-10T08:00:00Z", "200")
            r      <- totals(c, s"from=2026-11-01&to=2026-11-30&in=${w.uah}")
          } yield assertTrue(categoryRows(r, w) == Set("Подорожі:UAH:200", "Подорожі:GFT:1"))
        },
        test("The compared period at its own prices") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- price(c, w.usd, w.uah, "2026-10-01T08:00:00Z", "40")
            _      <- price(c, w.usd, w.uah, "2026-11-01T08:00:00Z", "42")
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-10-05T10:00:00Z")
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-11-05T10:00:00Z")
            r      <- totals(c, s"from=2026-11-01&to=2026-11-30&compare=previous&in=${w.uah}")
          } yield assertTrue(categoryRows(r, w) == Set("Подорожі:UAH:4200/4000"))
        },
        test("Without a currency each asset stays as it was") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- price(c, w.usd, w.uah, "2026-11-01T08:00:00Z", "42")
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-11-05T10:00:00Z")
            _      <- spend(c, w, w.travel, w.uah, "10", "2026-11-05T10:00:00Z")
            r      <- totals(c, "from=2026-11-01&to=2026-11-30")
          } yield assertTrue(categoryRows(r, w) == Set("Подорожі:USD:100", "Подорожі:UAH:10"))
        },
        test("Asset of another wallet as the currency") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            _      <- world(alice)
            theirs <- asset(bob, "Fiat", "ZZZ")
            r      <- totals(alice, s"from=2026-11-01&to=2026-11-30&in=$theirs")
          } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("AssetNotFound"))
        }
      ),
      suite("Totals in a currency: parameters")(
        test("Violations of the currency are reported with the filter and the comparison") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            r      <- totals(c, "period=nope&compare=previous&compareTo=2026-11-01&in=abc")
          } yield assertTrue(r.status == Status.BadRequest, violated(r).toSet == Set("period", "compareTo", "compareFrom", "in"))
        }
      ),
      suite("Income and expenses over time")(
        test("Months of a year") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- price(c, w.usd, w.uah, "2026-11-01T00:00:00Z", "42")
            _      <- earn(c, w, w.uah, "40000", "2026-10-05T10:00:00Z")
            _      <- spend(c, w, w.cafe, w.uah, "30000", "2026-10-10T10:00:00Z")
            _      <- spend(c, w, w.travel, w.usd, "100", "2026-11-10T10:00:00Z")
            r      <- flows(c, s"from=2026-10-01&to=2026-11-30&step=month&in=${w.uah}")
          } yield assertTrue(
            r.status == Status.Ok,
            r.str("asset").contains(w.uah),
            r.str("step").contains("month"),
            flowPoints(r) == List("2026-10-01..2026-10-31:40000/30000", "2026-11-01..2026-11-30*:0/4200")
          )
        },
        test("A refund makes expenses smaller, without a price it stays apart") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.cafe, w.uah, "500", "2026-11-03T10:00:00Z")
            _      <- entry(c, "2026-11-04T10:00:00Z", List(P(w.mono, w.uah, "100"), P(w.cafe, w.uah, "-100")))
            _      <- spend(c, w, w.cafe, w.gift, "3", "2026-11-05T10:00:00Z")
            _      <- deposit(c, w, w.gift, "7", "2026-11-06T10:00:00Z")
            r      <- flows(c, s"from=2026-11-01&to=2026-11-30&step=month&in=${w.uah}")
            point = objects(r.at("points")).head
          } yield assertTrue(
            flowPoints(r) == List("2026-11-01..2026-11-30*:0/400"),
            unconvertedOf(point, "expenses") == Map(w.gift -> BigDecimal(3)),
            unconvertedOf(point, "income") == Map(w.gift -> BigDecimal(7))
          )
        },
        test("An unpriced spending and its refund leave nothing unconverted") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.cafe, w.gift, "3", "2026-11-05T10:00:00Z")
            _      <- entry(c, "2026-11-06T10:00:00Z", List(P(w.mono, w.gift, "3"), P(w.cafe, w.gift, "-3")))
            r      <- flows(c, s"from=2026-11-01&to=2026-11-30&step=month&in=${w.uah}")
          } yield assertTrue(objects(objects(r.at("points")).head.get("unconverted")).isEmpty)
        },
        test("Equal to the totals") {
          val filter = (w: W) =>
            s"from=2026-10-01&to=2026-11-30&account=${w.mono}&account=${w.cash}&folder=${w.banks}&category=${w.travel}&category=${w.cafe}&category=${w.salary}" +
              s"&asset=${w.uah}&asset=${w.usd}&asset=${w.gift}&subject=${w.trip}&tag=trip&tag=season=summer&kind=Spending&q=%D0%BA%D0%B0%D0%B2%D0%B0" +
              "&amountMin=1&amountMax=100000"
          // A posting of `amount` on the category in the ledger's sign, paid from or into Mono Black.
          def book(
              c: TestApp.Caller,
              w: W,
              category: String,
              asset: String,
              amount: String,
              at: String,
              subject: Option[String],
              described: Boolean = true
          ) =
            entry(
              c,
              at,
              List(P(w.mono, asset, (-BigDecimal(amount)).toString), P(category, asset, amount, subject)),
              Option.when(described)("кава з друзями"),
              Some("Spending"),
              List("trip" -> "yes", "season" -> "summer")
            )
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- price(c, w.usd, w.uah, "2026-10-01T00:00:00Z", "40")
            _      <- price(c, w.usd, w.uah, "2026-11-10T00:00:00Z", "42")
            s = Some(w.trip)
            _ <- book(c, w, w.travel, w.uah, "300", "2026-10-05T10:00:00Z", s)
            _ <- book(c, w, w.travel, w.usd, "100", "2026-10-20T10:00:00Z", s)
            _ <- book(c, w, w.cafe, w.usd, "10", "2026-11-12T10:00:00Z", s)
            _ <- book(c, w, w.cafe, w.uah, "-50", "2026-11-13T10:00:00Z", s)
            _ <- book(c, w, w.cafe, w.gift, "4", "2026-11-14T10:00:00Z", s)
            _ <- book(c, w, w.salary, w.uah, "-9000", "2026-10-25T10:00:00Z", s)
            _ <- book(c, w, w.salary, w.gift, "-2", "2026-11-15T10:00:00Z", s)
            _ <- book(c, w, w.travel, w.uah, "7777", "2026-10-06T10:00:00Z", None)
            _ <- book(c, w, w.travel, w.uah, "6666", "2026-10-07T10:00:00Z", s, described = false)
            _ <- spend(c, w, w.travel, w.uah, "8888", "2026-11-07T10:00:00Z")
            t <- totals(c, s"${filter(w)}&in=${w.uah}")
            r <- flows(c, s"${filter(w)}&step=week&in=${w.uah}")
            pts         = objects(r.at("points"))
            rows        = objects(t.at("rows"))
            incomeRows  = rows.filter(o => field(o, "category").contains(w.salary))
            expenseRows = rows.filterNot(o => field(o, "category").contains(w.salary))
            priced      = (os: List[Json.Obj]) => os.filter(o => field(o, "asset").contains(w.uah)).map(number(_, "amount")).sum
            apart       = (os: List[Json.Obj]) =>
              os.filterNot(o => field(o, "asset").contains(w.uah)).groupMapReduce(o => field(o, "asset").get)(number(_, "amount"))(_ + _)
            totalIn  = pts.map(number(_, "income")).sum
            totalOut = pts.map(number(_, "expenses")).sum
            apartIn  = pts.flatMap(p => unconvertedOf(p, "income").toList).groupMapReduce(_._1)(_._2)(_ + _).filter(_._2 != 0)
            apartOut = pts.flatMap(p => unconvertedOf(p, "expenses").toList).groupMapReduce(_._1)(_._2)(_ + _).filter(_._2 != 0)
          } yield assertTrue(
            t.status == Status.Ok,
            r.status == Status.Ok,
            totalIn == -priced(incomeRows),
            totalOut == priced(expenseRows),
            totalIn == BigDecimal(9000),
            totalOut == BigDecimal(300 + 4000 + 420 - 50),
            apartIn == apart(incomeRows).view.mapValues(-_).toMap,
            apartOut == apart(expenseRows)
          )
        },
        test("Result of a subject: its income and withheld tax by months equal its totals, without the lines of others") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            fund   <- post(c, "/api/subjects", """{"name":"Фонд Оренда","tags":[]}""")
            tax    <- account(c, "Expense", "Податки")
            pay = (at: String, gross: Int, held: Int) =>
              entry(
                c,
                at,
                List(
                  P(w.mono, w.uah, s"${gross - held - 50}"),
                  P(w.salary, w.uah, s"-$gross", Some(fund)),
                  P(tax, w.uah, s"$held", Some(fund)),
                  P(w.cafe, w.uah, "50", Some(w.trip))
                )
              )
            first  <- pay("2026-10-10T10:00:00Z", 1000, 180)
            second <- pay("2026-11-10T10:00:00Z", 1200, 216)
            period = s"from=2026-10-01&to=2026-11-30&in=${w.uah}&subject=$fund"
            series <- flows(c, s"$period&step=month")
            sums   <- c.get(s"/api/analytics/subjects?$period")
          } yield assertTrue(
            first.status == Status.Created,
            second.status == Status.Created,
            flowPoints(series) == List("2026-10-01..2026-10-31:1000/180", "2026-11-01..2026-11-30*:1200/216"),
            sums.status == Status.Ok,
            objects(sums.at("rows")).map(o => (field(o, "subject"), field(o, "type"), field(o, "amount").map(plain))).toSet ==
              Set((Some(fund), Some("Income"), Some("-2200")), (Some(fund), Some("Expense"), Some("396")))
          )
        },
        test("All time") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.cafe, w.uah, "10", "2024-03-10T10:00:00Z")
            _      <- spend(c, w, w.cafe, w.uah, "20", "2026-11-12T10:00:00Z")
            r      <- flows(c, s"in=${w.uah}")
          } yield assertTrue(
            r.str("step").contains("month"),
            r.at("period", "from").contains(Json.Str("2024-03-10")),
            r.at("period", "to").contains(Json.Str("2026-11-23")),
            objects(r.at("points")).size == 33
          )
        },
        test("Nothing to show") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            open   <- flows(c, s"in=${w.uah}")
            shut   <- flows(c, s"from=2026-11-01&to=2026-11-03&step=day&in=${w.uah}")
          } yield assertTrue(
            open.status == Status.Ok,
            open.at("period").contains(Json.Null),
            objects(open.at("points")).isEmpty,
            flowPoints(shut) == List("2026-11-01..2026-11-01:0/0", "2026-11-02..2026-11-02:0/0", "2026-11-03..2026-11-03:0/0")
          )
        },
        test("The reporting currency is the default") {
          for {
            routes  <- TestApp.routes()
            c       <- member(routes, "alice")
            w       <- world(c)
            _       <- spend(c, w, w.cafe, w.uah, "10", "2026-11-12T10:00:00Z")
            missing <- flows(c, "period=this-month")
            _       <- c.setDisplayAsset(Some(w.uah))
            ok      <- flows(c, "period=this-month")
          } yield assertTrue(
            missing.status == Status.Conflict,
            missing.str("error").contains("ValuationAssetRequired"),
            ok.str("asset").contains(w.uah),
            ok.str("step").contains("day")
          )
        },
        test("Days with a clock change") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.cafe, w.uah, "1", "2026-03-28T22:00:00Z")
            _      <- spend(c, w, w.cafe, w.uah, "10", "2026-03-29T20:59:59Z")
            _      <- spend(c, w, w.cafe, w.uah, "100", "2026-03-29T21:00:00Z")
            r      <- flows(c, s"from=2026-03-28&to=2026-03-30&step=day&in=${w.uah}")
          } yield assertTrue(flowPoints(r) == List("2026-03-28..2026-03-28:0/0", "2026-03-29..2026-03-29:0/11", "2026-03-30..2026-03-30:0/100"))
        },
        test("Other wallets") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            wa     <- world(alice)
            wb     <- world(bob)
            _      <- spend(alice, wa, wa.cafe, wa.uah, "10", "2026-11-12T10:00:00Z")
            _      <- spend(bob, wb, wb.cafe, wb.uah, "5000", "2026-11-12T10:00:00Z")
            r      <- flows(alice, s"from=2026-11-01&to=2026-11-30&step=month&in=${wa.uah}&category=${wb.cafe}")
          } yield assertTrue(r.status == Status.Ok, flowPoints(r) == List("2026-11-01..2026-11-30*:0/0"))
        },
        test("Too many points, a currency that is not found, bad parameters") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            w      <- world(alice)
            theirs <- asset(bob, "Fiat", "ZZZ")
            long   <- flows(alice, s"from=2020-01-01&to=2026-12-31&step=day&in=${w.uah}")
            lost   <- flows(alice, s"period=this-month&in=$theirs")
            bad    <- flows(alice, "period=nope&step=hour&in=abc&amountMin=-1")
            auth   <- alice.forget *> flows(alice, "period=this-month")
          } yield assertTrue(
            long.status == Status.BadRequest,
            long.str("error").contains("SeriesTooLong"),
            count(long, "points").contains(2557),
            count(long, "limit").contains(400),
            lost.status == Status.NotFound,
            lost.str("error").contains("AssetNotFound"),
            bad.status == Status.BadRequest,
            bad.str("error").contains("ValidationFailed"),
            violated(bad).toSet == Set("period", "step", "in", "amountMin"),
            auth.status == Status.Unauthorized
          )
        }
      ),
      suite("Net worth over time")(
        test("Value changes with the rate") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- deposit(c, w, w.usd, "1000", "2026-09-01T10:00:00Z")
            _      <- price(c, w.usd, w.uah, "2026-09-30T10:00:00Z", "41")
            _      <- price(c, w.usd, w.uah, "2026-10-31T10:00:00Z", "42")
            r      <- worth(c, s"from=2026-09-01&to=2026-10-31&step=month&in=${w.uah}")
          } yield assertTrue(
            r.status == Status.Ok,
            r.str("opening", "total").map(BigDecimal(_)).contains(BigDecimal(0)),
            worthPoints(r) == List("2026-09-01..2026-09-30:41000", "2026-10-01..2026-10-31:42000")
          )
        },
        test("The last point is the valuation") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- deposit(c, w, w.usd, "1000", "2026-09-01T10:00:00Z")
            _      <- deposit(c, w, w.uah, "500", "2026-11-02T10:00:00Z", Some(w.cash))
            _      <- deposit(c, w, w.gift, "3", "2026-11-03T10:00:00Z")
            _      <- price(c, w.usd, w.uah, "2026-11-10T10:00:00Z", "42")
            r      <- worth(c, s"period=this-month&in=${w.uah}")
            v      <- c.get(s"/api/valuation?in=${w.uah}")
            last = objects(r.at("points")).last
          } yield assertTrue(
            v.str("total").map(BigDecimal(_)).contains(number(last, "total")),
            unconvertedOf(last, "amount") == objects(v.at("unconverted")).map(u => field(u, "asset").get -> number(u, "amount")).toMap,
            number(last, "total") == BigDecimal(42500)
          )
        },
        test("A price that grows between trades") {
          for {
            routes <- TestApp.routes()
            m      <- marketWorld(routes)
            _      <- deposit(m.c, m.w, m.bond, "10", "2026-10-31T06:00:00Z")
            _      <- marketPrice(m, "2026-10-31T08:00:00Z", "1000")
            _      <- marketPrice(m, "2026-11-10T08:00:00Z", "1005")
            _      <- marketPrice(m, "2026-11-20T08:00:00Z", "1010")
            query = s"from=2026-11-01&to=2026-11-30&step=day&in=${m.uah}"
            all    <- worth(m.c, query)
            market <- worth(m.c, s"$query&prices=market")
            read = (r: TestResponse) => List("2026-11-01", "2026-11-10", "2026-11-20").flatMap(totalOn(r, _))
          } yield assertTrue(
            read(all) == List(10000, 10050, 10100).map(BigDecimal(_)),
            read(market) == read(all),
            objects(market.at("points")).forall(owned(_).isEmpty)
          )
        },
        test("Own trade does not move the line") {
          for {
            routes <- TestApp.routes()
            m      <- marketWorld(routes)
            _      <- deposit(m.c, m.w, m.bond, "10", "2026-10-31T06:00:00Z")
            _      <- marketPrice(m, "2026-11-10T08:00:00Z", "1005")
            _      <- buy(m, "1", "1040", "2026-11-15T08:00:00Z")
            query = s"from=2026-11-15&to=2026-11-15&step=day&in=${m.uah}"
            all    <- worth(m.c, query)
            market <- worth(m.c, s"$query&prices=market")
          } yield assertTrue(
            totalOn(all, "2026-11-15").contains(BigDecimal(11440)),
            totalOn(market, "2026-11-15").contains(BigDecimal(11055))
          )
        },
        test("Market prices start inside the period") {
          for {
            routes <- TestApp.routes()
            m      <- marketWorld(routes)
            _      <- buy(m, "10", "10200", "2026-09-10T08:00:00Z")
            _      <- marketPrice(m, "2026-11-05T08:00:00Z", "1050")
            r      <- worth(m.c, s"from=2026-09-01&to=2026-11-30&step=month&in=${m.uah}&prices=market")
            points = objects(r.at("points"))
          } yield assertTrue(
            points.map(number(_, "total")) == List(10200, 10200, 10500).map(BigDecimal(_)),
            points.map(owned) == List(List(m.bond), List(m.bond), Nil),
            r.at("opening", "ownPriced").contains(Json.Arr())
          )
        },
        test("The last point is the valuation by market prices") {
          for {
            routes <- TestApp.routes()
            m      <- marketWorld(routes)
            _      <- buy(m, "10", "10200", "2026-09-10T08:00:00Z")
            _      <- deposit(m.c, m.w, m.w.gift, "3", "2026-11-03T10:00:00Z")
            r      <- worth(m.c, s"period=this-month&in=${m.uah}&prices=market")
            v      <- m.c.get(s"/api/valuation?in=${m.uah}&prices=market")
            last = objects(r.at("points")).last
          } yield assertTrue(
            v.str("total").map(BigDecimal(_)).contains(number(last, "total")),
            unconvertedOf(last, "amount") == objects(v.at("unconverted")).map(u => field(u, "asset").get -> number(u, "amount")).toMap,
            v.at("ownPriced").contains(Json.Arr(Json.Str(m.bond))),
            owned(last) == List(m.bond)
          )
        },
        test("Another price source is refused, reported together with other violations") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            r      <- worth(c, "step=hour&prices=manual&in=abc")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r).toSet == Set("step", "in", "prices")
          )
        },
        test("Transfer between own accounts") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- deposit(c, w, w.uah, "8000", "2026-11-01T10:00:00Z")
            _      <- entry(c, "2026-11-10T10:00:00Z", List(P(w.mono, w.uah, "-5000"), P(w.cash, w.uah, "5000")))
            both   <- worth(c, s"from=2026-11-01&to=2026-11-30&step=month&in=${w.uah}&account=${w.mono}&account=${w.cash}")
            mono   <- worth(c, s"from=2026-11-01&to=2026-11-30&step=month&in=${w.uah}&account=${w.mono}")
            folder <- worth(c, s"from=2026-11-01&to=2026-11-30&step=month&in=${w.uah}&folder=${w.banks}")
          } yield assertTrue(
            worthPoints(both) == List("2026-11-01..2026-11-23*:8000"),
            worthPoints(mono) == List("2026-11-01..2026-11-23*:3000"),
            worthPoints(folder) == worthPoints(mono)
          )
        },
        test("Not priced yet") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- deposit(c, w, w.flat, "1", "2026-03-10T10:00:00Z", Some(w.cash))
            _      <- price(c, w.flat, w.uah, "2026-06-05T10:00:00Z", "2000000")
            r      <- worth(c, s"from=2026-01-01&to=2026-12-31&step=month&in=${w.uah}")
            pts   = objects(r.at("points"))
            apart = pts.map(unconvertedOf(_, "amount").getOrElse(w.flat, BigDecimal(0)))
          } yield assertTrue(
            pts.size == 11,
            apart == List(0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0).map(BigDecimal(_)),
            worthPoints(r).drop(5).head == "2026-06-01..2026-06-30:2000000"
          )
        },
        test("Account of another wallet") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            wa     <- world(alice)
            wb     <- world(bob)
            _      <- deposit(alice, wa, wa.uah, "100", "2026-11-01T10:00:00Z")
            _      <- deposit(bob, wb, wb.uah, "5000", "2026-11-01T10:00:00Z")
            theirs <- worth(alice, s"from=2026-11-01&to=2026-11-30&step=month&in=${wa.uah}&account=${wb.mono}")
            folder <- worth(alice, s"from=2026-11-01&to=2026-11-30&step=month&in=${wa.uah}&folder=${wb.banks}")
            gone   <- worth(alice, s"from=2026-11-01&to=2026-11-30&step=month&in=${wa.uah}&folder=1")
            own    <- worth(alice, s"from=2026-11-01&to=2026-11-30&step=month&in=${wa.uah}")
          } yield assertTrue(
            objects(theirs.at("points")).isEmpty,
            theirs.at("period").contains(Json.Null),
            theirs.at("opening").contains(Json.Null),
            objects(folder.at("points")).isEmpty,
            folder.at("period").contains(Json.Null),
            folder.at("opening").contains(Json.Null),
            objects(gone.at("points")).isEmpty,
            gone.at("period").contains(Json.Null),
            gone.at("opening").contains(Json.Null),
            worthPoints(own) == List("2026-11-01..2026-11-23*:100")
          )
        },
        test("Wallet without entries") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            year   <- worth(c, s"period=this-year&in=${w.uah}")
            some   <- worth(c, s"period=this-year&in=${w.uah}&account=${w.cash}")
          } yield assertTrue(
            year.status == Status.Ok,
            objects(year.at("points")).isEmpty,
            year.at("period").contains(Json.Null),
            year.at("opening").contains(Json.Null),
            objects(some.at("points")).isEmpty,
            some.at("period").contains(Json.Null)
          )
        },
        test("A currency that is not visible is refused even without points") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            _      <- world(alice)
            theirs <- asset(bob, "Fiat", "ZZZ")
            net    <- worth(alice, s"period=this-year&in=$theirs")
            flow   <- flows(alice, s"period=this-year&in=$theirs")
            opened <- flows(alice, s"in=$theirs")
          } yield assertTrue(
            net.status == Status.NotFound,
            net.str("error").contains("AssetNotFound"),
            flow.status == Status.NotFound,
            flow.str("error").contains("AssetNotFound"),
            opened.status == Status.NotFound
          )
        },
        test("An unpriced asset on an asset and on a liability account nets to nothing in the valuation") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            debt   <- account(c, "Liability", "Позика")
            _      <- entry(c, "2026-11-02T10:00:00Z", List(P(w.mono, w.gift, "1"), P(debt, w.gift, "-1")))
            _      <- deposit(c, w, w.uah, "10", "2026-11-03T10:00:00Z")
            v      <- c.get(s"/api/valuation?in=${w.uah}")
            r      <- worth(c, s"period=this-month&in=${w.uah}")
            accountsOf = objects(v.at("accounts")).map(a => field(a, "account").get -> objects(a.get("unconverted")).size).toMap
          } yield assertTrue(
            objects(v.at("unconverted")).isEmpty,
            accountsOf(w.mono) == 1,
            accountsOf(debt) == 1,
            unconvertedOf(objects(r.at("points")).last, "amount").isEmpty,
            v.str("total").map(BigDecimal(_)).contains(number(objects(r.at("points")).last, "total"))
          )
        },
        test("The series ends today and an open start begins with the first posting") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            empty  <- worth(c, s"in=${w.uah}")
            _      <- deposit(c, w, w.uah, "100", "2026-09-10T10:00:00Z")
            _      <- deposit(c, w, w.uah, "50", "2026-12-10T10:00:00Z")
            all    <- worth(c, s"in=${w.uah}")
            future <- worth(c, s"from=2026-12-01&to=2026-12-31&in=${w.uah}")
          } yield assertTrue(
            objects(empty.at("points")).isEmpty,
            empty.at("period").contains(Json.Null),
            all.at("opening").contains(Json.Null),
            all.at("period", "from").contains(Json.Str("2026-09-10")),
            all.at("period", "to").contains(Json.Str("2026-11-23")),
            number(objects(all.at("points")).last, "total") == BigDecimal(100),
            objects(future.at("points")).isEmpty
          )
        },
        test("Too many points, a currency that is not found, bad parameters") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            w      <- world(alice)
            theirs <- asset(bob, "Fiat", "ZZZ")
            _      <- deposit(alice, w, w.uah, "1", "2020-01-05T10:00:00Z")
            long   <- worth(alice, s"from=2020-01-01&step=day&in=${w.uah}")
            lost   <- worth(alice, s"period=this-month&in=$theirs")
            none   <- worth(alice, "period=this-month")
            bad    <- worth(alice, "period=nope&from=2026-01-01&step=hour&in=abc&account=x&folder=y&to=2026-13-01")
            auth   <- alice.forget *> worth(alice, "period=this-month")
          } yield assertTrue(
            long.status == Status.BadRequest,
            long.str("error").contains("SeriesTooLong"),
            count(long, "points").contains(ChronoUnit.DAYS.between(LocalDate.of(2020, 1, 1), LocalDate.of(2026, 11, 23)) + 1),
            lost.status == Status.NotFound,
            none.status == Status.Conflict,
            none.str("error").contains("ValuationAssetRequired"),
            bad.status == Status.BadRequest,
            violated(bad).toSet == Set("period", "from", "to", "step", "in", "account", "folder"),
            auth.status == Status.Unauthorized
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
