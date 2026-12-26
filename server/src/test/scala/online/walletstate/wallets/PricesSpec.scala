package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import online.walletstate.wallets.api.{AssetId, PriceData, PriceValue}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object PricesSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def items(r: TestResponse): List[Json.Obj] = objects(r.at("items"))

  private def dec(s: String): BigDecimal = BigDecimal(s)

  private def near(a: BigDecimal, b: BigDecimal): Boolean = (a - b).abs < BigDecimal("1e-25")

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def admin(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")
    } yield c

  private def globalAsset(a: TestApp.Caller, ticker: String, iso: Option[String] = None, tpe: String = "Fiat"): Task[String] = {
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

  private def prices(c: TestApp.Caller, asset: String, query: String = "") = c.get(s"/api/prices?asset=$asset$query")

  private def adminPrices(a: TestApp.Caller, query: String = "") = a.get(s"/api/admin/prices$query")

  private def pairsOf(r: TestResponse): List[(String, String)] = items(r).map(o => field(o, "base").get -> field(o, "quote").get)

  private def valuesOf(r: TestResponse): List[(String, BigDecimal)] =
    items(r).map(o => field(o, "source").get -> dec(field(o, "value").get))

  private def account(c: TestApp.Caller, tpe: String, name: String, assets: List[String]) =
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""").map(id)

  private def entry(c: TestApp.Caller, at: String, postings: List[(String, String, String)]) = {
    val ps = postings.map((a, s, n) => s"""{"account":"$a","asset":"$s","amount":"$n","tags":[]}""").mkString(",")
    c.post("/api/entries", s"""{"datetime":"$at","tags":[],"postings":[$ps]}""")
  }

  /** The `assets` of an account in a valuation: asset, amount and value, none when it is null. */
  private def assetsOf(r: TestResponse, account: String): List[(String, BigDecimal, Option[BigDecimal])] =
    objects(r.at("accounts"))
      .find(field(_, "account").contains(account))
      .toList
      .flatMap(a => objects(a.get("assets")))
      .map(o => (field(o, "asset").get, dec(field(o, "amount").get), field(o, "value").map(dec)))

  private def exchangeForm(account: String, from: String, fromAmount: String, to: String, toAmount: String) =
    s"""{"kind":"Exchange","from":{"account":"$account","asset":"$from","amount":"$fromAmount"},"to":{"account":"$account","asset":"$to","amount":"$toAmount"}}"""

  private def exchange(c: TestApp.Caller, at: String, form: String) =
    c.post("/api/entries/simple", s"""{"datetime":"$at","tags":[],"form":$form}""")

  private final case class World(
      a: TestApp.Caller,
      c: TestApp.Caller,
      wallet: String,
      uah: String,
      usd: String,
      btc: String,
      mono: String,
      opening: String,
      conversion: String
  )

  // Global UAH, USD (the pivot) and BTC; one wallet with UAH and USD enabled and a Mono account.
  private def world(routes: Routes[Any, Response], pivotIdentified: Boolean = true): Task[World] =
    for {
      a      <- admin(routes, "root")
      uah    <- globalAsset(a, "UAH", Some("UAH"))
      usd    <- globalAsset(a, "USD", Option.when(pivotIdentified)("USD"))
      btc    <- globalAsset(a, "BTC", tpe = "Crypto")
      (c, w) <- member(routes, "alice")
      _      <- enable(c, uah)
      _      <- enable(c, usd)
      mono   <- account(c, "Asset", "Mono Black", List(uah, usd))
      system <- c.get("/api/accounts")
      roles = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield World(a, c, w, uah, usd, btc, mono, roles("Opening"), roles("Conversion"))

  private val T = "2026-03-10T10:00:00Z"

  private def price(n: Int, wallet: String, base: String, quote: String): String =
    s"INSERT INTO prices (id, wallet_id, base_id, quote_id, at, value) VALUES ($n, $wallet, $base, $quote, '$T', 1)"

  def spec =
    (suite("Prices")(
      test("invalid fields are reported together") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          bad    <- manual(w.c, w.usd, w.usd, T, "0")
          count  <- TestSql.count("prices")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad).sorted == List("quote", "value"),
          count == 0
        )
      },
      test("a member prices a custom asset") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          flat   <- customAsset(w.c, "FLAT")
          made   <- manual(w.c, flat, w.uah, "2026-01-01T00:00:00Z", "3200000")
          read   <- prices(w.c, flat)
        } yield assertTrue(
          made.status == Status.Created,
          made.str("source").contains("Manual"),
          made.str("quote").contains(w.uah),
          made.at("walletId").isEmpty,
          read.status == Status.Ok,
          valuesOf(read) == List("Manual" -> dec("3200000"))
        )
      },
      test("an asset the wallet has not enabled, or a retired catalogue asset, is refused") {
        for {
          routes  <- TestApp.routes()
          w       <- world(routes)
          flat    <- customAsset(w.c, "FLAT")
          notOn   <- manual(w.c, flat, w.btc, T, "1")
          _       <- enable(w.c, w.btc)
          on      <- manual(w.c, flat, w.btc, T, "1")
          _       <- w.a.put(s"/api/admin/assets/${w.btc}", """{"type":"Crypto","ticker":"BTC","name":"BTC","identifiers":[],"isActive":false}""")
          retired <- manual(w.c, flat, w.btc, "2026-03-11T10:00:00Z", "2")
        } yield assertTrue(
          notOn.status == Status.Conflict,
          notOn.str("error").contains("PriceAssetNotEnabled"),
          on.status == Status.Created,
          retired.status == Status.Conflict,
          retired.str("error").contains("PriceAssetNotEnabled")
        )
      },
      test("the same pair and instant is taken, the inverse pair is not") {
        for {
          routes  <- TestApp.routes()
          w       <- world(routes)
          flat    <- customAsset(w.c, "FLAT")
          first   <- manual(w.c, flat, w.uah, T, "100")
          again   <- manual(w.c, flat, w.uah, T, "200")
          inverse <- manual(w.c, w.uah, flat, T, "0.01")
          other   <- manual(w.c, flat, w.uah, "2026-03-11T10:00:00Z", "300")
          clash   <- w.c.put(s"/api/prices/${id(other)}", priceBody(flat, w.uah, T, "300"))
          count   <- TestSql.count("prices")
        } yield assertTrue(
          first.status == Status.Created,
          again.status == Status.Conflict,
          again.str("error").contains("PriceTaken"),
          inverse.status == Status.Created,
          clash.status == Status.Conflict,
          clash.str("error").contains("PriceTaken"),
          count == 3
        )
      },
      test("a price is updated and deleted, and stays editable after its asset is disabled") {
        for {
          routes  <- TestApp.routes()
          w       <- world(routes)
          flat    <- customAsset(w.c, "FLAT")
          made    <- manual(w.c, flat, w.usd, T, "100")
          _       <- w.c.post(s"/api/wallet-assets/${w.usd}/disable")
          kept    <- w.c.put(s"/api/prices/${id(made)}", priceBody(flat, w.usd, T, "150"))
          changed <- w.c.put(s"/api/prices/${id(made)}", priceBody(flat, w.uah, T, "150"))
          moved   <- w.c.put(s"/api/prices/${id(made)}", priceBody(flat, w.btc, T, "150"))
          gone    <- w.c.delete(s"/api/prices/${id(made)}")
          again   <- w.c.delete(s"/api/prices/${id(made)}")
          count   <- TestSql.count("prices")
        } yield assertTrue(
          kept.status == Status.Ok,
          kept.str("value").map(dec).contains(dec("150")),
          changed.status == Status.Ok,
          moved.status == Status.Conflict,
          moved.str("error").contains("PriceAssetNotEnabled"),
          gone.status == Status.NoContent,
          again.status == Status.NotFound,
          count == 0
        )
      },
      test("another wallet's price and a market price are not found") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          flat   <- customAsset(w.c, "FLAT")
          mine   <- manual(w.c, flat, w.uah, T, "100")
          mkt    <- market(w.a, w.usd, w.uah, T, "41.5")
          (x, _) <- member(routes, "bob")
          upd    <- x.put(s"/api/prices/${id(mine)}", priceBody(flat, w.uah, T, "1"))
          del    <- x.delete(s"/api/prices/${id(mine)}")
          mUpd   <- w.c.put(s"/api/prices/${id(mkt)}", priceBody(w.usd, w.uah, T, "1"))
          mDel   <- w.c.delete(s"/api/prices/${id(mkt)}")
          values <- TestSql.strings("SELECT value::text AS v FROM prices ORDER BY value")
        } yield assertTrue(
          upd.status == Status.NotFound,
          del.status == Status.NotFound,
          mUpd.status == Status.NotFound,
          mDel.status == Status.NotFound,
          upd.str("error").contains("PriceNotFound"),
          values.map(dec) == List(dec("41.5"), dec("100"))
        )
      },
      test("an administrator writes market prices every wallet sees") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          made   <- market(w.a, w.btc, w.usd, T, "91000")
          upd    <- w.a.put(s"/api/admin/prices/${id(made)}", priceBody(w.btc, w.usd, T, "92000"))
          taken  <- market(w.a, w.btc, w.usd, T, "1")
          listed <- w.a.get(s"/api/admin/prices?asset=${w.btc}")
          (x, _) <- member(routes, "bob")
          seen   <- prices(x, w.btc)
          wallet <- prices(w.c, w.usd)
          del    <- w.a.delete(s"/api/admin/prices/${id(made)}")
          gone   <- w.a.delete(s"/api/admin/prices/${id(made)}")
        } yield assertTrue(
          made.status == Status.Created,
          made.str("source").contains("Market"),
          upd.status == Status.Ok,
          taken.status == Status.Conflict,
          taken.str("error").contains("PriceTaken"),
          valuesOf(listed) == List("Market" -> dec("92000")),
          valuesOf(seen) == List("Market" -> dec("92000")),
          valuesOf(wallet) == List("Market" -> dec("92000")),
          del.status == Status.NoContent,
          gone.status == Status.NotFound
        )
      },
      test("a custom or retired asset is not global, and a member is refused") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          flat   <- customAsset(w.c, "FLAT")
          custom <- market(w.a, flat, w.usd, T, "1")
          _      <- w.a.put(s"/api/admin/assets/${w.btc}", """{"type":"Crypto","ticker":"BTC","name":"BTC","identifiers":[],"isActive":false}""")
          dead   <- market(w.a, w.btc, w.usd, T, "1")
          member <- w.c.post("/api/admin/prices", priceBody(w.usd, w.uah, T, "41"))
          nobody <- TestApp.caller(routes).flatMap(_.post("/api/admin/prices", priceBody(w.usd, w.uah, T, "41")))
          count  <- TestSql.count("prices")
        } yield assertTrue(
          custom.status == Status.Conflict,
          custom.str("error").contains("PriceAssetNotGlobal"),
          dead.str("error").contains("PriceAssetNotGlobal"),
          member.status == Status.Forbidden,
          nobody.status == Status.Unauthorized,
          count == 0
        )
      },
      test("an upsert through the module api is idempotent") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          api    <- TestApp.marketPrices
          at   = Instant.parse(T)
          data = (v: String) => PriceData(AssetId.parse(w.btc).toOption.get, AssetId.parse(w.usd).toOption.get, at, PriceValue.from(v).get)
          first <- api.upsert(List(data("90000")))
          again <- api.upsert(List(data("90000")))
          newer <- api.upsert(List(data("91000")))
          rows  <- TestSql.strings("SELECT value::text FROM prices")
          bad   <- api.upsert(List(PriceData(AssetId.parse(w.btc).toOption.get, AssetId.fromLong(1), at, PriceValue.from("1").get))).either
        } yield assertTrue(
          first.size == 1,
          again.map(_.id) == first.map(_.id),
          newer.map(_.id) == first.map(_.id),
          rows.map(dec) == List(dec("91000")),
          bad.isLeft
        )
      },
      test("an exchange yields a derived price that follows its edits and deletion") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          made   <- exchange(w.c, T, exchangeForm(w.mono, w.uah, "91800", w.usd, "2000"))
          read   <- prices(w.c, w.usd)
          row = items(read).head
          edit <- w.c.put(
            s"/api/entries/${id(made)}/simple",
            s"""{"version":1,"datetime":"$T","tags":[],"form":${exchangeForm(w.mono, w.uah, "91800", w.usd, "2100")}}"""
          )
          edited <- prices(w.c, w.usd)
          del    <- w.c.delete(s"/api/entries/${id(made)}?version=2")
          gone   <- prices(w.c, w.usd)
        } yield assertTrue(
          items(read).size == 1,
          field(row, "source").contains("Derived"),
          field(row, "base").contains(w.uah),
          field(row, "quote").contains(w.usd),
          field(row, "entry").contains(id(made)),
          field(row, "id").isEmpty,
          near(dec(field(row, "value").get), dec("2000") / dec("91800")),
          edit.status == Status.Ok,
          near(dec(field(items(edited).head, "value").get), dec("2100") / dec("91800")),
          del.status == Status.NoContent,
          items(gone).isEmpty
        )
      },
      test("conversion entries in one or three assets yield no price, and other wallets' exchanges are invisible") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          _      <- enable(w.c, w.btc)
          _      <- w.c.put(s"/api/accounts/${w.mono}", s"""{"name":"Mono Black","supportedAssets":${quoted(List(w.uah, w.usd, w.btc))},"tags":[]}""")
          one    <- entry(w.c, T, List((w.mono, w.uah, "-100"), (w.conversion, w.uah, "100")))
          three  <- entry(
            w.c,
            T,
            List(
              (w.mono, w.uah, "-100"),
              (w.conversion, w.uah, "100"),
              (w.conversion, w.usd, "-1"),
              (w.mono, w.usd, "1"),
              (w.conversion, w.btc, "-1"),
              (w.mono, w.btc, "1")
            )
          )
          (x, _)   <- member(routes, "bob")
          _        <- x.get("/api/accounts")
          theirUah <- enable(x, w.uah)
          _        <- enable(x, w.usd)
          xm       <- account(x, "Asset", "Bank", List(w.uah, w.usd))
          _        <- exchange(x, T, exchangeForm(xm, w.uah, "10", w.usd, "1"))
          mine     <- prices(w.c, w.usd)
          theirs   <- prices(x, w.usd)
        } yield assertTrue(
          one.status == Status.Created,
          three.status == Status.Created,
          theirUah.status == Status.Ok,
          items(mine).isEmpty,
          items(theirs).size == 1
        )
      },
      test("all sources are merged newest first, filtered by counter, and paged without repeats") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          _      <- market(w.a, w.btc, w.usd, "2026-03-01T10:00:00Z", "90000")
          _      <- exchange(w.c, "2026-03-05T10:00:00Z", exchangeForm(w.mono, w.uah, "40", w.usd, "1"))
          flat   <- customAsset(w.c, "FLAT")
          _      <- manual(w.c, flat, w.usd, "2026-03-07T10:00:00Z", "5")
          _      <- manual(w.c, w.usd, w.uah, "2026-03-05T10:00:00Z", "41")
          all    <- prices(w.c, w.usd)
          vs = valuesOf(all)
          counter <- prices(w.c, w.usd, s"&counter=$flat")
          first   <- prices(w.c, w.usd, "&limit=1")
          pages   <- ZIO.iterate((List.empty[(String, BigDecimal)], first.str("next"), first))(_._2.isDefined) { case (acc, next, r) =>
            prices(w.c, w.usd, s"&limit=1&cursor=${next.get}").map(n => (acc ++ valuesOf(r), n.str("next"), n))
          }
          unknown    <- prices(w.c, "999")
          badCounter <- prices(w.c, w.usd, "&counter=999")
          missing    <- w.c.get("/api/prices")
        } yield assertTrue(
          vs.map(_._1) == List("Manual", "Manual", "Derived", "Market"),
          vs.map(_._2) == List(dec("5"), dec("41"), dec("0.025"), dec("90000")),
          valuesOf(counter) == List("Manual" -> dec("5")),
          (pages._1 ++ valuesOf(pages._3)).map(_._2) == vs.map(_._2),
          unknown.status == Status.NotFound,
          unknown.str("error").contains("AssetNotFound"),
          badCounter.status == Status.NotFound,
          missing.status == Status.BadRequest
        )
      },
      test("market prices admin list: all market prices, newest first, without a wallet's manual price") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          eur    <- globalAsset(w.a, "EUR", Some("EUR"))
          flat   <- customAsset(w.c, "FLAT")
          _      <- market(w.a, w.btc, w.usd, "2026-03-01T10:00:00Z", "90000")
          _      <- market(w.a, w.usd, w.uah, "2026-03-02T10:00:00Z", "41")
          _      <- market(w.a, eur, w.uah, "2026-03-03T10:00:00Z", "45")
          _      <- manual(w.c, flat, w.uah, "2026-03-04T10:00:00Z", "100")
          all    <- adminPrices(w.a)
        } yield assertTrue(
          all.status == Status.Ok,
          pairsOf(all) == List(eur -> w.uah, w.usd -> w.uah, w.btc -> w.usd),
          items(all).flatMap(field(_, "source")).distinct == List("Market")
        )
      },
      test("market prices admin list: filtered by the sides of the pair, asset and counter") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          eur    <- globalAsset(w.a, "EUR", Some("EUR"))
          _      <- market(w.a, w.btc, w.usd, "2026-03-01T10:00:00Z", "90000")
          _      <- market(w.a, w.usd, w.uah, "2026-03-02T10:00:00Z", "41")
          _      <- market(w.a, eur, w.uah, "2026-03-03T10:00:00Z", "45")
          sides  <- adminPrices(w.a, s"?base=${w.usd}&base=$eur&quote=${w.uah}")
          quotes <- adminPrices(w.a, s"?quote=${w.usd}")
          asset  <- adminPrices(w.a, s"?asset=${w.usd}")
          pair   <- adminPrices(w.a, s"?asset=${w.usd}&counter=${w.btc}")
        } yield assertTrue(
          pairsOf(sides) == List(eur -> w.uah, w.usd -> w.uah),
          pairsOf(quotes) == List(w.btc -> w.usd),
          pairsOf(asset) == List(w.usd -> w.uah, w.btc -> w.usd),
          pairsOf(pair) == List(w.btc -> w.usd)
        )
      },
      test("market prices admin list: filtered by a range, from inclusive and to exclusive") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          _      <- market(w.a, w.usd, w.uah, "2026-11-30T22:00:00Z", "41")
          _      <- market(w.a, w.usd, w.uah, "2026-12-01T22:00:00Z", "42")
          _      <- market(w.a, w.usd, w.uah, "2026-12-02T22:00:00Z", "43")
          ranged <- adminPrices(w.a, "?from=2026-12-01T00:00:00Z&to=2026-12-02T22:00:00Z")
          start  <- adminPrices(w.a, "?from=2026-12-01T22:00:00Z&to=2026-12-02T22:00:01Z")
          open   <- adminPrices(w.a, "?to=2026-12-01T22:00:00Z")
        } yield assertTrue(
          valuesOf(ranged) == List("Market" -> dec("42")),
          valuesOf(start) == List("Market" -> dec("43"), "Market" -> dec("42")),
          valuesOf(open) == List("Market" -> dec("41"))
        )
      },
      test("market prices admin list: an unknown id in a side filter gives an empty page, an unknown asset is not found") {
        for {
          routes  <- TestApp.routes()
          w       <- world(routes)
          flat    <- customAsset(w.c, "FLAT")
          _       <- market(w.a, w.usd, w.uah, T, "41")
          unknown <- adminPrices(w.a, "?base=999")
          custom  <- adminPrices(w.a, s"?base=$flat")
          missing <- adminPrices(w.a, "?asset=999")
          counter <- adminPrices(w.a, s"?asset=${w.usd}&counter=999")
        } yield assertTrue(
          unknown.status == Status.Ok,
          items(unknown).isEmpty,
          items(custom).isEmpty,
          missing.status == Status.NotFound,
          missing.str("error").contains("AssetNotFound"),
          counter.status == Status.NotFound
        )
      },
      test("market prices admin list: invalid parameters are reported together") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          bad    <- adminPrices(w.a, s"?counter=${w.usd}&from=2026-12-02T00:00:00Z&to=2026-12-01T00:00:00Z&limit=0")
          words  <- adminPrices(w.a, "?from=yesterday&limit=0")
          _      <- market(w.a, w.usd, w.uah, T, "41")
          same   <- adminPrices(w.a, s"?from=$T&to=$T")
          ids = (1 to 51).map(n => s"base=$n").mkString("&")
          copies <- adminPrices(w.a, s"?${List.fill(51)(s"base=${w.usd}").mkString("&")}")
          many   <- adminPrices(w.a, s"?$ids&quote=x")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad).sorted == List("asset", "limit", "to"),
          words.status == Status.BadRequest,
          violated(words).sorted == List("from", "limit"),
          same.status == Status.Ok,
          items(same).isEmpty,
          copies.status == Status.Ok,
          violated(many).sorted == List("base", "quote[0]")
        )
      },
      test("market prices admin list: all prices are paged without repeats, newest first") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          _      <- TestSql.execute(
            s"""INSERT INTO prices (id, wallet_id, base_id, quote_id, at, value)
               |SELECT 9000000 + g, NULL, ${w.usd}, ${w.uah}, TIMESTAMPTZ '2026-01-01T00:00:00Z' + g * INTERVAL '1 hour', g
               |FROM generate_series(1, 120) g""".stripMargin
          )
          first <- adminPrices(w.a)
          pages <- ZIO.iterate((List.empty[TestResponse], first))(_._2.str("next").isDefined) { case (acc, r) =>
            adminPrices(w.a, s"?cursor=${r.str("next").get}").map(n => (acc :+ r, n))
          }
          all    = pages._1 :+ pages._2
          values = all.flatMap(valuesOf).map(_._2.toInt)
        } yield assertTrue(
          all.map(items(_).size) == List(50, 50, 20),
          values == (120 to 1 by -1).toList
        )
      },
      test("market prices admin list: a member cannot list market prices") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          member <- adminPrices(w.c)
          nobody <- TestApp.caller(routes).flatMap(adminPrices(_))
        } yield assertTrue(member.status == Status.Forbidden, nobody.status == Status.Unauthorized)
      },
      test("valuation: total, per account, liability negative") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          bank   <- account(w.c, "Asset", "Bank USD", List(w.usd))
          card   <- account(w.c, "Liability", "Credit card", List(w.uah))
          _      <- entry(w.c, T, List((w.mono, w.uah, "4189.26"), (w.opening, w.uah, "-4189.26")))
          _      <- entry(w.c, T, List((bank, w.usd, "2000"), (w.opening, w.usd, "-2000")))
          _      <- entry(w.c, T, List((card, w.uah, "-5000"), (w.opening, w.uah, "5000")))
          _      <- market(w.a, w.usd, w.uah, T, "41.5")
          _      <- w.c.setDisplayAsset(Some(w.uah))
          v      <- w.c.get("/api/valuation")
          perAccount = objects(v.at("accounts")).map(o => field(o, "account").get -> dec(field(o, "total").get)).toMap
          explicit <- w.c.get(s"/api/valuation?in=${w.usd}")
        } yield assertTrue(
          v.status == Status.Ok,
          v.str("asset").contains(w.uah),
          dec(v.str("total").get) == dec("82189.26"),
          perAccount(bank) == dec("83000"),
          perAccount(w.mono) == dec("4189.26"),
          perAccount(card) == dec("-5000"),
          objects(v.at("unconverted")).isEmpty,
          explicit.status == Status.Ok,
          near(dec(explicit.str("total").get), dec("82189.26") / dec("41.5"))
        )
      },
      test("valuation: an unpriced balance stays apart, a past instant uses past prices") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          flat   <- customAsset(w.c, "FLAT")
          house  <- account(w.c, "Asset", "Квартира", List(flat))
          _      <- entry(w.c, T, List((w.mono, w.uah, "1000"), (w.opening, w.uah, "-1000")))
          _      <- entry(w.c, T, List((house, flat, "1"), (w.opening, flat, "-1")))
          _      <- entry(w.c, T, List((w.mono, w.usd, "10"), (w.opening, w.usd, "-10")))
          _      <- market(w.a, w.usd, w.uah, "2026-03-01T00:00:00Z", "40")
          _      <- market(w.a, w.usd, w.uah, "2026-04-01T00:00:00Z", "50")
          past   <- w.c.get(s"/api/valuation?in=${w.uah}&at=2026-03-15T00:00:00Z")
          now    <- w.c.get(s"/api/valuation?in=${w.uah}")
          accountOf = (r: TestResponse, a: String) => objects(r.at("accounts")).find(field(_, "account").contains(a)).get
        } yield assertTrue(
          dec(past.str("total").get) == dec("1400"),
          dec(now.str("total").get) == dec("1500"),
          objects(now.at("unconverted")).map(o => field(o, "asset").get -> dec(field(o, "amount").get)) == List(flat -> dec("1")),
          objects(Some(accountOf(now, house).get("unconverted").get)).size == 1,
          dec(field(accountOf(now, house), "total").get) == dec("0"),
          dec(field(accountOf(now, w.mono), "total").get) == dec("1500")
        )
      },
      test("Assets of an account") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          fund   <- globalAsset(w.a, "FUND", tpe = "Fund")
          _      <- enable(w.c, fund)
          flat   <- customAsset(w.c, "FLAT")
          broker <- account(w.c, "Asset", "Брокер", List(w.uah, w.usd, fund, flat))
          _      <- ZIO.foreachDiscard(List(w.uah -> "1000", fund -> "10", flat -> "1", w.usd -> "5"))((asset, n) =>
            entry(w.c, T, List((broker, asset, n), (w.opening, asset, s"-$n")))
          )
          _ <- entry(w.c, T, List((broker, w.usd, "-5"), (w.opening, w.usd, "5")))
          _ <- market(w.a, fund, w.uah, T, "100")
          v <- w.c.get(s"/api/valuation?in=${w.uah}")
          total = objects(v.at("accounts")).find(field(_, "account").contains(broker)).flatMap(field(_, "total")).map(dec)
        } yield assertTrue(
          assetsOf(v, broker) == List(
            (w.uah, dec("1000"), Some(dec("1000"))),
            (fund, dec("10"), Some(dec("1000"))),
            (flat, dec("1"), None)
          ).sortBy(_._1.toLong),
          total.contains(dec("2000"))
        )
      },
      test("Valued by market prices") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          fund   <- globalAsset(w.a, "FUND", tpe = "Fund")
          _      <- enable(w.c, fund)
          units  <- account(w.c, "Asset", "Fund A", List(fund))
          _      <- entry(w.c, T, List((w.mono, w.uah, "1040"), (w.opening, w.uah, "-1040")))
          _      <- market(w.a, fund, w.uah, "2026-11-22T10:00:00Z", "100")
          _      <- exchange(
            w.c,
            "2026-11-23T08:00:00Z",
            s"""{"kind":"Exchange","from":{"account":"${w.mono}","asset":"${w.uah}","amount":"1040"},"to":{"account":"$units","asset":"$fund","amount":"10"}}"""
          )
          all      <- w.c.get(s"/api/valuation?in=${w.uah}")
          explicit <- w.c.get(s"/api/valuation?in=${w.uah}&prices=all")
          market   <- w.c.get(s"/api/valuation?in=${w.uah}&prices=market")
        } yield assertTrue(
          dec(all.str("total").get) == dec("1040"),
          dec(explicit.str("total").get) == dec("1040"),
          dec(market.str("total").get) == dec("1000"),
          assetsOf(all, units) == List((fund, dec("10"), Some(dec("1040")))),
          assetsOf(market, units) == List((fund, dec("10"), Some(dec("1000")))),
          all.at("ownPriced").contains(Json.Arr()),
          market.at("ownPriced").contains(Json.Arr()),
          objects(market.at("accounts")).forall(_.get("ownPriced").contains(Json.Arr()))
        )
      },
      test("Own price named per account") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          bond   <- globalAsset(w.a, "BOND", tpe = "Bond")
          _      <- enable(w.c, bond)
          broker <- account(w.c, "Asset", "Broker", List(bond))
          _      <- entry(w.c, T, List((w.mono, w.uah, "11000"), (w.opening, w.uah, "-11000")))
          _      <- exchange(
            w.c,
            "2026-11-23T08:00:00Z",
            s"""{"kind":"Exchange","from":{"account":"${w.mono}","asset":"${w.uah}","amount":"10500"},"to":{"account":"$broker","asset":"$bond","amount":"10"}}"""
          )
          v <- w.c.get(s"/api/valuation?in=${w.uah}&prices=market")
          owned = (a: String) => objects(v.at("accounts")).find(field(_, "account").contains(a)).flatMap(_.get("ownPriced"))
        } yield assertTrue(
          dec(v.str("total").get) == dec("11000"),
          v.at("ownPriced").contains(Json.Arr(Json.Str(bond))),
          owned(broker).contains(Json.Arr(Json.Str(bond))),
          owned(w.mono).contains(Json.Arr())
        )
      },
      test("An own-priced asset that cancels out across accounts is named by each of them and not by the wallet") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          bond   <- globalAsset(w.a, "BOND", tpe = "Bond")
          _      <- enable(w.c, bond)
          broker <- account(w.c, "Asset", "Broker", List(bond))
          lent   <- account(w.c, "Liability", "Lent", List(bond))
          _      <- entry(w.c, T, List((broker, bond, "10"), (lent, bond, "-10")))
          _      <- manual(w.c, bond, w.uah, "2026-03-11T10:00:00Z", "1050")
          v      <- w.c.get(s"/api/valuation?in=${w.uah}&prices=market")
          owned = (a: String) => objects(v.at("accounts")).find(field(_, "account").contains(a)).flatMap(_.get("ownPriced"))
        } yield assertTrue(
          dec(v.str("total").get) == dec("0"),
          v.at("ownPriced").contains(Json.Arr()),
          owned(broker).contains(Json.Arr(Json.Str(bond))),
          owned(lent).contains(Json.Arr(Json.Str(bond)))
        )
      },
      test("Other wallets' prices") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          bond   <- globalAsset(w.a, "BOND", tpe = "Bond")
          _      <- enable(w.c, bond)
          broker <- account(w.c, "Asset", "Broker", List(bond))
          _      <- entry(w.c, T, List((broker, bond, "10"), (w.opening, bond, "-10")))
          (x, _) <- member(routes, "bob")
          _      <- enable(x, w.uah)
          _      <- enable(x, bond)
          theirs <- account(x, "Asset", "Bank", List(w.uah, bond))
          _      <- exchange(x, T, exchangeForm(theirs, w.uah, "1050", bond, "1"))
          _      <- manual(x, bond, w.uah, "2026-03-11T10:00:00Z", "1100")
          v      <- w.c.get(s"/api/valuation?in=${w.uah}&prices=market")
        } yield assertTrue(
          dec(v.str("total").get) == dec("0"),
          objects(v.at("unconverted")).map(o => field(o, "asset").get -> dec(field(o, "amount").get)) == List(bond -> dec("10")),
          v.at("ownPriced").contains(Json.Arr())
        )
      },
      test("valuation: another price source is refused, reported together with other violations") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          alone  <- w.c.get(s"/api/valuation?in=${w.uah}&prices=manual")
          both   <- w.c.get("/api/valuation?at=yesterday&prices=Market")
        } yield assertTrue(
          alone.status == Status.BadRequest,
          alone.str("error").contains("ValidationFailed"),
          violated(alone) == List("prices"),
          violated(both) == List("at", "prices")
        )
      },
      test("valuation needs an asset, and an unknown one is not found") {
        for {
          routes  <- TestApp.routes()
          w       <- world(routes)
          missing <- w.c.get("/api/valuation")
          unknown <- w.c.get("/api/valuation?in=999")
          badAt   <- w.c.get("/api/valuation?at=yesterday")
        } yield assertTrue(
          missing.status == Status.Conflict,
          missing.str("error").contains("ValuationAssetRequired"),
          unknown.status == Status.NotFound,
          badAt.status == Status.BadRequest,
          violated(badAt) == List("at")
        )
      },
      test("the pivot hop is used only when the pivot asset exists") {
        def setup(routes: Routes[Any, Response], pivot: Boolean) =
          for {
            w    <- world(routes, pivotIdentified = pivot)
            _    <- enable(w.c, w.btc)
            btcA <- account(w.c, "Asset", "Wallet BTC", List(w.btc))
            _    <- entry(w.c, T, List((btcA, w.btc, "0.1"), (w.opening, w.btc, "-0.1")))
            _    <- market(w.a, w.btc, w.usd, T, "91000")
            _    <- market(w.a, w.usd, w.uah, T, "41.5")
            v    <- w.c.get(s"/api/valuation?in=${w.uah}")
          } yield v
        for {
          with1   <- TestApp.routes().flatMap(setup(_, pivot = true))
          _       <- TestPostgres.reset.orDie
          without <- TestApp.routes().flatMap(setup(_, pivot = false))
        } yield assertTrue(
          dec(with1.str("total").get) == dec("377650"),
          objects(with1.at("unconverted")).isEmpty,
          dec(without.str("total").get) == dec("0"),
          objects(without.at("unconverted")).size == 1
        )
      },
      test("a pivot missing from the catalogue") {
        for {
          routes <- TestApp.routes()
          a      <- admin(routes, "root")
          uah    <- globalAsset(a, "UAH")
          usd    <- globalAsset(a, "USD", Some("USD"))
          eur    <- globalAsset(a, "EUR", Some("EUR"))
          (c, _) <- member(routes, "alice")
          _      <- ZIO.foreachDiscard(List(uah, usd, eur))(enable(c, _))
          bank   <- account(c, "Asset", "Bank EUR", List(eur))
          system <- c.get("/api/accounts")
          opening = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap.apply("Opening")
          _      <- entry(c, T, List((bank, eur, "100"), (opening, eur, "-100")))
          _      <- market(a, eur, uah, T, "48.14")
          _      <- market(a, usd, uah, T, "41.5")
          before <- c.get(s"/api/valuation?in=$usd")
          _      <- TestSql.execute(s"""UPDATE assets SET identifiers = '{"iso4217":"UAH"}' WHERE id = $uah""")
          after  <- c.get(s"/api/valuation?in=$usd")
        } yield assertTrue(
          dec(before.str("total").get) == dec("0"),
          objects(before.at("unconverted")).map(o => field(o, "asset").get -> dec(field(o, "amount").get)) == List(eur -> dec("100")),
          near(dec(after.str("total").get), dec("100") * dec("48.14") / dec("41.5")),
          objects(after.at("unconverted")).isEmpty
        )
      },
      test("net worth in euros") {
        for {
          routes <- TestApp.routes()
          a      <- admin(routes, "root")
          uah    <- globalAsset(a, "UAH", Some("UAH"))
          usd    <- globalAsset(a, "USD", Some("USD"))
          eur    <- globalAsset(a, "EUR", Some("EUR"))
          btc    <- globalAsset(a, "BTC", tpe = "Crypto")
          fund   <- globalAsset(a, "FUND", tpe = "Fund")
          (c, _) <- member(routes, "alice")
          _      <- ZIO.foreachDiscard(List(uah, usd, eur, btc, fund))(enable(c, _))
          cash   <- account(c, "Asset", "Cash", List(uah, usd, btc, fund))
          system <- c.get("/api/accounts")
          opening = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap.apply("Opening")
          _ <- ZIO.foreachDiscard(List((uah, "41500"), (usd, "1000"), (btc, "0.1"), (fund, "10")))((asset, n) =>
            entry(c, T, List((cash, asset, n), (opening, asset, s"-$n")))
          )
          _ <- market(a, usd, uah, T, "41.5")
          _ <- market(a, eur, uah, T, "48.14")
          _ <- market(a, btc, usd, T, "91000")
          _ <- market(a, fund, uah, T, "1000")
          _ <- c.setDisplayAsset(Some(eur))
          v <- c.get("/api/valuation")
          expected = (dec("41500") + dec("1000") * dec("41.5") + dec("0.1") * dec("91000") * dec("41.5") + dec("10") * dec("1000")) / dec("48.14")
        } yield assertTrue(
          v.status == Status.Ok,
          v.str("asset").contains(eur),
          // relative: three DECIMAL128 legs and a division, on a total of about 10^5
          (dec(v.str("total").get) - expected).abs <= expected * dec("1e-25"),
          objects(v.at("unconverted")).isEmpty
        )
      },
      test("other wallets' prices are invisible to SQL and market prices are visible") {
        for {
          routes  <- TestApp.routes()
          w       <- world(routes)
          flat    <- customAsset(w.c, "FLAT")
          _       <- manual(w.c, flat, w.uah, T, "100")
          _       <- market(w.a, w.usd, w.uah, T, "41.5")
          (x, xw) <- member(routes, "bob")
          _       <- enable(x, w.uah)
          _       <- enable(x, w.usd)
          _       <- manual(x, w.usd, w.uah, T, "42")
          mine    <- TestSql.asApp(Map("app.wallet_id" -> w.wallet))("SELECT value::text AS v FROM prices ORDER BY value")
          theirs  <- TestSql.asApp(Map("app.wallet_id" -> xw))("SELECT value::text AS v FROM prices ORDER BY value")
          nobody  <- TestSql.asApp(Map.empty)("SELECT value::text AS v FROM prices ORDER BY value")
        } yield assertTrue(
          mine.map(dec) == List(dec("41.5"), dec("100")),
          theirs.map(dec) == List(dec("41.5"), dec("42")),
          nobody.map(dec) == List(dec("41.5"))
        )
      },
      test("the database refuses a manual price on an asset the wallet has not enabled, and allows a market price on any") {
        for {
          routes <- TestApp.routes()
          w      <- world(routes)
          (x, _) <- member(routes, "bob")
          _      <- enable(x, w.btc)
          in = Map("app.wallet_id" -> w.wallet)
          base   <- TestSql.refusal(in)(price(1, w.wallet, w.btc, w.uah))
          quote  <- TestSql.refusal(in)(price(2, w.wallet, w.usd, w.btc))
          fine   <- TestSql.refusal(in)(price(3, w.wallet, w.usd, w.uah))
          market <- TestSql.refusal(Map.empty)(price(4, "NULL", w.btc, w.uah))
        } yield assertTrue(
          base.contains(TestSql.foreignKey("prices_wallet_id_base_id_fkey")),
          quote.contains(TestSql.foreignKey("prices_wallet_id_quote_id_fkey")),
          fine.isEmpty,
          market.isEmpty
        )
      },
      test("a wallet transaction cannot write market prices or another wallet's prices") {
        for {
          routes  <- TestApp.routes()
          w       <- world(routes)
          mkt     <- market(w.a, w.usd, w.uah, T, "41.5")
          (_, xw) <- member(routes, "bob")
          in = Map("app.wallet_id" -> w.wallet)
          insertMarket  <- TestSql.refusal(in)(price(1, "NULL", w.usd, w.uah))
          insertForeign <- TestSql.refusal(in)(price(2, xw, w.usd, w.uah))
          insertOwn     <- TestSql.asApp(in)(price(3, w.wallet, w.usd, w.uah) + " RETURNING id::text")
          update        <- TestSql.asApp(in)(s"UPDATE prices SET value = 1 WHERE id = ${id(mkt)} RETURNING id::text")
          delete        <- TestSql.asApp(in)(s"DELETE FROM prices WHERE id = ${id(mkt)} RETURNING id::text")
          value         <- TestSql.strings(s"SELECT value::text FROM prices WHERE id = ${id(mkt)}")
        } yield assertTrue(
          insertMarket.map(_.state).contains(TestSql.PolicyViolation),
          insertForeign.map(_.state).contains(TestSql.PolicyViolation),
          insertOwn == List("3"),
          update.isEmpty,
          delete.isEmpty,
          value.map(dec) == List(dec("41.5"))
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
