package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.net.URLEncoder
import java.util.Base64

object AssetsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def items(r: TestResponse, field: String): List[String] = r.at("items") match {
    case Some(Json.Arr(xs)) => xs.toList.flatMap { case o: Json.Obj => o.get(field).collect { case Json.Str(s) => s }; case _ => None }
    case _                  => Nil
  }

  private def item(r: TestResponse, assetId: String): Option[Json.Obj] = r.at("items") match {
    case Some(Json.Arr(xs)) => xs.toList.collectFirst { case o: Json.Obj if o.get("id").contains(Json.Str(assetId)) => o }
    case _                  => None
  }

  private def tickers(r: TestResponse): List[String] = items(r, "ticker")

  private def violated(r: TestResponse): List[String] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o.get("field").collect { case Json.Str(f) => f }.getOrElse("") }
      case _            => Nil
    }

  private def body(
      ticker: String,
      name: String,
      tpe: String = "Fiat",
      symbol: Option[String] = None,
      scale: Option[Int] = None,
      identifiers: Iterable[(String, String)] = Nil,
      isActive: Option[Boolean] = None,
      icon: Option[String] = None
  ): String =
    Json
      .Obj(
        List[(String, Json)](
          "type"        -> Json.Str(tpe),
          "ticker"      -> Json.Str(ticker),
          "name"        -> Json.Str(name),
          "identifiers" -> Json.Arr(identifiers.toList.map((k, v) => Json.Obj("key" -> Json.Str(k), "value" -> Json.Str(v)))*)
        ) ++ symbol.map("symbol" -> Json.Str(_)) ++ scale.map(s => "scale" -> Json.Num(s)) ++
          isActive.map("isActive" -> Json.Bool(_)) ++ icon.map("icon" -> Json.Str(_))*
      )
      .toString

  private def enc(s: String): String = URLEncoder.encode(s, "UTF-8")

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

  private def global(c: TestApp.Caller, ticker: String, name: String, tpe: String = "Fiat", ids: Iterable[(String, String)] = Nil) =
    c.post("/api/admin/assets", body(ticker, name, tpe, identifiers = ids))

  private def fixture = TestApp.routes()

  private def png(n: Int): Array[Byte] =
    Array(0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a).map(_.toByte) ++ BigInt(n).toByteArray ++ Array.fill(16)(7.toByte)

  // Uploads a picture to `path` (`/api/icons` or `/api/admin/icons`) and returns the icon id.
  private def icon(c: TestApp.Caller, path: String, n: Int): Task[String] =
    c.post(
      path,
      s"""{"contentType":"image/png","content":"${Base64.getEncoder.encodeToString(png(n))}","purposes":["Assets"],"keywords":[]}"""
    ).map(id)

  def spec =
    (suite("Assets")(
      test("every invalid field is reported") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- c.post("/api/assets", body(" ", "x" * 65, scale = Some(19)))
          count  <- TestSql.count("assets")
        } yield assertTrue(
          r.status == Status.BadRequest,
          r.str("error").contains("ValidationFailed"),
          violated(r) == List("ticker", "name", "scale"),
          count == 0
        )
      },
      test("ticker case is kept") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- c.post("/api/assets", body("wstETH", "Wrapped staked ETH", tpe = "Crypto"))
        } yield assertTrue(r.status == Status.Created, r.str("ticker").contains("wstETH"))
      },
      test("invalid identifier key") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- c.post("/api/assets", body("X", "X", identifiers = Map("ISIN code" -> "1")))
          other  <- c.post("/api/assets", body("X", "X", tpe = "Shares"))
        } yield assertTrue(
          r.status == Status.BadRequest,
          violated(r) == List("identifiers[0].key"),
          violated(other) == List("type")
        )
      },
      test("errors name the identifier in the order sent") {
        val six = List("a" -> "1", "b" -> "2", "c" -> "3", "d" -> "4", "e" -> " ", "a" -> "6")
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          r       <- c.post("/api/assets", body("X", "X", identifiers = six))
          tooMany <- c.post("/api/assets", body("X", "X", identifiers = (0 to 10).map(i => s"k$i" -> "v")))
          count   <- TestSql.count("assets")
        } yield assertTrue(
          r.status == Status.BadRequest,
          violated(r) == List("identifiers[4].value", "identifiers[5].key"),
          r.at("details", "fields").exists(_.toString.contains("\"kind\":\"unique\"")),
          violated(tooMany) == List("identifiers"),
          count == 0
        )
      },
      test("global and own custom assets are listed together") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          _      <- global(a, "USD", "Долар США")
          _      <- global(a, "BTC", "Bitcoin", "Crypto")
          (w, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          _      <- w.post("/api/assets", body("FLAT", "Квартира", tpe = "RealEstate", scale = Some(0)))
          _      <- x.post("/api/assets", body("DACHA", "Дача", tpe = "RealEstate"))
          list   <- w.get("/api/assets")
        } yield assertTrue(tickers(list) == List("BTC", "FLAT", "USD"), list.at("next").contains(Json.Null), list.at("prev").contains(Json.Null))
      },
      test("retired assets are hidden by default") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          uah    <- global(a, "UAH", "Гривня")
          _      <- global(a, "USD", "Долар")
          _      <- a.put(s"/api/admin/assets/${id(uah)}", body("UAH", "Гривня", isActive = Some(false)))
          (w, _) <- member(routes, "alice")
          hidden <- w.get("/api/assets")
          shown  <- w.get("/api/assets?includeRetired=true")
          byId   <- w.get(s"/api/assets/${id(uah)}")
        } yield assertTrue(
          tickers(hidden) == List("USD"),
          tickers(shown) == List("UAH", "USD"),
          shown.body.contains("\"isActive\":false"),
          byId.status == Status.Ok
        )
      },
      test("search, type and scope filters") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          _      <- global(a, "USD", "Долар США")
          _      <- global(a, "EUR", "Euro")
          _      <- global(a, "BTC", "Bitcoin US", "Crypto")
          (w, _) <- member(routes, "alice")
          _      <- w.post("/api/assets", body("MYUS", "Мій актив"))
          r      <- w.get("/api/assets?q=US&type=Fiat&scope=Global")
          both   <- w.get("/api/assets?type=Fiat&type=Crypto&scope=Global")
          own    <- w.get("/api/assets?scope=Wallet")
          cyr    <- w.get(s"/api/assets?q=${enc("долар")}")
        } yield assertTrue(
          tickers(r) == List("USD"),
          tickers(both) == List("BTC", "EUR", "USD"),
          tickers(own) == List("MYUS"),
          tickers(cyr) == List("USD")
        )
      },
      test("search by identifier") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          _      <- global(a, "UA-BOND", "ОВДП", "Bond", List("isin" -> "UA4000227045"))
          _      <- global(a, "USD", "Долар")
          (w, _) <- member(routes, "alice")
          r      <- w.get("/api/assets?q=UA4000227045")
        } yield assertTrue(tickers(r) == List("UA-BOND"))
      },
      test("pages follow each other without gaps") {
        for {
          routes <- fixture
          _      <- TestSql.execute(
            """INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active)
              |SELECT g, 'Global', NULL, 'Other', 'T' || lpad(g::text, 3, '0'), 'Asset ' || g, true FROM generate_series(1, 120) g""".stripMargin
          )
          (w, _) <- member(routes, "alice")
          p1     <- w.get("/api/assets?limit=50")
          p2     <- w.get(s"/api/assets?limit=50&cursor=${enc(p1.str("next").get)}")
          p3     <- w.get(s"/api/assets?limit=50&cursor=${enc(p2.str("next").get)}")
          all = tickers(p1) ++ tickers(p2) ++ tickers(p3)
        } yield assertTrue(
          p1.at("prev").contains(Json.Null),
          p3.at("prev").exists(_ != Json.Null),
          tickers(p1).size == 50,
          tickers(p2).size == 50,
          tickers(p3).size == 20,
          p3.at("next").contains(Json.Null),
          all.distinct.size == 120,
          all == all.sorted
        )
      },
      test("paging back returns the same pages") {
        for {
          routes <- fixture
          _      <- TestSql.execute(
            """INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active)
              |SELECT g, 'Global', NULL, 'Other', 'T' || lpad(g::text, 3, '0'), 'Asset ' || g, true FROM generate_series(1, 120) g""".stripMargin
          )
          (w, _) <- member(routes, "alice")
          p1     <- w.get("/api/assets?limit=50")
          p2     <- w.get(s"/api/assets?limit=50&cursor=${enc(p1.str("next").get)}")
          p3     <- w.get(s"/api/assets?limit=50&cursor=${enc(p2.str("next").get)}")
          b2     <- w.get(s"/api/assets?limit=50&cursor=${enc(p3.str("prev").get)}")
          b1     <- w.get(s"/api/assets?limit=50&cursor=${enc(b2.str("prev").get)}")
        } yield assertTrue(
          items(b2, "id") == items(p2, "id"),
          items(b1, "id") == items(p1, "id"),
          b2.str("next") == p2.str("next"),
          b2.str("prev") == p2.str("prev"),
          b1.at("prev").contains(Json.Null),
          b1.str("next") == p1.str("next")
        )
      },
      test("search matches %, _, ! and \\ literally") {
        for {
          routes <- fixture
          _      <- TestSql.execute(
            """INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES
              |(1, 'Global', NULL, 'Fiat', 'A%B', 'one', true), (2, 'Global', NULL, 'Fiat', 'A_B', 'two', true),
              |(3, 'Global', NULL, 'Fiat', 'A!B', 'three', true), (4, 'Global', NULL, 'Fiat', 'AxB', 'four', true),
              |(5, 'Global', NULL, 'Fiat', 'AB', 'five', true), (6, 'Global', NULL, 'Fiat', 'A\B', 'six', true)""".stripMargin
          )
          (w, _) <- member(routes, "alice")
          pct    <- w.get(s"/api/assets?q=${enc("%")}")
          under  <- w.get(s"/api/assets?q=${enc("_")}")
          bang   <- w.get(s"/api/assets?q=${enc("!")}")
          mixed  <- w.get(s"/api/assets?q=${enc("a%b")}")
          slash  <- w.get(s"/api/assets?q=${enc("\\")}")
        } yield assertTrue(
          tickers(pct) == List("A%B"),
          tickers(under) == List("A_B"),
          tickers(bang) == List("A!B"),
          tickers(mixed) == List("A%B"),
          tickers(slash) == List("A\\B")
        )
      },
      test("paging back works together with a filter") {
        for {
          routes <- fixture
          _      <- TestSql.execute(
            """INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active)
              |SELECT g, 'Global', NULL, CASE WHEN g % 2 = 0 THEN 'Fiat' ELSE 'Crypto' END,
              |       'T' || lpad(g::text, 2, '0'), 'Asset ' || g, true FROM generate_series(1, 30) g""".stripMargin
          )
          (w, _) <- member(routes, "alice")
          q = "type=Fiat&q=asset&limit=6"
          p1 <- w.get(s"/api/assets?$q")
          p2 <- w.get(s"/api/assets?$q&cursor=${enc(p1.str("next").get)}")
          p3 <- w.get(s"/api/assets?$q&cursor=${enc(p2.str("next").get)}")
          b2 <- w.get(s"/api/assets?$q&cursor=${enc(p3.str("prev").get)}")
          b1 <- w.get(s"/api/assets?$q&cursor=${enc(b2.str("prev").get)}")
        } yield assertTrue(
          tickers(p3).size == 3,
          tickers(b2) == tickers(p2),
          tickers(b1) == tickers(p1),
          b1.at("prev").contains(Json.Null)
        )
      },
      test("equal tickers in mixed case page by id across the boundary") {
        for {
          routes <- fixture
          _      <- TestSql.execute(
            """INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active)
              |SELECT g, 'Global', NULL, CASE WHEN g % 2 = 0 THEN 'Fiat' ELSE 'Crypto' END,
              |       CASE WHEN g % 3 = 0 THEN 'usd' ELSE 'USD' END, 'Asset ' || g, true FROM generate_series(1, 25) g""".stripMargin
          )
          (w, _) <- member(routes, "alice")
          p1     <- w.get("/api/assets?limit=10")
          p2     <- w.get(s"/api/assets?limit=10&cursor=${enc(p1.str("next").get)}")
          p3     <- w.get(s"/api/assets?limit=10&cursor=${enc(p2.str("next").get)}")
          names = items(p1, "name") ++ items(p2, "name") ++ items(p3, "name")
        } yield assertTrue(
          tickers(p3).size == 5,
          p3.at("next").contains(Json.Null),
          names == (1 to 25).map(i => s"Asset $i").toList
        )
      },
      test("a filter and a cursor work together") {
        for {
          routes <- fixture
          _      <- TestSql.execute(
            """INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active)
              |SELECT g, 'Global', NULL, CASE WHEN g % 2 = 0 THEN 'Fiat' ELSE 'Crypto' END,
              |       'T' || lpad(g::text, 2, '0'), 'Asset ' || g, true FROM generate_series(1, 30) g""".stripMargin
          )
          (w, _) <- member(routes, "alice")
          p1     <- w.get("/api/assets?type=Fiat&scope=Global&q=asset&limit=6")
          p2     <- w.get(s"/api/assets?type=Fiat&scope=Global&q=asset&limit=6&cursor=${enc(p1.str("next").get)}")
          p3     <- w.get(s"/api/assets?type=Fiat&scope=Global&q=asset&limit=6&cursor=${enc(p2.str("next").get)}")
          all = tickers(p1) ++ tickers(p2) ++ tickers(p3)
        } yield assertTrue(
          tickers(p1).size == 6,
          tickers(p3).size == 3,
          p3.at("next").contains(Json.Null),
          all == (1 to 30).filter(_ % 2 == 0).map(i => f"T$i%02d").toList
        )
      },
      test("malformed cursor and limit out of range") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          cursor <- w.get("/api/assets?cursor=%%%")
          zero   <- w.get("/api/assets?limit=0")
          big    <- w.get("/api/assets?limit=201")
        } yield assertTrue(
          cursor.status == Status.BadRequest,
          cursor.str("error").contains("ValidationFailed"),
          violated(cursor) == List("cursor"),
          violated(zero) == List("limit"),
          violated(big) == List("limit")
        )
      },
      test("another wallet's custom asset is not found") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          dacha  <- x.post("/api/assets", body("DACHA", "Дача"))
          r      <- w.get(s"/api/assets/${id(dacha)}")
          mine   <- x.get(s"/api/assets/${id(dacha)}")
        } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("AssetNotFound"), mine.status == Status.Ok)
      },
      test("browsing needs a wallet") {
        for {
          routes <- fixture
          c      <- TestApp.caller(routes)
          _      <- c.register("alice")
          r      <- c.get("/api/assets")
        } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("WalletContextRequired"))
      },
      test("member creates, edits, retires and reactivates a custom asset") {
        for {
          routes  <- fixture
          (w, _)  <- member(routes, "alice")
          created <- w.post("/api/assets", body("FLAT-KYIV", "Квартира на Подолі", tpe = "RealEstate", scale = Some(0)))
          renamed <- w.put(s"/api/assets/${id(created)}", body("FLAT-KYIV", "Квартира", tpe = "RealEstate", scale = Some(0), isActive = Some(false)))
          listed  <- w.get("/api/assets")
          back    <- w.put(s"/api/assets/${id(created)}", body("FLAT-KYIV", "Квартира", tpe = "RealEstate", isActive = Some(true)))
          again   <- w.get("/api/assets")
        } yield assertTrue(
          created.status == Status.Created,
          created.str("scope").contains("Wallet"),
          created.at("isActive").contains(Json.Bool(true)),
          created.at("identifiers").contains(Json.Obj()),
          !created.body.contains("wallet"),
          renamed.status == Status.Ok,
          renamed.str("name").contains("Квартира"),
          renamed.at("isActive").contains(Json.Bool(false)),
          tickers(listed).isEmpty,
          back.at("isActive").contains(Json.Bool(true)),
          back.at("scale").contains(Json.Null),
          tickers(again) == List("FLAT-KYIV")
        )
      },
      test("global asset cannot be edited as a member") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          usd    <- global(a, "USD", "Долар")
          (w, _) <- member(routes, "alice")
          r      <- w.put(s"/api/assets/${id(usd)}", body("USD", "Hacked", isActive = Some(true)))
          after  <- w.get(s"/api/assets/${id(usd)}")
        } yield assertTrue(
          r.status == Status.Forbidden,
          r.str("error").contains("GlobalAssetReadOnly"),
          after.str("name").contains("Долар")
        )
      },
      test("another wallet's custom asset cannot be edited") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          dacha  <- x.post("/api/assets", body("DACHA", "Дача"))
          r      <- w.put(s"/api/assets/${id(dacha)}", body("DACHA", "Hacked", isActive = Some(true)))
          after  <- x.get(s"/api/assets/${id(dacha)}")
        } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("AssetNotFound"), after.str("name").contains("Дача"))
      },
      test("admin lists global assets without a wallet") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          _      <- global(a, "USD", "Долар")
          uah    <- global(a, "UAH", "Гривня")
          _      <- a.put(s"/api/admin/assets/${id(uah)}", body("UAH", "Гривня", isActive = Some(false)))
          (w, _) <- member(routes, "alice")
          _      <- w.post("/api/assets", body("FLAT", "Квартира"))
          r      <- a.get("/api/admin/assets")
          active <- a.get("/api/admin/assets?includeRetired=false")
        } yield assertTrue(tickers(r) == List("UAH", "USD"), tickers(active) == List("USD"))
      },
      test("admin creates and retires a global asset") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          uah    <- a.post(
            "/api/admin/assets",
            body("UAH", "Українська гривня", symbol = Some("₴"), scale = Some(2), identifiers = List("iso4217" -> "UAH"))
          )
          (w, _)  <- member(routes, "alice")
          visible <- w.get("/api/assets")
          retired <- a.put(s"/api/admin/assets/${id(uah)}", body("UAH", "Українська гривня", isActive = Some(false)))
          hidden  <- w.get("/api/assets")
          byId    <- w.get(s"/api/assets/${id(uah)}")
        } yield assertTrue(
          uah.status == Status.Created,
          uah.str("scope").contains("Global"),
          uah.str("symbol").contains("₴"),
          tickers(visible) == List("UAH"),
          retired.status == Status.Ok,
          tickers(hidden).isEmpty,
          byId.status == Status.Ok
        )
      },
      test("identifier is unique among global assets") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          uah    <- global(a, "UAH", "Гривня", ids = List("iso4217" -> "UAH"))
          _      <- a.put(s"/api/admin/assets/${id(uah)}", body("UAH", "Гривня", identifiers = List("iso4217" -> "UAH"), isActive = Some(false)))
          other  <- global(a, "USD", "Долар")
          dup    <- global(a, "UAH2", "Копія", ids = List("iso4217" -> "UAH"))
          upd    <- a.put(s"/api/admin/assets/${id(other)}", body("USD", "Долар", identifiers = List("iso4217" -> "UAH"), isActive = Some(true)))
          same   <- a.put(s"/api/admin/assets/${id(uah)}", body("UAH", "Гривня 2", identifiers = List("iso4217" -> "UAH"), isActive = Some(true)))
          count  <- TestSql.count("assets")
        } yield assertTrue(
          dup.status == Status.Conflict,
          dup.str("error").contains("AssetIdentifierTaken"),
          dup.str("details", "key").contains("iso4217"),
          dup.str("details", "value").contains("UAH"),
          upd.status == Status.Conflict,
          same.status == Status.Ok,
          count == 2
        )
      },
      test("the type of a global asset is fixed, other fields stay editable") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          usd    <- global(a, "USD", "Долар", ids = List("iso4217" -> "USD"))
          locked <-
            a.put(s"/api/admin/assets/${id(usd)}", body("USD", "Інша назва", "Stock", identifiers = List("iso4217" -> "USD"), isActive = Some(true)))
          unchanged <- a.get("/api/admin/assets")
          same <- a.put(s"/api/admin/assets/${id(usd)}", body("USD", "Долар США", identifiers = List("iso4217" -> "USD"), isActive = Some(false)))
        } yield assertTrue(
          locked.status == Status.Conflict,
          locked.str("error").contains("AssetTypeLocked"),
          item(unchanged, id(usd)).flatMap(_.get("type")).contains(Json.Str("Fiat")),
          item(unchanged, id(usd)).flatMap(_.get("name")).contains(Json.Str("Долар")),
          item(unchanged, id(usd)).flatMap(_.get("isActive")).contains(Json.Bool(true)),
          same.status == Status.Ok,
          same.str("type").contains("Fiat"),
          same.str("name").contains("Долар США")
        )
      },
      test("custom assets may repeat an identifier") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          _      <- global(a, "UAH", "Гривня", ids = List("iso4217" -> "UAH"))
          (w, _) <- member(routes, "alice")
          r      <- w.post("/api/assets", body("MYUAH", "Моя гривня", identifiers = List("iso4217" -> "UAH")))
        } yield assertTrue(r.status == Status.Created)
      },
      test("admin endpoints cannot touch custom assets") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          (w, _) <- member(routes, "alice")
          flat   <- w.post("/api/assets", body("FLAT", "Квартира"))
          r      <- a.put(s"/api/admin/assets/${id(flat)}", body("FLAT", "Hacked", isActive = Some(true)))
          after  <- w.get(s"/api/assets/${id(flat)}")
        } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("AssetNotFound"), after.str("name").contains("Квартира"))
      },
      test("non-admin is refused") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          r      <- w.post("/api/admin/assets", body("UAH", "Гривня"))
          list   <- w.get("/api/admin/assets")
          none   <- TestApp.caller(routes).flatMap(_.get("/api/admin/assets"))
          count  <- TestSql.count("assets")
        } yield assertTrue(
          r.status == Status.Forbidden,
          r.str("error").contains("AdminRequired"),
          list.str("error").contains("AdminRequired"),
          none.status == Status.Unauthorized,
          none.str("error").contains("NoToken"),
          count == 0
        )
      },
      test("role set in the database applies at once, and revoking it too") {
        for {
          routes  <- fixture
          c       <- TestApp.caller(routes)
          _       <- c.register("john")
          before  <- c.get("/api/admin/assets")
          _       <- TestSql.execute("UPDATE users SET role = 'Admin' WHERE username = 'john'")
          during  <- c.get("/api/admin/assets")
          session <- c.get("/api/auth/session")
          _       <- TestSql.execute("UPDATE users SET role = 'User' WHERE username = 'john'")
          after   <- c.get("/api/admin/assets")
        } yield assertTrue(
          before.str("error").contains("AdminRequired"),
          during.status == Status.Ok,
          session.str("user", "role").contains("Admin"),
          after.str("error").contains("AdminRequired")
        )
      },
      test("new users are not admins") {
        for {
          routes  <- fixture
          c       <- TestApp.caller(routes)
          r       <- c.register("john")
          session <- c.get("/api/auth/session")
          stored  <- TestSql.strings("SELECT role FROM users")
        } yield assertTrue(r.str("user", "role").contains("User"), session.str("user", "role").contains("User"), stored == List("User"))
      },
      test("fresh deployment has an empty catalogue") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          r      <- w.get("/api/assets")
        } yield assertTrue(r.status == Status.Ok, r.body.contains("\"items\":[]"), tickers(r).isEmpty)
      },
      test("other wallets' custom assets are invisible to SQL") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          _       <- global(a, "USD", "Долар")
          (w, ww) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          _       <- w.post("/api/assets", body("FLAT", "Квартира"))
          _       <- x.post("/api/assets", body("DACHA", "Дача"))
          inW     <- TestSql.asApp(Map("app.wallet_id" -> ww))("SELECT ticker FROM assets ORDER BY ticker")
          nobody  <- TestSql.asApp(Map.empty)("SELECT ticker FROM assets ORDER BY ticker")
        } yield assertTrue(inW == List("FLAT", "USD"), nobody == List("USD"))
      },
      test("a wallet transaction cannot write global rows") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          usd     <- global(a, "USD", "Долар")
          (_, ww) <- member(routes, "alice")
          insert  <- TestSql
            .asApp(Map("app.wallet_id" -> ww))(
              "INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES (1, 'Global', NULL, 'Fiat', 'X', 'X', true) RETURNING id::text"
            )
            .either
          update <- TestSql
            .asApp(Map("app.wallet_id" -> ww))(s"UPDATE assets SET name = 'Hacked' WHERE id = ${id(usd)} RETURNING id::text")
          name <- TestSql.strings(s"SELECT name FROM assets WHERE id = ${id(usd)}")
        } yield assertTrue(insert.isLeft, update.isEmpty, name == List("Долар"))
      },
      test("a wallet transaction cannot write another wallet's rows") {
        for {
          routes  <- fixture
          (_, ww) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          theirs  <- x.post("/api/assets", body("DACHA", "Дача"))
          insert  <- TestSql
            .asApp(Map("app.wallet_id" -> ww))(
              s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES (1, 'Wallet', $xw, 'Fiat', 'X', 'X', true) RETURNING id::text"
            )
            .either
          update <- TestSql.asApp(Map("app.wallet_id" -> ww))(s"UPDATE assets SET name = 'Hacked' WHERE id = ${id(theirs)} RETURNING id::text")
          name   <- TestSql.strings(s"SELECT name FROM assets WHERE id = ${id(theirs)}")
        } yield assertTrue(insert.isLeft, update.isEmpty, name == List("Дача"))
      },
      test("rows of other scopes cannot be deleted") {
        for {
          routes   <- fixture
          a        <- admin(routes, "root")
          usd      <- global(a, "USD", "Долар")
          (w, ww)  <- member(routes, "alice")
          (x, _)   <- member(routes, "bob")
          _        <- w.post("/api/assets", body("FLAT", "Квартира"))
          dacha    <- x.post("/api/assets", body("DACHA", "Дача"))
          inWallet <- TestSql.asApp(Map("app.wallet_id" -> ww))(
            s"WITH d AS (DELETE FROM assets WHERE id IN (${id(usd)}, ${id(dacha)}) RETURNING id) SELECT count(*)::text FROM d"
          )
          nobody <- TestSql.asApp(Map.empty)(
            s"WITH d AS (DELETE FROM assets WHERE id = ${id(dacha)} RETURNING id) SELECT count(*)::text FROM d"
          )
          left <- TestSql.count("assets")
        } yield assertTrue(inWallet == List("0"), nobody == List("0"), left == 3)
      },
      test("a transaction without a wallet writes only global rows") {
        val global =
          "INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES (1, 'Global', NULL, 'Fiat', 'X', 'X', true) RETURNING id::text"
        for {
          routes  <- fixture
          (_, ww) <- member(routes, "alice")
          globalR <- TestSql.asApp(Map.empty)(global).either
          walletR <- TestSql
            .asApp(Map.empty)(
              s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES (2, 'Wallet', $ww, 'Fiat', 'Y', 'Y', true) RETURNING id::text"
            )
            .either
        } yield assertTrue(globalR == Right(List("1")), walletR.isLeft)
      },
      test("an icon is set, replaced and cleared on a custom asset") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          first   <- icon(c, "/api/icons", 1)
          second  <- icon(c, "/api/icons", 2)
          created <- c.post("/api/assets", body("FLAT", "Квартира", icon = Some(first)))
          read    <- c.get(s"/api/assets/${id(created)}")
          swapped <- c.put(s"/api/assets/${id(created)}", body("FLAT", "Квартира", isActive = Some(true), icon = Some(second)))
          cleared <- c.put(s"/api/assets/${id(created)}", body("FLAT", "Квартира", isActive = Some(true)))
          after   <- c.get(s"/api/assets/${id(created)}")
          stored  <- TestSql.strings(s"SELECT coalesce(icon_id, 'none') FROM assets WHERE id = ${id(created)}")
        } yield assertTrue(
          created.status == Status.Created,
          created.str("icon").contains(first),
          read.str("icon").contains(first),
          swapped.str("icon").contains(second),
          cleared.at("icon").contains(Json.Null),
          after.at("icon").contains(Json.Null),
          stored == List("none")
        )
      },
      test("a custom asset takes a global icon and its wallet's icon, not another wallet's") {
        for {
          routes   <- fixture
          a        <- admin(routes, "root")
          global   <- icon(a, "/api/admin/icons", 1)
          (c, _)   <- member(routes, "alice")
          (x, _)   <- member(routes, "bob")
          mine     <- icon(c, "/api/icons", 2)
          theirs   <- icon(x, "/api/icons", 3)
          viaGlob  <- c.post("/api/assets", body("A", "A", icon = Some(global)))
          viaOwn   <- c.post("/api/assets", body("B", "B", icon = Some(mine)))
          foreign  <- c.post("/api/assets", body("C", "C", icon = Some(theirs)))
          ok       <- c.post("/api/assets", body("D", "D"))
          foreignU <- c.put(s"/api/assets/${id(ok)}", body("D", "D", isActive = Some(true), icon = Some(theirs)))
          count    <- TestSql.count("assets")
        } yield assertTrue(
          viaGlob.status == Status.Created,
          viaOwn.status == Status.Created,
          foreign.status == Status.NotFound,
          foreign.str("error").contains("IconNotFound"),
          foreignU.status == Status.NotFound,
          foreignU.str("error").contains("IconNotFound"),
          count == 3
        )
      },
      test("a global asset takes only a global icon") {
        for {
          routes   <- fixture
          a        <- admin(routes, "root")
          global   <- icon(a, "/api/admin/icons", 1)
          (c, _)   <- member(routes, "alice")
          walletIc <- icon(c, "/api/icons", 2)
          ok       <- a.post("/api/admin/assets", body("USD", "Долар", icon = Some(global)))
          bad      <- a.post("/api/admin/assets", body("EUR", "Євро", icon = Some(walletIc)))
          plain    <- a.post("/api/admin/assets", body("GBP", "Фунт"))
          badPut   <- a.put(s"/api/admin/assets/${id(plain)}", body("GBP", "Фунт", isActive = Some(true), icon = Some(walletIc)))
          swapped  <- a.put(s"/api/admin/assets/${id(plain)}", body("GBP", "Фунт", isActive = Some(true), icon = Some(global)))
          cleared  <- a.put(s"/api/admin/assets/${id(ok)}", body("USD", "Долар", isActive = Some(true)))
          listed   <- c.get("/api/assets")
          count    <- TestSql.count("assets")
        } yield assertTrue(
          ok.status == Status.Created,
          ok.str("icon").contains(global),
          bad.status == Status.NotFound,
          bad.str("error").contains("IconNotFound"),
          badPut.status == Status.NotFound,
          swapped.str("icon").contains(global),
          cleared.at("icon").contains(Json.Null),
          items(listed, "icon").contains(global),
          count == 2
        )
      },
      test("a malformed icon is a validation error") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- c.post("/api/assets", body("X", "X", icon = Some("bank")))
        } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("icon"))
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
