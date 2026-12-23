package online.walletstate.wallets

import online.walletstate.common.context.{TokenType, WalletContext}
import online.walletstate.common.ids.{Snowflake, UserId, WalletId}
import online.walletstate.common.values.Zone
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import online.walletstate.wallets.api.*
import online.walletstate.wallets.prices.domain.DayEnd
import zio.*
import zio.test.*

import java.time.{Instant, LocalDate}

object ConversionDaysSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def ctx(wallet: String) =
    ZLayer.succeed(WalletContext(UserId.fromLong(1L), WalletId.parse(wallet).toOption.get, TokenType.Cookie, Instant.EPOCH, Instant.EPOCH))

  private def asset(s: String): AssetId = AssetId.parse(s).toOption.get

  private def global(a: TestApp.Caller, ticker: String, iso: Option[String] = None) = {
    val ids = iso.fold("")(v => s"""{"key":"iso4217","value":"$v"}""")
    a.post("/api/admin/assets", s"""{"type":"Fiat","ticker":"$ticker","name":"$ticker","identifiers":[$ids]}""").map(id)
  }

  private def market(a: TestApp.Caller, base: String, quote: String, at: String, value: String) =
    a.post("/api/admin/prices", s"""{"base":"$base","quote":"$quote","at":"$at","value":"$value"}""")

  private def manual(c: TestApp.Caller, base: String, quote: String, at: String, value: String) =
    c.post("/api/prices", s"""{"base":"$base","quote":"$quote","at":"$at","value":"$value"}""")

  private val Today = Instant.parse("2026-11-23T10:00:00Z")

  private val zone = Zone.from("Europe/Kyiv").get

  private def day(n: Int): LocalDate = LocalDate.of(2026, 11, n)

  def spec =
    (suite("Conversion at many days")(
      test("The same as one by one over the span reads") {
        for {
          routes <- TestApp.routes()
          root   <- TestApp.caller(routes)
          _      <- root.register("root")
          _      <- TestSql.execute("UPDATE users SET role = 'Admin' WHERE username = 'root'")
          uah    <- global(root, "UAH", Some("UAH"))
          usd    <- global(root, "USD", Some("USD"))
          eur    <- global(root, "EUR", Some("EUR"))
          gbp    <- global(root, "GBP")
          btc    <- global(root, "BTC")
          tkn    <- global(root, "TKN")
          dog    <- global(root, "DOG")
          alice  <- TestApp.caller(routes)
          _      <- alice.register("alice")
          w      <- alice.createWallet("Гаманець alice").map(id)
          bob    <- TestApp.caller(routes)
          _      <- bob.register("bob")
          _      <- bob.createWallet("Гаманець bob")
          _      <- ZIO.foreach(List(uah, usd, eur, gbp, btc))(a => alice.post("/api/wallet-assets", s"""{"asset":"$a"}"""))
          _      <- ZIO.foreach(List(uah, usd))(a => bob.post("/api/wallet-assets", s"""{"asset":"$a"}"""))
          assets = List(uah, usd, eur, gbp, btc).map(a => s""""$a"""").mkString("[", ",", "]")
          mono <- alice
            .post("/api/accounts", s"""{"type":"Asset","name":"Mono","supportedAssets":$assets,"tags":[]}""")
            .map(id)
          // prices of USD in UAH: market, a manual one at the same instant, two in one day, and the exchange below
          _ <- market(root, usd, uah, "2026-11-01T08:00:00Z", "40")
          _ <- market(root, usd, uah, "2026-11-10T08:00:00Z", "41")
          _ <- manual(alice, usd, uah, "2026-11-10T08:00:00Z", "42")
          _ <- market(root, usd, uah, "2026-11-12T06:00:00Z", "43")
          _ <- market(root, usd, uah, "2026-11-12T18:00:00Z", "44")
          // another wallet's manual price of the same global pair
          _ <- manual(bob, usd, uah, "2026-11-15T08:00:00Z", "99")
          // a price before the span, a pivot of one hop and of two
          _ <- market(root, eur, uah, "2026-10-01T08:00:00Z", "45")
          _ <- market(root, gbp, usd, "2026-11-03T08:00:00Z", "1.25")
          _ <- market(root, tkn, usd, "2026-11-02T08:00:00Z", "2")
          _ <- market(root, usd, eur, "2026-11-02T08:00:00Z", "0.9")
          _ <- market(root, eur, dog, "2026-11-02T08:00:00Z", "10")
          // derived prices of exchanges
          form = (from: String, fromAmount: String, to: String, toAmount: String) =>
            s"""{"kind":"Exchange","from":{"account":"$mono","asset":"$from","amount":"$fromAmount"},"to":{"account":"$mono","asset":"$to","amount":"$toAmount"}}"""
          _      <- alice.post("/api/entries/simple", s"""{"datetime":"2026-11-14T12:00:00Z","tags":[],"form":${form(usd, "100", uah, "4600")}}""")
          _      <- alice.post("/api/entries/simple", s"""{"datetime":"2026-11-05T12:00:00Z","tags":[],"form":${form(btc, "1", uah, "100000")}}""")
          prices <- TestApp.conversion(List("USD", "EUR"))
          into = (target: String, held: List[String]) =>
            (for {
              holdings <- ZIO.succeed(for { d <- (1 to 23).toList; a <- held } yield DayHolding(day(d), asset(a), BigDecimal("3.5")))
              together <- prices.convertDays(Today, zone, asset(target), holdings)
              alone    <- ZIO.foreach(holdings)(h =>
                prices.convert(DayEnd.instant(h.day, zone.zoneId, Today), asset(target), List(Holding(h.asset, h.amount))).map(_.head)
              )
            } yield (holdings, together, alone)).provide(ctx(w))
          toUah <- into(uah, List(usd, eur, gbp, btc, tkn))
          toDog <- into(dog, List(tkn, usd, eur, uah))
          at = (r: (List[DayHolding], List[ConvertedAmount], List[ConvertedAmount]), d: Int, a: String) =>
            r._1.zip(r._2).collectFirst { case (h, c) if h.day == day(d) && h.asset == asset(a) => c.value }.flatten
          unit = BigDecimal("3.5")
        } yield assertTrue(
          toUah._2 == toUah._3,
          toDog._2 == toDog._3,
          at(toUah, 1, usd).contains(unit * 40),
          at(toUah, 10, usd).contains(unit * 42),
          at(toUah, 11, usd).contains(unit * 42),
          at(toUah, 12, usd).contains(unit * 44),
          at(toUah, 14, usd).contains(unit * 46),
          at(toUah, 20, usd).contains(unit * 46),
          at(toUah, 1, eur).contains(unit * 45),
          at(toUah, 4, gbp).contains(unit * BigDecimal("1.25") * 40),
          at(toUah, 4, tkn).contains(unit * 2 * 40),
          at(toUah, 4, btc).isEmpty,
          at(toUah, 6, btc).contains(unit * 100000),
          at(toDog, 4, tkn).contains(unit * 2 * BigDecimal("0.9") * 10),
          at(toDog, 1, tkn).isEmpty
        )
      },
      test("By market prices: global and custom assets, the same as one by one") {
        for {
          routes <- TestApp.routes()
          root   <- TestApp.caller(routes)
          _      <- root.register("root")
          _      <- TestSql.execute("UPDATE users SET role = 'Admin' WHERE username = 'root'")
          uah    <- global(root, "UAH", Some("UAH"))
          usd    <- global(root, "USD", Some("USD"))
          bond   <- global(root, "BOND")
          fund   <- global(root, "FUND")
          alice  <- TestApp.caller(routes)
          _      <- alice.register("alice")
          w      <- alice.createWallet("Гаманець alice").map(id)
          _      <- ZIO.foreach(List(uah, usd, bond, fund))(a => alice.post("/api/wallet-assets", s"""{"asset":"$a"}"""))
          flat   <- alice.post("/api/assets", """{"type":"RealEstate","ticker":"FLAT","name":"FLAT","identifiers":[]}""").map(id)
          _      <- market(root, usd, uah, "2026-11-01T08:00:00Z", "40")
          _      <- manual(alice, usd, uah, "2026-11-05T08:00:00Z", "45")
          _      <- manual(alice, flat, usd, "2026-11-02T08:00:00Z", "1000")
          _      <- manual(alice, bond, uah, "2026-11-03T08:00:00Z", "1050")
          _      <- market(root, bond, uah, "2026-11-10T08:00:00Z", "1000")
          // a retired asset of the catalogue is still a global one
          _      <- market(root, fund, uah, "2026-11-01T08:00:00Z", "100")
          _      <- manual(alice, fund, uah, "2026-11-04T08:00:00Z", "110")
          _      <- root.put(s"/api/admin/assets/$fund", """{"type":"Fiat","ticker":"FUND","name":"FUND","identifiers":[],"isActive":false}""")
          prices <- TestApp.conversion(List("USD"))
          read   <- (for {
            holdings <- ZIO.succeed(for { d <- (1 to 23).toList; a <- List(usd, flat, bond, fund) } yield DayHolding(day(d), asset(a), BigDecimal(2)))
            together <- prices.convertDays(Today, zone, asset(uah), holdings, PriceScope.Market)
            alone    <- ZIO.foreach(holdings)(h =>
              prices
                .convert(DayEnd.instant(h.day, zone.zoneId, Today), asset(uah), List(Holding(h.asset, h.amount)), PriceScope.Market)
                .map(_.head)
            )
          } yield (holdings, together, alone)).provide(ctx(w))
          at = (d: Int, a: String) =>
            read._1.zip(read._2).collectFirst { case (h, c) if h.day == day(d) && h.asset == asset(a) => (c.value, c.ownPriced) }.get
          of = (value: Int, own: Boolean) => (Some(BigDecimal(value)), own)
        } yield assertTrue(
          read._2 == read._3,
          at(6, usd) == of(80, false),
          at(1, flat) == (None, false),
          at(6, flat) == of(80000, false),
          at(2, bond) == (None, false),
          at(6, bond) == of(2100, true),
          at(10, bond) == of(2000, false),
          at(6, fund) == of(200, false)
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
