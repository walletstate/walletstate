package online.walletstate.marketdata

import online.walletstate.marketdata.sources.*
import online.walletstate.testkit.{StubServer, TestApp}
import zio.*
import zio.http.*
import zio.test.*

import java.time.{Instant, LocalDate}

object SourcesSpec extends ZIOSpecDefault {
  import StubServer.resource

  private def http(pauses: List[Duration] = List.fill(3)(Duration.Zero)) =
    SourceHttp(TestApp.httpClient, Throttle.none, "WalletState/test", pauses)

  private def json(body: String) = Response.json(body)

  private def failing(status: Status) = Response(status, Headers.empty, Body.fromString("{}"))

  // The path and the query parameters of each request, oldest first; parameters are compared as the server decoded them.
  private def paths(log: Ref[List[Request]]): UIO[List[(String, Map[String, String])]] =
    log.get.map(_.reverse.map(r => r.url.path.encode -> r.url.queryParams.map.map((k, v) => k -> v.mkString(","))))

  def spec =
    suite("Price sources")(
      suite("NBU")(
        test("the rates of a date are read by currency code") {
          val routes = Routes(Method.GET / "NBUStatService" / "v1" / "statdirectory" / "exchange" -> handler(json(resource("nbu-day.json"))))
          for {
            (served, log) <- StubServer.logged(routes)
            rates         <- StubServer.serving(served)(url => NbuClient(http(), url).day(LocalDate.parse("2026-12-02")))
            requested     <- paths(log)
          } yield assertTrue(
            rates == Map("AUD" -> BigDecimal("29.8351"), "USD" -> BigDecimal("45.1173"), "EUR" -> BigDecimal("52.4011"), "XDR" -> BigDecimal("62.1")),
            requested == List("/NBUStatService/v1/statdirectory/exchange" -> Map("date" -> "20261202", "json" -> ""))
          )
        },
        test("the rates of one currency over a range are read by date") {
          val routes = Routes(Method.GET / "NBU_Exchange" / "exchange_site" -> handler(json(resource("nbu-usd-range.json"))))
          for {
            (served, log) <- StubServer.logged(routes)
            rates         <- StubServer.serving(served)(url =>
              NbuClient(http(), url).range("USD", LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-03"))
            )
            requested <- paths(log)
          } yield assertTrue(
            rates == Map(
              LocalDate.parse("2026-12-01") -> BigDecimal("45.0744"),
              LocalDate.parse("2026-12-02") -> BigDecimal("45.1173"),
              LocalDate.parse("2026-12-03") -> BigDecimal("45.2")
            ),
            requested == List(
              "/NBU_Exchange/exchange_site" -> Map(
                "start"   -> "20261201",
                "end"     -> "20261203",
                "valcode" -> "usd",
                "sort"    -> "exchangedate",
                "order"   -> "asc",
                "json"    -> ""
              )
            )
          )
        },
        test("a date the NBU did not publish gives no rates") {
          val routes = Routes(Method.GET / "NBUStatService" / "v1" / "statdirectory" / "exchange" -> handler(json("[]")))
          StubServer.serving(routes)(url => NbuClient(http(), url).day(LocalDate.parse("2026-12-02"))).map(rates => assertTrue(rates.isEmpty))
        }
      ) @@ TestAspect.withLiveClock,
      suite("CoinGecko")(
        test("the current prices are read by coin id, and the demo key is sent") {
          val routes = Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler(json(resource("coingecko-simple.json"))))
          for {
            (served, log) <- StubServer.logged(routes)
            prices        <- StubServer.serving(served)(url => CoinGeckoClient(http(), url, Some("demo")).now(List("bitcoin", "ethereum")))
            requests      <- log.get
          } yield assertTrue(
            prices == Map("bitcoin" -> BigDecimal(45061), "ethereum" -> BigDecimal("2412.37")),
            requests.map(r => r.url.queryParams.map.map((k, v) => k -> v.mkString(","))) ==
              List(Map("ids" -> "bitcoin,ethereum", "vs_currencies" -> "usd")),
            requests.flatMap(_.headers.get("x-cg-demo-api-key")) == List("demo"),
            requests.flatMap(_.headers.get("user-agent")) == List("WalletState/test")
          )
        },
        test("without a key no key header is sent") {
          val routes = Routes(Method.GET / "api" / "v3" / "simple" / "price" -> handler(json("{}")))
          for {
            (served, log) <- StubServer.logged(routes)
            _             <- StubServer.serving(served)(url => CoinGeckoClient(http(), url, None).now(List("bitcoin")))
            requests      <- log.get
          } yield assertTrue(requests.flatMap(_.headers.get("x-cg-demo-api-key")).isEmpty)
        },
        test("the price points of a coin over a range are read oldest first") {
          val routes =
            Routes(Method.GET / "api" / "v3" / "coins" / string("id") / "market_chart" / "range" -> handler(json(resource("coingecko-range.json"))))
          for {
            (served, log) <- StubServer.logged(routes)
            points        <- StubServer.serving(served)(url =>
              CoinGeckoClient(http(), url, None).range("bitcoin", Instant.parse("2026-11-30T22:00:00Z"), Instant.parse("2026-12-02T22:00:00Z"))
            )
            requested <- paths(log)
          } yield assertTrue(
            points.map(_._1.toString) == List("2026-12-01T00:00:00Z", "2026-12-01T01:00:00Z", "2026-12-02T00:00:00Z", "2026-12-02T01:00:00Z"),
            points.map(_._2) == List(BigDecimal("43010.5"), BigDecimal("43100.25"), BigDecimal(44000), BigDecimal("44123.4567")),
            requested == List(
              "/api/v3/coins/bitcoin/market_chart/range" -> Map("vs_currency" -> "usd", "from" -> "1796076000", "to" -> "1796248800")
            )
          )
        }
      ) @@ TestAspect.withLiveClock,
      suite("Inzhur")(
        test("the NAV is read leniently: assets without one and other fields are ignored") {
          val routes = Routes(Method.GET / "dashboard" / "_api" / "assets" -> handler(json(resource("inzhur-assets.json"))))
          StubServer.serving(routes)(url => InzhurClient(http(), url).navs).map(navs =>
            assertTrue(navs == Map("inzhur-reit" -> BigDecimal("11.6407"), "inzhur-bond" -> BigDecimal("1010.5")))
          )
        }
      ) @@ TestAspect.withLiveClock,
      suite("Answers that cannot be used")(
        test("an answer that is not JSON is an error") {
          val routes = Routes(Method.GET / "dashboard" / "_api" / "assets" -> handler(Response.text("<html>maintenance</html>")))
          StubServer.serving(routes)(url => InzhurClient(http(), url).navs.either).map(r =>
            assertTrue(r.left.toOption.exists(_.message.contains("not JSON")))
          )
        },
        test("an answer of the wrong shape is an error") {
          val routes = Routes(Method.GET / "NBUStatService" / "v1" / "statdirectory" / "exchange" -> handler(json("""{"error":"x"}""")))
          StubServer.serving(routes)(url => NbuClient(http(), url).day(LocalDate.parse("2026-12-02")).either).map(r => assertTrue(r.isLeft))
        },
        test("a connection that fails is an error naming the reason") {
          NbuClient(http(), "http://127.0.0.1:1").day(LocalDate.parse("2026-12-02")).either.map(r =>
            assertTrue(r.left.toOption.exists(_.message.startsWith("The request failed")))
          )
        },
        test("an answer other than 429 or 5xx is not retried") {
          for {
            (served, log) <- StubServer.logged(Routes(Method.GET / "dashboard" / "_api" / "assets" -> handler(failing(Status.NotFound))))
            result        <- StubServer.serving(served)(url => InzhurClient(http(), url).navs.either)
            requests      <- log.get
          } yield assertTrue(result.left.toOption.exists(_.message == "The source answered 404"), requests.size == 1)
        }
      ) @@ TestAspect.withLiveClock,
      suite("Retries")(
        test("a 429 and then a 503 are retried and the next good answer is used") {
          for {
            calls <- Ref.make(0)
            routes = Routes(Method.GET / "dashboard" / "_api" / "assets" -> handler {
              calls.updateAndGet(_ + 1).map {
                case 1 => failing(Status.TooManyRequests)
                case 2 => failing(Status.ServiceUnavailable)
                case _ => json(resource("inzhur-assets.json"))
              }
            })
            navs  <- StubServer.serving(routes)(url => InzhurClient(http(), url).navs)
            total <- calls.get
          } yield assertTrue(navs.contains("inzhur-reit"), total == 3)
        },
        test("after three retries the failure is reported") {
          for {
            (served, log) <- StubServer.logged(Routes(Method.GET / "NBUStatService" / "v1" / "statdirectory" / "exchange" ->
              handler(failing(Status.ServiceUnavailable))))
            result   <- StubServer.serving(served)(url => NbuClient(http(), url).day(LocalDate.parse("2026-12-02")).either)
            requests <- log.get
          } yield assertTrue(result.left.toOption.exists(_.message == "The source answered 503"), requests.size == 4)
        },
        test("the pauses between retries are taken, one after each failure") {
          for {
            (served, _) <- StubServer.logged(Routes(Method.GET / "dashboard" / "_api" / "assets" -> handler(failing(Status.ServiceUnavailable))))
            started     <- Clock.nanoTime
            _           <- StubServer.serving(served)(url => InzhurClient(http(List(50.millis, 100.millis, 150.millis)), url).navs.either)
            ended       <- Clock.nanoTime
          } yield assertTrue(Duration.fromNanos(ended - started) >= 300.millis)
        }
      ) @@ TestAspect.withLiveClock,
      suite("Throttle")(
        test("requests start at least the interval apart") {
          for {
            throttle <- Throttle.make(2500.millis)
            starts   <- Ref.make(List.empty[Long])
            request = throttle.run(Clock.nanoTime.flatMap(n => starts.update(n :: _)))
            fiber <- ZIO.foreachPar(List(1, 2, 3))(_ => request).fork
            _     <- (TestClock.adjust(500.millis) *> ZIO.yieldNow).repeatUntilZIO(_ => fiber.poll.map(_.isDefined))
            _     <- fiber.join
            times <- starts.get.map(_.reverse)
          } yield assertTrue(
            times.size == 3,
            times.zip(times.tail).forall((a, b) => b - a >= 2500.millis.toNanos)
          )
        },
        test("a request after a long pause starts at once") {
          for {
            throttle <- Throttle.make(1.second)
            _        <- throttle.run(ZIO.unit)
            _        <- TestClock.adjust(10.seconds)
            before   <- Clock.nanoTime
            at       <- throttle.run(Clock.nanoTime)
          } yield assertTrue(at == before)
        }
      )
    ) @@ TestAspect.sequential @@ TestAspect.aroundAll(TestApp.leaseClient, TestApp.releaseClient)
}
