package online.walletstate.marketdata

import online.walletstate.common.ids.Snowflake
import online.walletstate.marketdata.MarketDataFixtures.*
import online.walletstate.testkit.ApiFixtures.{field, id, memberCaller, objects, violated}
import online.walletstate.testkit.{StubServer, TestApp, TestPostgres}
import zio.*
import zio.http.*
import zio.test.*

/** The admin routes of the price jobs: their list of assets, the jobs themselves and who may call them. */
object PriceJobMappingSpec extends ZIOSpecDefault {

  private def fixture = server().flatMap(s => admin(s.app).map(s -> _))

  private def error(r: online.walletstate.testkit.TestResponse): Option[String] = r.str("error")

  def spec =
    (suite("Price job admin routes")(
      suite("Job asset mapping")(
        test("an admin maps a coin and the next run writes its price") {
          val coins = Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler(Response.json("""{"the-open-network":{"usd":3.5}}""")))
          StubServer.serving(coins) { url =>
            for {
              s     <- server(configAt(url))
              a     <- admin(s.app)
              _     <- currency(a, "USD")
              ton   <- globalAsset(a, "Crypto", "TON")
              added <- map(a, "CoinGecko", ton, Some("the-open-network"))
              _     <- runJob(a, "CoinGecko")
              rows  <- prices
            } yield assertTrue(
              added.status == Status.Created,
              added.str("asset").contains(ton),
              added.str("ticker").contains("TON"),
              added.str("type").contains("Crypto"),
              added.str("key").contains("the-open-network"),
              rows == List("TON>USD 2026-12-01T22:00Z 3.5")
            )
          }
        },
        test("the key is required where the job has keys, and trimmed") {
          for {
            (_, a) <- fixture
            ton    <- globalAsset(a, "Crypto", "TON")
            none   <- map(a, "CoinGecko", ton)
            blank  <- map(a, "CoinGecko", ton, Some("   "))
            long   <- map(a, "CoinGecko", ton, Some("x" * 129))
            padded <- map(a, "CoinGecko", ton, Some("  the-open-network "))
          } yield assertTrue(
            none.status == Status.BadRequest,
            error(none).contains("ValidationFailed"),
            violated(none).sorted == List("key"),
            violated(blank).sorted == List("key"),
            violated(long).sorted == List("key"),
            padded.str("key").contains("the-open-network")
          )
        },
        test("a key is taken once per job") {
          for {
            (_, a) <- fixture
            btc    <- globalAsset(a, "Crypto", "BTC")
            wbtc   <- globalAsset(a, "Crypto", "WBTC")
            _      <- map(a, "CoinGecko", btc, Some("bitcoin"))
            dup    <- map(a, "CoinGecko", wbtc, Some("bitcoin"))
            again  <- map(a, "CoinGecko", btc, Some("wrapped-bitcoin"))
          } yield assertTrue(
            dup.status == Status.Conflict,
            error(dup).contains("PriceJobAssetTaken"),
            dup.at("details", "field").exists(_.toString == "\"key\""),
            again.status == Status.Conflict,
            again.at("details", "field").exists(_.toString == "\"asset\"")
          )
        },
        test("the same key may be used by another job") {
          for {
            (_, a) <- fixture
            fund   <- globalAsset(a, "Fund", "INZHUR")
            btc    <- globalAsset(a, "Crypto", "BTC")
            one    <- map(a, "CoinGecko", btc, Some("same"))
            two    <- map(a, "Inzhur", fund, Some("same"))
          } yield assertTrue(one.status == Status.Created, two.status == Status.Created)
        },
        test("NBU has no mapping") {
          for {
            (_, a) <- fixture
            usd    <- currency(a, "USD")
            added  <- map(a, "NbuRates", usd)
            listed <- a.get("/api/admin/price-jobs/NbuRates/assets")
            put    <- a.put(s"/api/admin/price-jobs/NbuRates/assets/$usd", """{}""")
            del    <- a.delete(s"/api/admin/price-jobs/NbuRates/assets/$usd")
          } yield assertTrue(
            added.status == Status.Conflict,
            error(added).contains("PriceJobHasNoMapping"),
            listed.status == Status.Conflict,
            error(put).contains("PriceJobHasNoMapping"),
            error(del).contains("PriceJobHasNoMapping")
          )
        },
        test("an asset that is custom, retired, missing or of another type is refused") {
          for {
            (s, a)    <- fixture
            m         <- memberCaller(s.app, "alice")
            custom    <- m.post("/api/assets", """{"type":"Crypto","ticker":"MINE","name":"Mine","identifiers":[]}""").map(id)
            retired   <- globalAsset(a, "Crypto", "OLD")
            _         <- a.put(s"/api/admin/assets/$retired", """{"type":"Crypto","ticker":"OLD","name":"OLD","identifiers":[],"isActive":false}""")
            fiat      <- currency(a, "USD")
            byCustom  <- map(a, "CoinGecko", custom, Some("mine"))
            byRetired <- map(a, "CoinGecko", retired, Some("old"))
            byFiat    <- map(a, "CoinGecko", fiat, Some("usd"))
            byMissing <- map(a, "CoinGecko", "42", Some("x"))
            notAnId   <- map(a, "CoinGecko", "abc", Some("x"))
          } yield assertTrue(
            List(byCustom, byRetired, byFiat, byMissing).forall(r => r.status == Status.Conflict && error(r).contains("PriceJobAssetInvalid")),
            notAnId.status == Status.BadRequest,
            violated(notAnId).sorted == List("asset")
          )
        },
        test("BondAccrual takes bonds only, without a key") {
          for {
            (_, a) <- fixture
            bond   <- globalAsset(a, "Bond", "UA1")
            fund   <- globalAsset(a, "Fund", "F")
            added  <- map(a, "BondAccrual", bond, Some("ignored"))
            wrong  <- map(a, "BondAccrual", fund)
            listed <- a.get("/api/admin/price-jobs/BondAccrual/assets")
          } yield assertTrue(
            added.status == Status.Created,
            added.at("key").exists(_.toString == "null") || added.at("key").isEmpty,
            error(wrong).contains("PriceJobAssetInvalid"),
            objects(listed).size == 1
          )
        },
        test("the list is ordered by ticker and shows each asset's name and type") {
          for {
            (_, a) <- fixture
            sol    <- globalAsset(a, "Crypto", "SOL")
            btc    <- globalAsset(a, "Crypto", "btc")
            eth    <- globalAsset(a, "Crypto", "ETH")
            _      <- ZIO.foreach(List(sol -> "solana", btc -> "bitcoin", eth -> "ethereum"))((x, k) => map(a, "CoinGecko", x, Some(k)))
            listed <- a.get("/api/admin/price-jobs/CoinGecko/assets")
          } yield assertTrue(
            objects(listed).flatMap(field(_, "ticker")) == List("btc", "ETH", "SOL"),
            objects(listed).flatMap(field(_, "key")) == List("bitcoin", "ethereum", "solana"),
            objects(listed).forall(o => field(o, "type").contains("Crypto") && field(o, "name").isDefined)
          )
        },
        test("an admin changes the key and removes an asset; the prices already written stay") {
          val coins = Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler(Response.json("""{"bitcoin":{"usd":45061}}""")))
          StubServer.serving(coins) { url =>
            for {
              s       <- server(configAt(url))
              a       <- admin(s.app)
              _       <- currency(a, "USD")
              btc     <- globalAsset(a, "Crypto", "BTC")
              eth     <- globalAsset(a, "Crypto", "ETH")
              _       <- map(a, "CoinGecko", btc, Some("btc-old"))
              _       <- map(a, "CoinGecko", eth, Some("ethereum"))
              changed <- a.put(s"/api/admin/price-jobs/CoinGecko/assets/$btc", """{"key":"bitcoin"}""")
              taken   <- a.put(s"/api/admin/price-jobs/CoinGecko/assets/$btc", """{"key":"ethereum"}""")
              same    <- a.put(s"/api/admin/price-jobs/CoinGecko/assets/$btc", """{"key":"bitcoin"}""")
              empty   <- a.put(s"/api/admin/price-jobs/CoinGecko/assets/$btc", """{}""")
              unknown <- a.put("/api/admin/price-jobs/CoinGecko/assets/999", """{"key":"x"}""")
              _       <- runJob(a, "CoinGecko")
              removed <- a.delete(s"/api/admin/price-jobs/CoinGecko/assets/$btc")
              again   <- a.delete(s"/api/admin/price-jobs/CoinGecko/assets/$btc")
              listed  <- a.get("/api/admin/price-jobs/CoinGecko/assets")
              rows    <- prices
            } yield assertTrue(
              changed.status == Status.Ok,
              changed.str("key").contains("bitcoin"),
              taken.status == Status.Conflict,
              taken.at("details", "field").exists(_.toString == "\"key\""),
              same.status == Status.Ok,
              empty.status == Status.BadRequest,
              violated(empty).sorted == List("key"),
              unknown.status == Status.NotFound,
              error(unknown).contains("PriceJobAssetNotFound"),
              removed.status == Status.NoContent,
              again.status == Status.NotFound,
              objects(listed).flatMap(field(_, "ticker")) == List("ETH"),
              rows == List("BTC>USD 2026-12-01T22:00Z 45061")
            )
          }
        },
        test("an unknown job is not found") {
          for {
            (_, a) <- fixture
            one    <- a.get("/api/admin/price-jobs/Nope/assets")
            two    <- a.get("/api/admin/price-jobs/Nope/runs")
            three  <- start(a, "Nope")
            four   <- map(a, "Nope", "1")
          } yield assertTrue(List(one, two, three, four).forall(r => r.status == Status.NotFound && error(r).contains("PriceJobNotFound")))
        },
        test("a caller that is not an administrator gets 403") {
          for {
            (s, a) <- fixture
            m      <- memberCaller(s.app, "alice")
            btc    <- globalAsset(a, "Crypto", "BTC")
            calls  <- ZIO.foreach(
              List(
                m.get("/api/admin/price-jobs"),
                m.get("/api/admin/price-jobs/CoinGecko/runs"),
                m.get("/api/admin/price-runs/1"),
                start(m, "CoinGecko"),
                m.get("/api/admin/price-jobs/CoinGecko/assets"),
                map(m, "CoinGecko", btc, Some("bitcoin")),
                m.put(s"/api/admin/price-jobs/CoinGecko/assets/$btc", """{"key":"x"}"""),
                m.delete(s"/api/admin/price-jobs/CoinGecko/assets/$btc")
              )
            )(identity)
          } yield assertTrue(calls.forall(_.status == Status.Forbidden))
        }
      ),
      suite("Jobs and runs")(
        test("the jobs are listed with what they take and when they run next") {
          for {
            s      <- server(TestApp.marketDataConfig.copy(schedulerEnabled = true))
            a      <- admin(s.app)
            listed <- a.get("/api/admin/price-jobs")
            jobs  = jobsOf(listed)
            byKey = jobs.map(o => field(o, "key").getOrElse("") -> o).toMap
          } yield assertTrue(
            jobs.flatMap(field(_, "key")) == List("NbuRates", "CoinGecko", "Inzhur", "BondAccrual"),
            byKey("NbuRates").get("hasMapping").exists(_.toString == "false"),
            byKey("CoinGecko").get("hasKey").exists(_.toString == "true"),
            byKey("CoinGecko").get("historyDays").exists(_.toString == "365"),
            byKey("Inzhur").get("takesRange").exists(_.toString == "false"),
            byKey("BondAccrual").get("assetTypes").exists(_.toString == """["Bond"]"""),
            byKey("NbuRates").get("lastRun").exists(_.toString == "null"),
            jobs.forall(_.get("nextRunAt").exists(_.toString == "\"2026-12-03T01:00:00Z\""))
          )
        },
        test("without the scheduler no next run is announced") {
          for {
            (_, a) <- fixture
            listed <- a.get("/api/admin/price-jobs")
          } yield assertTrue(
            listed.at("today").exists(_.toString == "\"2026-12-02\""),
            jobsOf(listed).forall(_.get("nextRunAt").exists(_.toString == "null"))
          )
        },
        test("the runs of a job are paged newest first, a run is read with its problems") {
          for {
            (_, a) <- fixture
            _      <- currency(a, "UAH")
            bond   <- globalAsset(a, "Bond", "UA1")
            _      <- map(a, "BondAccrual", bond)
            first  <- runJob(a, "BondAccrual")
            _      <- TestClock.adjust(1.minute)
            second <- runJob(a, "BondAccrual")
            _      <- TestClock.adjust(1.minute)
            third  <- runJob(a, "BondAccrual")
            page1  <- a.get("/api/admin/price-jobs/BondAccrual/runs?limit=2")
            page2  <-
              a.get(s"/api/admin/price-jobs/BondAccrual/runs?limit=2&cursor=${java.net.URLEncoder.encode(page1.str("next").getOrElse(""), "UTF-8")}")
            back <-
              a.get(s"/api/admin/price-jobs/BondAccrual/runs?limit=2&cursor=${java.net.URLEncoder.encode(page2.str("prev").getOrElse(""), "UTF-8")}")
            other   <- a.get("/api/admin/price-jobs/Inzhur/runs")
            detail  <- a.get(s"/api/admin/price-runs/${id(first)}")
            gone    <- a.get("/api/admin/price-runs/1")
            tooMany <- a.get("/api/admin/price-jobs/BondAccrual/runs?limit=101")
          } yield assertTrue(
            items(page1).flatMap(field(_, "id")) == List(id(third), id(second)),
            page1.at("prev").exists(_.toString == "null"),
            items(page2).flatMap(field(_, "id")) == List(id(first)),
            items(back).flatMap(field(_, "id")) == List(id(third), id(second)),
            items(other).isEmpty,
            detail.str("status").contains("Failed"),
            problems(detail).map(p => (p._1, p._3)) == List((Some(bond), "no bond terms")),
            items(page1).forall(_.get("problemCount").exists(_.toString == "1")),
            gone.status == Status.NotFound,
            error(gone).contains("PriceRunNotFound"),
            tooMany.status == Status.BadRequest,
            violated(tooMany).sorted == List("limit")
          )
        }
      )
    ) @@ TestAspect.before(setNow) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
