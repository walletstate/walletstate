package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.{Instant, LocalDate}

object PriceSeriesApiSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def strings(j: Option[Json]): List[String] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case Json.Str(s) => s }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def plain(s: String): String = BigDecimal(s).bigDecimal.stripTrailingZeros.toPlainString

  private def points(r: TestResponse): List[(String, String, String)] =
    objects(r.at("points")).map(o => (field(o, "from").get, plain(field(o, "value").get), field(o, "source").get))

  private def valuesOfPoints(r: TestResponse): List[String] = points(r).map(_._2)

  private def opening(r: TestResponse): Option[(String, String, String)] =
    r.at("opening").collect { case o: Json.Obj => (field(o, "at").get, plain(field(o, "value").get), field(o, "source").get) }

  private def period(r: TestResponse): Option[(String, String)] =
    r.at("period").collect { case o: Json.Obj => (field(o, "from").get, field(o, "to").get) }

  private def counters(r: TestResponse): List[String] = strings(r.at("counters"))

  private def sources(r: TestResponse): List[String] = strings(r.at("sources"))

  private def listed(r: TestResponse): List[(String, String)] =
    objects(r.at("items")).map(o => field(o, "source").get -> plain(field(o, "value").get))

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- c.createWallet(s"Гаманець $username")
    } yield c

  private def admin(routes: Routes[Any, Response]) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register("root")
      _ <- TestSql.execute("UPDATE users SET role = 'Admin' WHERE username = 'root'")
    } yield c

  private def globalAsset(a: TestApp.Caller, ticker: String, tpe: String = "Fiat", iso: Option[String] = None): Task[String] = {
    val ids = iso.fold("")(v => s"""{"key":"iso4217","value":"$v"}""")
    a.post("/api/admin/assets", s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[$ids]}""").map(id)
  }

  private def customAsset(c: TestApp.Caller, ticker: String): Task[String] =
    c.post("/api/assets", s"""{"type":"RealEstate","ticker":"$ticker","name":"$ticker","identifiers":[]}""").map(id)

  private def enable(c: TestApp.Caller, asset: String) = c.post("/api/wallet-assets", s"""{"asset":"$asset"}""")

  private def priceBody(base: String, quote: String, at: String, value: String) =
    s"""{"base":"$base","quote":"$quote","at":"$at","value":"$value"}"""

  private def manual(c: TestApp.Caller, base: String, quote: String, at: String, value: String) =
    c.post("/api/prices", priceBody(base, quote, at, value))

  private def market(a: TestApp.Caller, base: String, quote: String, at: String, value: String) =
    a.post("/api/admin/prices", priceBody(base, quote, at, value))

  private final case class World(
      routes: Routes[Any, Response],
      a: TestApp.Caller,
      c: TestApp.Caller,
      uah: String,
      usd: String,
      fund: String,
      mono: String,
      opening: String
  )

  private def account(c: TestApp.Caller, name: String, assets: List[String]) =
    c.post(
      "/api/accounts",
      s"""{"type":"Asset","name":"$name","supportedAssets":${assets.map(a => s"\"$a\"").mkString("[", ",", "]")},"tags":[]}"""
    ).map(id)

  private def openingAccount(c: TestApp.Caller) =
    c.get("/api/accounts").map(r => objects(Some(r.json)).find(field(_, "role").contains("Opening")).flatMap(field(_, "id")).get)

  private val world: ZIO[TestApp.Env, Throwable, World] =
    for {
      routes <- TestApp.routes()
      a      <- admin(routes)
      uah    <- globalAsset(a, "UAH", iso = Some("UAH"))
      usd    <- globalAsset(a, "USD", iso = Some("USD"))
      fund   <- globalAsset(a, "FND", tpe = "Fund")
      c      <- member(routes, "alice")
      _      <- ZIO.foreachDiscard(List(uah, usd, fund))(enable(c, _))
      mono   <- account(c, "Mono Black", List(uah, usd, fund))
      open   <- openingAccount(c)
    } yield World(routes, a, c, uah, usd, fund, mono, open)

  /** Gives `paid` of `from` for `got` of `to` on `account`: the derived price of the two assets. */
  private def exchange(c: TestApp.Caller, account: String, at: String, from: String, paid: String, to: String, got: String) =
    c.post(
      "/api/entries/simple",
      s"""{"datetime":"$at","tags":[],"form":{"kind":"Exchange","from":{"account":"$account","asset":"$from","amount":"$paid"},"to":{"account":"$account","asset":"$to","amount":"$got"}}}"""
    ).map(id)

  private def series(c: TestApp.Caller, asset: String, query: String = "") = c.get(s"/api/prices/series?asset=$asset$query")

  private def prices(c: TestApp.Caller, asset: String, query: String) = c.get(s"/api/prices?asset=$asset$query")

  // 100 and 101 UAH from the market at local midnight of 1 and 2 December, an exchange at 103 on the 2nd.
  private def lastPriceOfADay(w: World) =
    for {
      _     <- market(w.a, w.fund, w.uah, "2026-11-30T22:00:00Z", "100")
      _     <- market(w.a, w.fund, w.uah, "2026-12-01T22:00:00Z", "101")
      entry <- exchange(w.c, w.mono, "2026-12-02T12:00:00Z", w.uah, "103", w.fund, "1")
    } yield entry

  def spec =
    (suite("Price series API")(
      test("Last price of a day") {
        for {
          w     <- world
          entry <- lastPriceOfADay(w)
          r     <- series(w.c, w.fund, s"&counter=${w.uah}&from=2026-12-01&to=2026-12-02")
          derived = objects(r.at("points")).last
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("asset").contains(w.fund),
          r.str("counter").contains(w.uah),
          r.str("step").contains("day"),
          points(r) == List(("2026-12-01", "100", "Market"), ("2026-12-02", "103", "Derived")),
          field(derived, "entry").contains(entry),
          field(derived, "to").contains("2026-12-02"),
          field(derived, "at").map(Instant.parse).contains(Instant.parse("2026-12-02T12:00:00Z"))
        )
      },
      test("The point is what conversion uses") {
        for {
          w      <- world
          _      <- lastPriceOfADay(w)
          holder <- account(w.c, "Broker", List(w.fund))
          _      <- w.c.post(
            "/api/entries",
            s"""{"datetime":"2026-11-01T10:00:00Z","tags":[],"postings":[{"account":"$holder","asset":"${w.fund}","amount":"1","tags":[]},{"account":"${w.opening}","asset":"${w.fund}","amount":"-1","tags":[]}]}"""
          )
          r         <- series(w.c, w.fund, s"&counter=${w.uah}&from=2026-12-01&to=2026-12-02")
          converted <- ZIO.foreach(List("2026-12-01T21:59:59.999999Z", "2026-12-02T21:59:59.999999Z")) { end =>
            w.c.get(s"/api/valuation?in=${w.uah}&at=$end").map { v =>
              objects(v.at("accounts")).find(field(_, "account").contains(holder)).flatMap(field(_, "total")).map(plain).get
            }
          }
        } yield assertTrue(converted == valuesOfPoints(r), converted == List("100", "103"))
      },
      test("Only market prices") {
        for {
          w <- world
          _ <- lastPriceOfADay(w)
          r <- series(w.c, w.fund, s"&counter=${w.uah}&from=2026-12-01&to=2026-12-02&source=Market")
        } yield assertTrue(
          points(r).map(p => p._2 -> p._3) == List("100" -> "Market", "101" -> "Market"),
          sources(r) == List("Market", "Derived")
        )
      },
      test("Pair of the chosen sources") {
        for {
          w    <- world
          btc  <- globalAsset(w.a, "BTC", tpe = "Crypto")
          _    <- enable(w.c, btc)
          both <- account(w.c, "Exchange", List(w.uah, btc))
          _    <- w.c.setDisplayAsset(Some(w.uah))
          _    <- market(w.a, btc, w.usd, "2026-12-10T10:00:00Z", "90000")
          _    <- exchange(w.c, both, "2026-12-05T10:00:00Z", w.uah, "3700000", btc, "1")
          r    <- series(w.c, btc, "&source=Market")
          all  <- series(w.c, btc)
          none <- series(w.c, btc, "&source=Manual")
        } yield assertTrue(
          r.str("counter").contains(w.usd),
          counters(r) == List(w.usd, w.uah),
          valuesOfPoints(r) == List("90000"),
          all.str("counter").contains(w.uah),
          none.str("counter").contains(w.uah),
          points(none).isEmpty,
          period(none).isEmpty,
          counters(none) == List(w.usd, w.uah),
          sources(none) == List("Market", "Derived")
        )
      },
      test("Unknown source") {
        for {
          w    <- world
          r    <- series(w.c, w.fund, "&source=Bank")
          list <- prices(w.c, w.fund, "&source=Market&source=Bank")
        } yield assertTrue(
          r.status == Status.BadRequest,
          r.str("error").contains("ValidationFailed"),
          violated(r) == List("source"),
          list.status == Status.BadRequest,
          list.str("error").contains("ValidationFailed"),
          violated(list) == List("source")
        )
      },
      test("Days without a price") {
        for {
          w <- world
          _ <- market(w.a, w.fund, w.uah, "2026-12-01T10:00:00Z", "100")
          _ <- market(w.a, w.fund, w.uah, "2026-12-10T10:00:00Z", "110")
          r <- series(w.c, w.fund, "&from=2026-12-01&to=2026-12-15")
        } yield assertTrue(
          points(r).map(_._1) == List("2026-12-01", "2026-12-10"),
          period(r).contains("2026-12-01" -> "2026-12-15"),
          opening(r).isEmpty
        )
      },
      test("Price before the period") {
        for {
          w <- world
          _ <- market(w.a, w.fund, w.uah, "2026-11-20T10:00:00Z", "98")
          _ <- market(w.a, w.fund, w.uah, "2026-12-05T10:00:00Z", "100")
          r <- series(w.c, w.fund, "&from=2026-12-01")
        } yield assertTrue(
          opening(r).map(o => (Instant.parse(o._1), o._2, o._3)).contains((Instant.parse("2026-11-20T10:00:00Z"), "98", "Market")),
          valuesOfPoints(r) == List("100"),
          period(r).contains("2026-12-01" -> "2026-12-31")
        )
      },
      test("Stored the other way round") {
        for {
          w <- world
          _ <- market(w.a, w.usd, w.uah, "2026-12-01T10:00:00Z", "40")
          _ <- exchange(w.c, w.mono, "2026-12-02T10:00:00Z", w.uah, "50", w.usd, "1")
          r <- series(w.c, w.usd, s"&counter=${w.uah}")
        } yield assertTrue(valuesOfPoints(r) == List("40", "50"), points(r).map(_._3) == List("Market", "Derived"))
      },
      test("Reporting currency first") {
        for {
          w   <- world
          btc <- globalAsset(w.a, "BTC", tpe = "Crypto")
          _   <- w.c.setDisplayAsset(Some(w.uah))
          _   <- market(w.a, btc, w.uah, "2026-11-20T10:00:00Z", "3700000")
          _   <- market(w.a, btc, w.usd, "2026-12-30T10:00:00Z", "89000")
          _   <- market(w.a, btc, w.usd, "2026-12-31T08:00:00Z", "90000")
          r   <- series(w.c, btc)
        } yield assertTrue(r.str("counter").contains(w.uah), counters(r) == List(w.usd, w.uah))
      },
      test("Without a reporting currency the first pivot, else the counter with the newest price") {
        for {
          w      <- world
          flat   <- customAsset(w.c, "FLAT")
          gold   <- customAsset(w.c, "GOLD")
          silver <- customAsset(w.c, "SILVER")
          _      <- manual(w.c, flat, gold, "2026-12-20T10:00:00Z", "1")
          _      <- manual(w.c, silver, flat, "2026-12-10T10:00:00Z", "2")
          newest <- series(w.c, flat)
          _      <- manual(w.c, flat, w.uah, "2026-12-02T10:00:00Z", "3")
          _      <- manual(w.c, flat, w.usd, "2026-12-01T10:00:00Z", "4")
          pivot  <- series(w.c, flat)
        } yield assertTrue(
          newest.str("counter").contains(gold),
          counters(newest) == List(gold, silver),
          pivot.str("counter").contains(w.usd),
          counters(pivot) == List(gold, silver, w.uah, w.usd)
        )
      },
      test("Long history") {
        for {
          w <- world
          _ <- TestSql.execute(
            s"""INSERT INTO prices (id, wallet_id, base_id, quote_id, "at", "value")
               |SELECT n + 1000, NULL, ${w.fund}, ${w.uah}, TIMESTAMPTZ '2024-01-01 10:00:00Z' + n * INTERVAL '1 day', n + 1
               |FROM generate_series(0, 1095) AS n""".stripMargin
          )
          year  <- series(w.c, w.fund, "&from=2026-01-01")
          whole <- series(w.c, w.fund)
          first = objects(whole.at("points")).head
        } yield assertTrue(
          year.str("step").contains("day"),
          points(year).size == 365,
          whole.str("step").contains("week"),
          period(whole).contains("2024-01-01" -> "2026-12-31"),
          points(whole).size == 157,
          field(first, "from").contains("2024-01-01"),
          field(first, "to").contains("2024-01-07"),
          field(first, "value").map(plain).contains("7"),
          valuesOfPoints(whole).last == "1096"
        )
      },
      test("Price from the future") {
        for {
          w      <- world
          _      <- manual(w.c, w.fund, w.uah, "2027-01-01T10:00:00Z", "200")
          _      <- manual(w.c, w.fund, w.uah, "2026-12-31T23:00:00Z", "300")
          empty  <- series(w.c, w.fund)
          _      <- manual(w.c, w.fund, w.uah, "2026-12-31T09:00:00Z", "100")
          r      <- series(w.c, w.fund)
          later  <- series(w.c, w.fund, s"&counter=${w.uah}&from=2027-01-01&to=2027-01-31")
          before <- series(w.c, w.fund, s"&counter=${w.uah}&to=2026-12-01")
        } yield assertTrue(
          empty.str("counter").isEmpty,
          counters(empty) == List(w.uah),
          sources(empty) == List("Manual"),
          points(empty).isEmpty,
          valuesOfPoints(r) == List("100"),
          period(r).contains("2026-12-31" -> "2026-12-31"),
          later.status == Status.Ok,
          period(later).isEmpty,
          points(later).isEmpty,
          opening(later).isEmpty,
          period(before).isEmpty
        )
      },
      test("Invalid parameters together") {
        for {
          w <- world
          r <- series(w.c, w.fund, s"&counter=${w.fund}&from=2026-12-02&to=2026-12-01")
          m <- series(w.c, "nope", "&counter=x&from=yesterday")
        } yield assertTrue(
          r.status == Status.BadRequest,
          r.str("error").contains("ValidationFailed"),
          violated(r).sorted == List("counter", "to"),
          violated(m).sorted == List("asset", "counter", "from")
        )
      },
      test("An asset or a counter the wallet cannot see is AssetNotFound") {
        for {
          w       <- world
          bob     <- member(w.routes, "bob")
          theirs  <- customAsset(bob, "THEIRS")
          asset   <- series(w.c, theirs)
          counter <- series(w.c, w.fund, s"&counter=$theirs")
          unknown <- series(w.c, "999")
        } yield assertTrue(
          List(asset, counter, unknown).forall(r => r.status == Status.NotFound && r.str("error").contains("AssetNotFound"))
        )
      },
      test("Prices of another wallet") {
        for {
          w     <- world
          bob   <- member(w.routes, "bob")
          _     <- ZIO.foreachDiscard(List(w.uah, w.usd, w.fund))(enable(bob, _))
          bank  <- account(bob, "Bank", List(w.uah, w.fund))
          _     <- manual(bob, w.fund, w.uah, "2026-11-20T10:00:00Z", "90")
          _     <- manual(bob, w.fund, w.usd, "2026-12-05T10:00:00Z", "2")
          _     <- exchange(bob, bank, "2026-12-06T10:00:00Z", w.uah, "80", w.fund, "1")
          _     <- market(w.a, w.fund, w.uah, "2026-12-03T10:00:00Z", "100")
          r     <- series(w.c, w.fund, "&from=2026-12-01")
          their <- series(bob, w.fund, s"&counter=${w.uah}&from=2026-12-01")
        } yield assertTrue(
          valuesOfPoints(r) == List("100"),
          opening(r).isEmpty,
          counters(r) == List(w.uah),
          sources(r) == List("Market"),
          valuesOfPoints(their) == List("100", "80"),
          opening(their).map(_._2).contains("90")
        )
      },
      test("Asset without prices") {
        for {
          w    <- world
          flat <- customAsset(w.c, "FLAT")
          r    <- series(w.c, flat)
          from <- series(w.c, flat, "&from=2026-12-01")
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("counter").isEmpty,
          counters(r).isEmpty,
          sources(r).isEmpty,
          points(r).isEmpty,
          period(r).isEmpty,
          r.str("step").contains("day"),
          period(from).contains("2026-12-01" -> "2026-12-31"),
          points(from).isEmpty
        )
      },
      test("Without from the series starts on the first price of the chosen sources") {
        for {
          w      <- world
          _      <- manual(w.c, w.fund, w.uah, "2026-12-01T10:00:00Z", "90")
          _      <- market(w.a, w.fund, w.uah, "2026-12-10T10:00:00Z", "100")
          all    <- series(w.c, w.fund)
          market <- series(w.c, w.fund, "&source=Market")
          both   <- series(w.c, w.fund, "&source=Market&source=Manual")
        } yield assertTrue(
          period(all).contains("2026-12-01"    -> "2026-12-31"),
          period(market).contains("2026-12-10" -> "2026-12-31"),
          valuesOfPoints(market) == List("100"),
          opening(market).isEmpty,
          valuesOfPoints(both) == List("90", "100")
        )
      },
      test("Market prices only") {
        for {
          w    <- world
          flat <- customAsset(w.c, "FLAT")
          btc  <- globalAsset(w.a, "BTC", tpe = "Crypto")
          _    <- market(w.a, btc, w.usd, "2026-03-01T10:00:00Z", "90000")
          _    <- exchange(w.c, w.mono, "2026-03-05T10:00:00Z", w.uah, "40", w.usd, "1")
          _    <- manual(w.c, flat, w.usd, "2026-03-07T10:00:00Z", "5")
          only <- prices(w.c, w.usd, "&source=Market")
          rest <- prices(w.c, w.usd, "&source=Manual&source=Derived")
        } yield assertTrue(
          listed(only) == List("Market" -> "90000"),
          listed(rest) == List("Manual" -> "5", "Derived" -> "0.025")
        )
      },
      test("Pages of one source") {
        for {
          w <- world
          _ <- TestSql.execute(
            s"""INSERT INTO prices (id, wallet_id, base_id, quote_id, "at", "value")
               |SELECT n + 1000, NULL, ${w.fund}, ${w.uah}, TIMESTAMPTZ '2026-09-01 10:00:00Z' + n * INTERVAL '1 day', n + 1
               |FROM generate_series(0, 59) AS n""".stripMargin
          )
          start = LocalDate.parse("2026-09-01")
          _     <- ZIO.foreachDiscard(0 to 58)(n => exchange(w.c, w.mono, s"${start.plusDays(n)}T12:00:00Z", w.uah, "500", w.fund, "1"))
          first <- prices(w.c, w.fund, "&source=Market&limit=50")
          next  <- prices(w.c, w.fund, s"&source=Market&limit=50&cursor=${first.str("next").get}")
          values = listed(first) ++ listed(next)
        } yield assertTrue(
          listed(first).size == 50,
          listed(next).size == 10,
          next.str("next").isEmpty,
          values.forall(_._1 == "Market"),
          values.map(_._2.toInt) == (60 to 1 by -1).toList
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(Instant.parse("2026-12-31T12:00:00Z"))) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
