package online.walletstate.marketdata

import online.walletstate.common.ids.Snowflake
import online.walletstate.marketdata.MarketDataFixtures.*
import online.walletstate.testkit.ApiFixtures.{field, violated}
import online.walletstate.testkit.{StubServer, TestApp, TestPostgres, TestResponse, TestSql}
import online.walletstate.testkit.StubServer.resource
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.LocalDate

/** The price jobs and their runs against stub sources and real Postgres; the prices are read back from the table. */
object PriceJobsSpec extends ZIOSpecDefault {

  private def json(body: String) = Response.json(body)

  private val nbuDay    = Routes(Method.GET / "NBUStatService" / "v1" / "statdirectory" / "exchange" -> handler(json(resource("nbu-day.json"))))
  private val coinPrice = Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler(json("""{"bitcoin":{"usd":45061}}""")))
  private val inzhur    = Routes(Method.GET / "dashboard" / "_api" / "assets" -> handler(json(resource("inzhur-assets.json"))))

  private def number(r: TestResponse, name: String): Option[String] = r.at(name).map(_.toString)

  private def currencies(a: TestApp.Caller) = ZIO.foreach(List("UAH", "USD", "EUR", "XYZ"))(c => currency(a, c).map(c -> _)).map(_.toMap)

  private def coupon(date: String, amount: String) = s"""{"date":"$date","amount":"$amount"}"""

  private def terms(face: String) =
    s"""{"faceValue":"1000","faceAsset":"$face","issuedOn":"2026-01-10","maturesOn":"2027-01-10","coupons":[${coupon("2026-07-10", "81")},${coupon(
        "2027-01-10",
        "81"
      )}]}"""

  private def row(statement: String) = TestSql.execute(statement)

  private def staleRun(id: Int, job: String, heartbeat: String) =
    row(
      s"""INSERT INTO job_runs (id, job, trigger, date_from, date_to, started_at, heartbeat_at, status)
         |VALUES ($id, '$job', 'Schedule', '2026-12-02', '2026-12-02', '2026-12-02T09:00:00Z', '$heartbeat', 'Running')""".stripMargin
    )

  /** The NBU, which publishes a rate per day of the range for the currencies it lists. */
  private val nbuHistory = Routes(
    Method.GET / "NBUStatService" / "v1" / "statdirectory" / "exchange" -> handler(json(resource("nbu-day.json"))),
    Method.GET / "NBU_Exchange" / "exchange_site"                       -> handler { (request: Request) =>
      val query = request.url.queryParams
      val code  = query.queryParam("valcode").getOrElse("").toUpperCase
      val from  = LocalDate.parse(query.queryParam("start").getOrElse(""), java.time.format.DateTimeFormatter.BASIC_ISO_DATE)
      val to    = LocalDate.parse(query.queryParam("end").getOrElse(""), java.time.format.DateTimeFormatter.BASIC_ISO_DATE)
      val rows  = Iterator.iterate(from)(_.plusDays(1)).takeWhile(!_.isAfter(to)).map { d =>
        val base = if (code == "USD") 40 else 50
        s"""{"exchangedate":"${d.format(online.walletstate.marketdata.sources.NbuClient.Date)}","cc":"$code","units":1,"rate_per_unit":${base +
            d.getDayOfMonth}.5}"""
      }
      json(rows.mkString("[", ",", "]"))
    }
  )

  private def beating(left: Int): Task[Boolean] =
    TestSql.strings("SELECT count(*) FROM job_runs WHERE heartbeat_at > started_at").flatMap { found =>
      if (found == List("1")) ZIO.succeed(true)
      else if (left == 0) ZIO.succeed(false)
      else TestClock.adjust(10.seconds) *> Live.live(ZIO.sleep(10.millis)) *> beating(left - 1)
    }

  def spec =
    (suite("Price jobs")(
      suite("Currencies")(
        test("NBU rates for today") {
          StubServer.serving(nbuDay) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currencies(a)
              r    <- runJob(a, "NbuRates")
              rows <- prices
            } yield assertTrue(
              r.str("status").contains("Succeeded"),
              number(r, "pricesWritten").contains("2"),
              rows == List("EUR>UAH 2026-12-01T22:00Z 52.4011", "USD>UAH 2026-12-01T22:00Z 45.1173")
            )
          }
        },
        test("a currency the NBU does not publish gets no price and no problem") {
          StubServer.serving(nbuDay) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currencies(a)
              r    <- runJob(a, "NbuRates")
              rows <- prices
            } yield assertTrue(problems(r).isEmpty, !rows.exists(_.startsWith("XYZ")))
          }
        },
        test("a retired currency is not loaded") {
          StubServer.serving(nbuDay) { url =>
            for {
              s   <- server(configAt(url))
              a   <- admin(s.app)
              ids <- currencies(a)
              _   <- a.put(
                s"/api/admin/assets/${ids("EUR")}",
                """{"type":"Fiat","ticker":"EUR","name":"EUR","identifiers":[{"key":"iso4217","value":"EUR"}],"isActive":false}"""
              )
              _    <- runJob(a, "NbuRates")
              rows <- prices
            } yield assertTrue(rows == List("USD>UAH 2026-12-01T22:00Z 45.1173"))
          }
        },
        test("running again changes nothing") {
          StubServer.serving(nbuDay) { url =>
            for {
              s      <- server(configAt(url))
              a      <- admin(s.app)
              _      <- currencies(a)
              _      <- runJob(a, "NbuRates")
              first  <- prices
              second <- runJob(a, "NbuRates")
              rows   <- prices
            } yield assertTrue(
              first == rows,
              rows.size == 2,
              second.str("status").contains("Succeeded"),
              number(second, "pricesWritten").contains("2")
            )
          }
        },
        test("the NBU is down: nothing is written and the run fails with the problem") {
          val down =
            Routes(Method.GET / "NBUStatService" / "v1" / "statdirectory" / "exchange" -> handler(Response.status(Status.ServiceUnavailable)))
          StubServer.serving(down) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currencies(a)
              r    <- runJob(a, "NbuRates")
              rows <- prices
            } yield assertTrue(
              r.str("status").contains("Failed"),
              number(r, "pricesWritten").contains("0"),
              problems(r).map(_._3) == List("The source answered 503"),
              rows.isEmpty
            )
          }
        },
        test("without a hryvnia the run fails and says so") {
          StubServer.serving(nbuDay) { url =>
            for {
              s <- server(configAt(url))
              a <- admin(s.app)
              _ <- currency(a, "USD")
              r <- runJob(a, "NbuRates")
            } yield assertTrue(r.str("status").contains("Failed"), problems(r).map(_._3) == List("no active global asset UAH"))
          }
        },
        test("an admin loads a missed range") {
          StubServer.serving(nbuHistory) { url =>
            for {
              s       <- server(configAt(url))
              a       <- admin(s.app)
              _       <- currencies(a)
              started <- start(a, "NbuRates", Some("2026-11-01"), Some("2026-11-30"))
              done    <- finished(a, started)
              rows    <- prices
            } yield assertTrue(
              started.status == Status.Accepted,
              started.str("status").contains("Running"),
              started.str("trigger").contains("Manual"),
              done.str("status").contains("Succeeded"),
              number(done, "pricesWritten").contains("60"),
              rows.size == 60,
              rows.contains("USD>UAH 2026-11-14T22:00Z 55.5"),
              rows.contains("EUR>UAH 2026-11-29T22:00Z 80.5")
            )
          }
        }
      ),
      suite("Coins and funds")(
        test("crypto in USD") {
          StubServer.serving(coinPrice) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currency(a, "USD")
              btc  <- globalAsset(a, "Crypto", "BTC")
              _    <- map(a, "CoinGecko", btc, Some("bitcoin"))
              r    <- runJob(a, "CoinGecko")
              rows <- prices
            } yield assertTrue(r.str("status").contains("Succeeded"), rows == List("BTC>USD 2026-12-01T22:00Z 45061"))
          }
        },
        test("a coin CoinGecko has no price for makes the run partly failed") {
          StubServer.serving(coinPrice) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currency(a, "USD")
              btc  <- globalAsset(a, "Crypto", "BTC")
              xyz  <- globalAsset(a, "Crypto", "XYZ")
              _    <- map(a, "CoinGecko", btc, Some("bitcoin"))
              _    <- map(a, "CoinGecko", xyz, Some("no-such-coin"))
              r    <- runJob(a, "CoinGecko")
              rows <- prices
            } yield assertTrue(
              r.str("status").contains("PartlyFailed"),
              number(r, "pricesWritten").contains("1"),
              problems(r).map(p => (p._1, p._2)) == List((Some(xyz), Some("2026-12-02"))),
              rows == List("BTC>USD 2026-12-01T22:00Z 45061")
            )
          }
        },
        test("the price of a past day is the first point of that day") {
          val history =
            Routes(Method.GET / "api" / "v3" / "coins" / string("id") / "market_chart" / "range" -> handler(json(resource("coingecko-range.json"))))
          StubServer.serving(history) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currency(a, "USD")
              btc  <- globalAsset(a, "Crypto", "BTC")
              _    <- map(a, "CoinGecko", btc, Some("bitcoin"))
              r    <- runJob(a, "CoinGecko", Some("2026-12-01"), Some("2026-12-01"))
              rows <- prices
            } yield assertTrue(r.str("status").contains("Succeeded"), rows == List("BTC>USD 2026-11-30T22:00Z 43010.5"))
          }
        },
        test("Inzhur fund NAV") {
          StubServer.serving(inzhur) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currency(a, "UAH")
              fund <- globalAsset(a, "Fund", "INZHUR")
              _    <- map(a, "Inzhur", fund, Some("inzhur-reit"))
              r    <- runJob(a, "Inzhur")
              rows <- prices
            } yield assertTrue(r.str("status").contains("Succeeded"), rows == List("INZHUR>UAH 2026-12-01T22:00Z 11.6407"))
          }
        },
        test("a retired asset in a mapping is skipped, the others are loaded") {
          StubServer.serving(coinPrice) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currency(a, "USD")
              btc  <- globalAsset(a, "Crypto", "BTC")
              old  <- globalAsset(a, "Crypto", "OLD")
              _    <- map(a, "CoinGecko", btc, Some("bitcoin"))
              _    <- map(a, "CoinGecko", old, Some("old-coin"))
              _    <- a.put(s"/api/admin/assets/$old", """{"type":"Crypto","ticker":"OLD","name":"OLD","identifiers":[],"isActive":false}""")
              r    <- runJob(a, "CoinGecko")
              rows <- prices
            } yield assertTrue(r.str("status").contains("Succeeded"), problems(r).isEmpty, rows == List("BTC>USD 2026-12-01T22:00Z 45061"))
          }
        },
        test("a fund Inzhur does not list is a problem of the run") {
          StubServer.serving(inzhur) { url =>
            for {
              s    <- server(configAt(url))
              a    <- admin(s.app)
              _    <- currency(a, "UAH")
              fund <- globalAsset(a, "Fund", "OTHER")
              _    <- map(a, "Inzhur", fund, Some("other"))
              r    <- runJob(a, "Inzhur")
            } yield assertTrue(r.str("status").contains("Failed"), problems(r).map(p => (p._1, p._3)) == List((Some(fund), "no NAV for other")))
          }
        }
      ),
      suite("Bond accrual")(
        test("halfway through a coupon period") {
          for {
            s    <- server()
            a    <- admin(s.app)
            uah  <- currency(a, "UAH")
            bond <- globalAsset(a, "Bond", "UA4000238968")
            _    <- a.put(s"/api/admin/assets/$bond/bond", terms(uah))
            _    <- map(a, "BondAccrual", bond)
            r    <- runJob(a, "BondAccrual", Some("2026-10-09"), Some("2026-10-09"))
            rows <- prices
          } yield assertTrue(r.str("status").contains("Succeeded"), rows == List("UA4000238968>UAH 2026-10-08T21:00Z 1040.05978261"))
        },
        test("on a coupon date") {
          for {
            s    <- server()
            a    <- admin(s.app)
            uah  <- currency(a, "UAH")
            bond <- globalAsset(a, "Bond", "UA4000238968")
            _    <- a.put(s"/api/admin/assets/$bond/bond", terms(uah))
            _    <- map(a, "BondAccrual", bond)
            _    <- runJob(a, "BondAccrual", Some("2026-07-10"), Some("2026-07-10"))
            rows <- prices
          } yield assertTrue(rows == List("UA4000238968>UAH 2026-07-09T21:00Z 1081"))
        },
        test("a range gives a price per day inside the life of the bond and none outside") {
          for {
            s    <- server()
            a    <- admin(s.app)
            uah  <- currency(a, "UAH")
            bond <- globalAsset(a, "Bond", "UA4000238968")
            _    <- a.put(s"/api/admin/assets/$bond/bond", terms(uah))
            _    <- map(a, "BondAccrual", bond)
            r    <- runJob(a, "BondAccrual", Some("2026-01-08"), Some("2026-01-12"))
            rows <- prices
          } yield assertTrue(r.str("status").contains("Succeeded"), number(r, "pricesWritten").contains("3"), rows.size == 3, problems(r).isEmpty)
        },
        test("a bond without terms is a problem") {
          for {
            s    <- server()
            a    <- admin(s.app)
            _    <- currency(a, "UAH")
            bond <- globalAsset(a, "Bond", "UA4000238968")
            _    <- map(a, "BondAccrual", bond)
            r    <- runJob(a, "BondAccrual")
            rows <- prices
          } yield assertTrue(
            r.str("status").contains("Failed"),
            problems(r).map(p => (p._1, p._3)) == List((Some(bond), "no bond terms")),
            rows.isEmpty
          )
        },
        test("a mapped bond that was retired is skipped without a problem") {
          for {
            s    <- server()
            a    <- admin(s.app)
            uah  <- currency(a, "UAH")
            bond <- globalAsset(a, "Bond", "UA4000238968")
            _    <- a.put(s"/api/admin/assets/$bond/bond", terms(uah))
            _    <- map(a, "BondAccrual", bond)
            _    <-
              a.put(s"/api/admin/assets/$bond", """{"type":"Bond","ticker":"UA4000238968","name":"UA4000238968","identifiers":[],"isActive":false}""")
            r    <- runJob(a, "BondAccrual")
            rows <- prices
          } yield assertTrue(r.str("status").contains("Succeeded"), problems(r).isEmpty, rows.isEmpty)
        }
      ),
      suite("Manual runs")(
        test("a range on a job that loads only today is refused") {
          for {
            s <- server()
            a <- admin(s.app)
            r <- start(a, "Inzhur", Some("2026-11-01"), Some("2026-11-30"))
            p <- start(a, "Inzhur", Some("2026-12-01"), Some("2026-12-01"))
          } yield assertTrue(
            r.status == Status.Conflict,
            r.str("error").contains("PriceJobRangeUnsupported"),
            p.status == Status.Conflict
          )
        },
        test("a start further back than the source has is invalid") {
          for {
            s <- server()
            a <- admin(s.app)
            r <- start(a, "CoinGecko", Some("2025-10-28"), Some("2026-12-02"))
            n <- start(a, "CoinGecko", Some("2025-12-02"), Some("2025-12-02"))
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r).sorted.distinct == List("from"),
            n.status == Status.Accepted
          )
        },
        test("the range is checked: order, future and length") {
          for {
            s      <- server()
            a      <- admin(s.app)
            order  <- start(a, "NbuRates", Some("2026-11-30"), Some("2026-11-01"))
            future <- start(a, "NbuRates", None, Some("2026-12-03"))
            long   <- start(a, "NbuRates", Some("2025-11-30"), Some("2026-12-02"))
            bad    <- start(a, "NbuRates", Some("yesterday"), None)
          } yield assertTrue(
            violated(order).sorted == List("to"),
            violated(future).sorted == List("to"),
            violated(long).sorted == List("from"),
            violated(bad).sorted == List("from"),
            List(order, future, long, bad).forall(_.status == Status.BadRequest)
          )
        },
        test("a job that is running cannot be started again") {
          for {
            gate <- Promise.make[Nothing, Unit]
            slow =
              Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler { (_: Request) => gate.await.as(json("""{"bitcoin":{"usd":1}}""")) })
            result <- StubServer.serving(slow) { url =>
              for {
                s      <- server(configAt(url))
                a      <- admin(s.app)
                _      <- currency(a, "USD")
                btc    <- globalAsset(a, "Crypto", "BTC")
                _      <- map(a, "CoinGecko", btc, Some("bitcoin"))
                first  <- start(a, "CoinGecko")
                second <- start(a, "CoinGecko")
                jobs   <- a.get("/api/admin/price-jobs")
                _      <- gate.succeed(())
                done   <- finished(a, first)
                third  <- start(a, "CoinGecko")
                _      <- finished(a, third)
              } yield assertTrue(
                first.status == Status.Accepted,
                second.status == Status.Conflict,
                second.str("error").contains("PriceJobRunning"),
                jobsOf(jobs).find(field(_, "key").contains("CoinGecko")).flatMap(_.get("lastRun")).exists(_.toString.contains("\"Running\"")),
                done.str("status").contains("Succeeded"),
                third.status == Status.Accepted
              )
            }
          } yield result
        },
        test("a run left by a stopped server is ended when the job is started again") {
          for {
            s    <- server()
            a    <- admin(s.app)
            _    <- staleRun(1, "BondAccrual", "2026-12-02T09:50:00Z")
            _    <- staleRun(2, "Inzhur", "2026-12-02T09:59:30Z")
            held <- start(a, "Inzhur")
            r    <- start(a, "BondAccrual")
            _    <- finished(a, r)
            old  <- a.get("/api/admin/price-runs/1")
          } yield assertTrue(
            held.status == Status.Conflict,
            r.status == Status.Accepted,
            old.str("status").contains("Failed"),
            problems(old).map(_._3) == List("interrupted"),
            old.str("finishedAt").isDefined
          )
        },
        test("a run left by a stopped server is ended when the server starts") {
          for {
            s   <- server()
            a   <- admin(s.app)
            _   <- staleRun(1, "CoinGecko", "2026-12-02T09:50:00Z")
            _   <- s.marketData.afterMigrations
            old <- a.get("/api/admin/price-runs/1")
            r   <- start(a, "CoinGecko")
          } yield assertTrue(old.str("status").contains("Failed"), problems(old).map(_._3) == List("interrupted"), r.status == Status.Accepted)
        },
        test("a run stopped with the server ends as interrupted and the catch-up runs the job again") {
          for {
            gate  <- Promise.make[Nothing, Unit]
            scope <- Scope.make
            slow = Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler { (_: Request) => gate.await.as(json("{}")) })
            result <- StubServer.serving(slow) { url =>
              for {
                s      <- server(configAt(url), scope)
                a      <- admin(s.app)
                _      <- currency(a, "USD")
                btc    <- globalAsset(a, "Crypto", "BTC")
                _      <- map(a, "CoinGecko", btc, Some("bitcoin"))
                first  <- start(a, "CoinGecko")
                _      <- scope.close(Exit.unit)
                _      <- gate.succeed(()) // the stub's handler must end for the stub server to shut down
                ended  <- a.get(s"/api/admin/price-runs/${first.str("id").getOrElse("")}")
                _      <- TestClock.setTime(java.time.Instant.parse("2026-12-02T07:00:00Z"))
                caught <- s.marketData.jobs.startedSince(
                  online.walletstate.marketdata.api.PriceJobKey.CoinGecko,
                  java.time.Instant.parse("2026-12-02T01:00:00Z"),
                  java.time.LocalDate.parse("2026-12-02")
                )
              } yield assertTrue(
                ended.str("status").contains("Failed"),
                problems(ended).map(_._3) == List("interrupted"),
                ended.str("finishedAt").isDefined,
                !caught
              )
            }
          } yield result
        },
        test("a running run is kept alive by a heartbeat") {
          for {
            gate <- Promise.make[Nothing, Unit]
            slow = Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler { (_: Request) => gate.await.as(json("{}")) })
            result <- StubServer.serving(slow) { url =>
              for {
                s     <- server(configAt(url))
                a     <- admin(s.app)
                _     <- currency(a, "USD")
                btc   <- globalAsset(a, "Crypto", "BTC")
                _     <- map(a, "CoinGecko", btc, Some("bitcoin"))
                first <- start(a, "CoinGecko")
                beat  <- beating(60)
                _     <- gate.succeed(())
                _     <- finished(a, first)
              } yield assertTrue(beat)
            }
          } yield result
        }
      )
    ) @@ TestAspect.before(setNow) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
