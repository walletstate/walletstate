package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{SeedScripts, TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json
import zio.test.*

import java.net.URLEncoder

/**
 * The migrations that seed the fiat currencies, the cryptocurrencies and the icons of assets and categories, run after the reset and checked through
 * the API.
 */
object SeedDataSpec extends ZIOSpecDefault {

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  // A scalar field as text, whether the API sends it as a string or a number.
  private def text(o: Json.Obj, name: String): Option[String] = o.get(name).collect {
    case Json.Str(s) => s
    case Json.Num(n) => n.toString
  }

  private def rows(r: TestResponse): List[Json.Obj] = objects(r.at("items"))

  private def byTicker(r: TestResponse, ticker: String): Json.Obj =
    rows(r).find(text(_, "ticker").contains(ticker)).getOrElse(throw new IllegalStateException(s"$ticker is not seeded"))

  private def allPages(c: TestApp.Caller, query: String): Task[List[Json.Obj]] = {
    def go(path: String, acc: List[Json.Obj]): Task[List[Json.Obj]] =
      c.get(path).flatMap { page =>
        val all = acc ++ rows(page)
        page.str("next") match {
          case Some(cursor) => go(s"/api/assets?$query&cursor=${URLEncoder.encode(cursor, "UTF-8")}", all)
          case None         => ZIO.succeed(all)
        }
      }
    go(s"/api/assets?$query", Nil)
  }

  // A fresh deployment: the seeds, then a started server.
  private def fixture =
    SeedScripts.seed *> TestApp.server().map(_.app)

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- c.createWallet(s"Гаманець $username")
    } yield c

  private def admin(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")
    } yield c

  private val CategoryGroups = List(
    "Повсякденні витрати",
    "Покупки",
    "Житло",
    "Транспорт і авто",
    "Звʼязок і онлайн-сервіси",
    "Здоровʼя і краса",
    "Відпочинок і поїздки",
    "Освіта і хобі",
    "Фінансові витрати",
    "Інвестиції й заощадження",
    "Дохід",
    "Технічні"
  )

  private def keywordsOf(o: Json.Obj): List[String] =
    o.get("keywords").collect { case Json.Arr(ks) => ks.toList.collect { case Json.Str(k) => k } }.getOrElse(Nil)

  private val Fiat   = "/api/assets?type=Fiat&limit=200"
  private val Crypto = "/api/assets?type=Crypto&limit=200"

  def spec =
    (suite("Seeded fiat currencies and cryptocurrencies")(
      test("a member lists the 155 active global fiat currencies, each with an icon") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          fiat   <- c.get(Fiat)
          uah  = byTicker(fiat, "UAH")
          list = rows(fiat)
        } yield assertTrue(
          list.size == 155,
          fiat.at("next").contains(Json.Null),
          list.forall(o => text(o, "icon").exists(_.matches("^[0-9a-f]{64}$"))),
          list.forall(o => o.get("isActive").contains(Json.Bool(true))),
          list.forall(o => text(o, "type").contains("Fiat") && text(o, "scope").contains("Global")),
          text(uah, "id").contains("980"),
          text(uah, "name").contains("Hryvnia"),
          text(uah, "symbol").contains("₴"),
          text(uah, "scale").contains("2"),
          uah.get("identifiers").exists(_.toJson.contains("\"iso4217\":\"UAH\"")),
          text(byTicker(fiat, "BHD"), "scale").contains("3"),
          text(byTicker(fiat, "JPY"), "scale").contains("0")
        )
      },
      test("every global asset is a seeded one") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          all    <- allPages(c, "scope=Global&includeRetired=true&limit=100")
          seeded <- TestSql.strings(
            "SELECT count(*) FROM assets WHERE scope = 'Global' AND icon_id IS NOT NULL AND (identifiers ? 'iso4217' OR id BETWEEN 1001 AND 1100)"
          )
          other <- TestSql.strings("SELECT count(*) FROM assets WHERE scope = 'Global' AND NOT (identifiers ? 'iso4217' OR id BETWEEN 1001 AND 1100)")
        } yield assertTrue(all.size == 255, seeded == List("255"), other == List("0"))
      },
      test("a member lists the 100 active global cryptocurrencies, each with an icon") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          crypto <- c.get(Crypto)
          mapped <- TestSql.strings(
            "SELECT a.ticker || ':' || j.key FROM job_assets j JOIN assets a ON a.id = j.asset_id WHERE j.job = 'CoinGecko' AND a.ticker = 'BTC'"
          )
          mappedCount <- TestSql.strings("SELECT count(*) FROM job_assets WHERE job = 'CoinGecko'")
          list = rows(crypto)
          btc  = byTicker(crypto, "BTC")
        } yield assertTrue(
          list.size == 100,
          crypto.at("next").contains(Json.Null),
          list.forall(o => text(o, "icon").exists(_.matches("^[0-9a-f]{64}$"))),
          list.forall(o => o.get("isActive").contains(Json.Bool(true))),
          list.forall(o => text(o, "type").contains("Crypto") && text(o, "scope").contains("Global")),
          list.forall(o => !o.toJson.contains("coingecko")),
          list.forall(_.get("identifiers").exists(_.toJson == "{}")),
          text(btc, "id").contains("1001"),
          text(btc, "name").contains("Bitcoin"),
          text(btc, "symbol").contains("₿"),
          text(btc, "scale").contains("8"),
          mapped == List("BTC:bitcoin"),
          mappedCount == List("100"),
          text(byTicker(crypto, "ETH"), "scale").contains("18"),
          text(byTicker(crypto, "USDT"), "scale").contains("6"),
          text(byTicker(crypto, "SOL"), "scale").contains("9")
        )
      },
      test("the common cryptocurrencies are seeded") {
        val common = List("BTC", "ETH", "USDT", "USDC", "BNB", "XRP", "SOL", "TRX", "ADA", "DOT", "NEAR", "LTC", "ATOM", "KAS", "PEPE", "POL")
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          crypto <- c.get(Crypto)
          tickers = rows(crypto).flatMap(text(_, "ticker"))
        } yield assertTrue(common.forall(tickers.contains))
      },
      test("the excluded tokens are not seeded, tokenised gold is") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          buidl  <- c.get("/api/assets?q=BUIDL")
          ustb   <- c.get("/api/assets?q=USTB")
          a7a5   <- c.get("/api/assets?q=A7A5")
          xaut   <- c.get("/api/assets?q=XAUT")
        } yield assertTrue(
          rows(buidl).isEmpty,
          rows(ustb).isEmpty,
          rows(a7a5).isEmpty,
          text(byTicker(xaut, "XAUT"), "type").contains("Crypto")
        )
      },
      test("another asset mapped to bitcoin in the CoinGecko job is refused, because the seeded ids are taken") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          other  <- a.post("/api/admin/assets", """{"type":"Crypto","ticker":"BTC2","name":"Bitcoin again","identifiers":[]}""")
          r      <- a.post("/api/admin/price-jobs/CoinGecko/assets", s"""{"asset":"${other.str("id").getOrElse("")}","key":"bitcoin"}""")
          count  <- TestSql.count("assets")
        } yield assertTrue(
          r.status == Status.Conflict,
          r.str("error").contains("PriceJobAssetTaken"),
          r.at("details", "field").contains(Json.Str("key")),
          count == 256
        )
      },
      test("the hryvnia icon is served as an SVG of at most 4 KiB") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          fiat   <- c.get(Fiat)
          icon = text(byTicker(fiat, "UAH"), "icon").getOrElse("")
          r <- c.get(s"/api/icons/$icon")
        } yield assertTrue(
          r.status == Status.Ok,
          r.headers.get("content-type").exists(_.startsWith("image/svg+xml")),
          r.bytes.nonEmpty,
          r.bytes.length <= 4096,
          r.headers.get("cache-control").contains("private, max-age=31536000, immutable"),
          r.headers.get("x-content-type-options").contains("nosniff"),
          r.headers.get("content-security-policy").exists(h => h.contains("default-src 'none'") && h.contains("sandbox"))
        )
      },
      test("the Bitcoin icon is served as an SVG of at most 4 KiB") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          crypto <- c.get(Crypto)
          icon = text(byTicker(crypto, "BTC"), "icon").getOrElse("")
          r <- c.get(s"/api/icons/$icon")
        } yield assertTrue(
          r.status == Status.Ok,
          r.headers.get("content-type").exists(_.startsWith("image/svg+xml")),
          r.bytes.nonEmpty,
          r.bytes.length <= 4096,
          r.headers.get("cache-control").contains("private, max-age=31536000, immutable"),
          r.headers.get("x-content-type-options").contains("nosniff"),
          r.headers.get("content-security-policy").exists(h => h.contains("default-src 'none'") && h.contains("sandbox"))
        )
      },
      test("the admin icon list has the 155 currency icons, the 100 cryptocurrency icons and then the 114 category icons") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          listed <- a.get("/api/admin/icons")
          icons = objects(Some(listed.json))
        } yield assertTrue(
          icons.size == 369,
          icons.forall(o => text(o, "scope").contains("Global") && text(o, "contentType").contains("image/svg+xml")),
          icons.take(255).forall(_.get("purposes").contains(Json.Arr(Json.Str("Assets")))),
          icons.drop(255).size == 114,
          icons.drop(255).forall(_.get("purposes").contains(Json.Arr(Json.Str("Categories")))),
          icons.forall { o =>
            val keywords = o.get("keywords").collect { case Json.Arr(ks) => ks.collect { case Json.Str(k) => k.toLowerCase } }
            keywords.exists(ks => ks.nonEmpty && ks.distinct.size == ks.size)
          }
        )
      },
      test("the cryptocurrency icons follow the currency icons") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          c      <- member(routes, "alice")
          listed <- a.get("/api/admin/icons")
          icons = objects(Some(listed.json))
          crypto <- c.get(Crypto)
          cryptoIcons = rows(crypto).flatMap(text(_, "icon")).toSet
        } yield assertTrue(
          icons.slice(155, 255).flatMap(text(_, "id")).toSet == cryptoIcons,
          icons.take(155).flatMap(text(_, "id")).forall(!cryptoIcons.contains(_))
        )
      },
      test("the category icons have unique keywords with their group's name, in group order") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          listed <- a.get("/api/admin/icons")
          icons    = objects(Some(listed.json)).drop(255)
          keywords = icons.map(keywordsOf)
          groups   = keywords.map(ks => CategoryGroups.filter(g => ks.exists(_.equalsIgnoreCase(g))))
        } yield assertTrue(
          keywords.forall(ks => ks.nonEmpty && ks.map(_.toLowerCase).distinct.size == ks.size),
          groups.forall(_.size == 1),
          groups.flatten.distinct == CategoryGroups,
          groups.flatten == groups.flatten.sortBy(CategoryGroups.indexOf)
        )
      },
      test("the icons of one category group share one circle colour and the groups differ") {
        val circleFill = """substring(convert_from(content, 'UTF8') from '<circle[^>]*fill="(#[0-9a-f]{6})"')"""
        val names      = CategoryGroups.map(g => s"'$g'").mkString(", ")
        val groupOf    = s"(SELECT g FROM unnest(ARRAY[$names]) g WHERE lower(g) IN (SELECT lower(k) FROM unnest(keywords) k))"
        val category   = "'Categories' = ANY(purposes)"
        for {
          _        <- SeedScripts.seed
          perGroup <- TestSql.strings(s"SELECT count(DISTINCT $circleFill) FROM icons WHERE $category GROUP BY $groupOf")
          missing  <- TestSql.strings(s"SELECT count(*) FROM icons WHERE $category AND ($circleFill IS NULL OR $groupOf IS NULL)")
          colours  <- TestSql.strings(s"SELECT count(DISTINCT $circleFill) FROM icons WHERE $category")
        } yield assertTrue(perGroup.size == 12, perGroup.forall(_ == "1"), missing == List("0"), colours == List("12"))
      },
      test("every seeded icon is addressed by its SHA-256 and has valid keywords") {
        for {
          _   <- SeedScripts.seed
          bad <- TestSql.strings(
            """SELECT count(*) FROM icons WHERE id <> encode(sha256(content), 'hex') OR cardinality(keywords) > 20
                     |OR EXISTS (SELECT 1 FROM unnest(keywords) k WHERE char_length(k) NOT BETWEEN 1 AND 32)""".stripMargin
          )
          all <- TestSql.count("icons")
        } yield assertTrue(bad == List("0"), all == 369)
      },
      test("the café icon is served as an SVG of at most 4 KiB") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          ids    <- TestSql.strings("SELECT id FROM icons WHERE 'кафе' = ANY(keywords)")
          r      <- c.get(s"/api/icons/${ids.headOption.getOrElse("")}")
        } yield assertTrue(
          ids.size == 1,
          r.status == Status.Ok,
          r.headers.get("content-type").exists(_.startsWith("image/svg+xml")),
          r.bytes.nonEmpty,
          r.bytes.length <= 4096,
          r.headers.get("cache-control").contains("private, max-age=31536000, immutable"),
          r.headers.get("x-content-type-options").contains("nosniff"),
          r.headers.get("content-security-policy").exists(h => h.contains("default-src 'none'") && h.contains("sandbox"))
        )
      },
      test("a member enables the seeded UAH") {
        for {
          routes <- fixture
          c      <- member(routes, "alice")
          r      <- c.post("/api/wallet-assets", """{"asset":"980"}""")
          listed <- c.get("/api/wallet-assets")
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("asset", "ticker").contains(Json.Str("UAH")),
          r.at("isActive").contains(Json.Bool(true)),
          listed.status == Status.Ok,
          listed.body.contains("\"UAH\"")
        )
      },
      test("an admin retires ZWG and it leaves the default catalogue") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          c      <- member(routes, "alice")
          found  <- a.get("/api/admin/assets?q=ZWG")
          zwg     = byTicker(found, "ZWG")
          id      = text(zwg, "id").getOrElse("")
          retired = Json.Obj(
            "type"        -> Json.Str("Fiat"),
            "ticker"      -> Json.Str("ZWG"),
            "name"        -> zwg.get("name").getOrElse(Json.Null),
            "symbol"      -> zwg.get("symbol").getOrElse(Json.Null),
            "scale"       -> zwg.get("scale").getOrElse(Json.Null),
            "identifiers" -> Json.Arr(Json.Obj("key" -> Json.Str("iso4217"), "value" -> Json.Str("ZWG"))),
            "icon"        -> zwg.get("icon").getOrElse(Json.Null),
            "isActive"    -> Json.Bool(false)
          )
          put     <- a.put(s"/api/admin/assets/$id", retired.toJson)
          visible <- c.get(Fiat)
          read    <- c.get(s"/api/assets/$id")
        } yield assertTrue(
          put.status == Status.Ok,
          rows(visible).size == 154,
          !rows(visible).exists(text(_, "ticker").contains("ZWG")),
          read.status == Status.Ok,
          read.at("isActive").contains(Json.Bool(false))
        )
      },
      test("another global asset with iso4217 UAH is refused") {
        val duplicate =
          """{"type":"Fiat","ticker":"UAH2","name":"Hryvnia again","identifiers":[{"key":"iso4217","value":"UAH"}]}"""
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          r      <- a.post("/api/admin/assets", duplicate)
          count  <- TestSql.count("assets")
        } yield assertTrue(
          r.status == Status.Conflict,
          r.str("error").contains("AssetIdentifierTaken"),
          r.body.contains("iso4217"),
          r.body.contains("UAH"),
          count == 255
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
