package online.walletstate.marketdata

import online.walletstate.WalletStateServer
import online.walletstate.marketdata.service.MarketDataConfig
import online.walletstate.testkit.{TestApp, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

/** The server with the price jobs over stub sources, an administrator and a few global assets. */
object MarketDataFixtures {

  /** A morning of 2 December 2026 in Kyiv. */
  val Now: Instant = Instant.parse("2026-12-02T10:00:00Z")

  val setNow: UIO[Unit] = TestClock.setTime(Now)

  def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  def configAt(url: String): MarketDataConfig =
    TestApp.marketDataConfig.copy(nbuUrl = url, coinGeckoUrl = url, inzhurUrl = url)

  def server(config: MarketDataConfig = TestApp.marketDataConfig, scope: Scope = Scope.global): URIO[TestApp.Env, WalletStateServer] =
    TestApp.server(marketData = config, marketScope = scope)

  def admin(routes: Routes[Any, Response], username: String = "root"): RIO[Any, TestApp.Caller] =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")
    } yield c

  def member(routes: Routes[Any, Response], username: String): Task[TestApp.Caller] =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- c.createWallet(s"Гаманець $username")
    } yield c

  def globalAsset(
      a: TestApp.Caller,
      tpe: String,
      ticker: String,
      identifiers: List[(String, String)] = Nil,
      scale: Option[Int] = None
  ): Task[String] = {
    val ids = identifiers.map((k, v) => s"""{"key":"$k","value":"$v"}""").mkString(",")
    a.post(
      "/api/admin/assets",
      s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[$ids]${scale.fold("")(s => s""","scale":$s""")}}"""
    )
      .map(id)
  }

  def currency(a: TestApp.Caller, code: String): Task[String] = globalAsset(a, "Fiat", code, List("iso4217" -> code), Some(2))

  def map(a: TestApp.Caller, job: String, asset: String, key: Option[String] = None): Task[TestResponse] =
    a.post(s"/api/admin/price-jobs/$job/assets", s"""{"asset":"$asset"${key.fold("")(k => s""","key":"$k"""")}}""")

  def start(a: TestApp.Caller, job: String, from: Option[String] = None, to: Option[String] = None): Task[TestResponse] = {
    val fields = from.map(f => s""""from":"$f"""").toList ++ to.map(t => s""""to":"$t"""").toList
    a.post(s"/api/admin/price-jobs/$job/runs", fields.mkString("{", ",", "}"))
  }

  /** Waits, in real time, until the run is no longer `Running`, and returns it. */
  def finished(a: TestApp.Caller, run: TestResponse): Task[TestResponse] = {
    def poll(left: Int): Task[TestResponse] =
      a.get(s"/api/admin/price-runs/${id(run)}").flatMap { r =>
        if (!r.str("status").contains("Running")) ZIO.succeed(r)
        else if (left == 0) ZIO.fail(new RuntimeException(s"The run did not finish: ${r.body}"))
        else Live.live(ZIO.sleep(20.millis)) *> poll(left - 1)
      }
    poll(1500)
  }

  def runJob(a: TestApp.Caller, job: String, from: Option[String] = None, to: Option[String] = None): Task[TestResponse] =
    start(a, job, from, to).flatMap(finished(a, _))

  /** The market prices as `BASE>QUOTE <start> <value>`, ordered. */
  def prices: Task[List[String]] =
    TestSql.strings(
      """SELECT b.ticker || '>' || q.ticker || ' ' || to_char(p."at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') || ' ' || p."value"::text
        |FROM prices p JOIN assets b ON b.id = p.base_id JOIN assets q ON q.id = p.quote_id
        |WHERE p.wallet_id IS NULL ORDER BY 1""".stripMargin
    )

  def problems(r: TestResponse): List[(Option[String], Option[String], String)] =
    r.at("problems").toList.flatMap {
      case Json.Arr(xs) =>
        xs.toList.collect { case o: Json.Obj =>
          (
            o.get("asset").collect { case Json.Str(s) => s },
            o.get("date").collect { case Json.Str(s) => s },
            o.get("message").collect { case Json.Str(s) => s }.getOrElse("")
          )
        }
      case _ => Nil
    }

  def items(r: TestResponse): List[Json.Obj] = r.at("items").toList.flatMap {
    case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
    case _            => Nil
  }

  /** The jobs of `GET /api/admin/price-jobs`. */
  def jobsOf(r: TestResponse): List[Json.Obj] = r.at("jobs").toList.flatMap {
    case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
    case _            => Nil
  }

  def list(r: TestResponse): List[Json.Obj] = r.json match {
    case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
    case _            => Nil
  }

  def str(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  def violated(r: TestResponse): List[String] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => str(o, "field").getOrElse("") }
      case _            => Nil
    }.sorted
}
