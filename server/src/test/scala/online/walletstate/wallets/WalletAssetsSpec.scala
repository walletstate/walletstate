package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object WalletAssetsSpec extends ZIOSpecDefault {

  private val Hash = "a" * 64

  private val Own = "wallet_assets_asset_id_asset_owner_id_fkey"

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(r: TestResponse): List[Json.Obj] = r.json match {
    case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
    case _            => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def tickerOf(o: Json.Obj): String = o.get("asset").collect { case a: Json.Obj => field(a, "ticker").getOrElse("") }.getOrElse("")

  // The tickers of the wallet assets of one folder (None: top level) in list order.
  private def tickersIn(r: TestResponse, folder: Option[String]): List[String] =
    objects(r).filter(o => field(o, "folder") == folder).map(tickerOf)

  private def idxsIn(r: TestResponse, folder: Option[String]): List[Int] =
    objects(r).filter(o => field(o, "folder") == folder).flatMap(_.get("idx").collect { case Json.Num(n) => n.intValue })

  private def violated(r: TestResponse): List[String] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => field(o, "field").getOrElse("") }
      case _            => Nil
    }

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def fixture = TestApp.routes()

  private def global(n: Long, ticker: String, active: Boolean = true): Task[String] =
    TestSql
      .execute(
        s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES ($n, 'Global', NULL, 'Fiat', '$ticker', '$ticker', $active)"
      )
      .as(n.toString)

  private def custom(c: TestApp.Caller, ticker: String) =
    c.post("/api/assets", s"""{"type":"Fiat","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def folder(c: TestApp.Caller, name: String, kind: String = "Assets") =
    c.post("/api/folders", s"""{"kind":"$kind","name":"$name"}""")

  private def enable(c: TestApp.Caller, asset: String) = c.post("/api/wallet-assets", s"""{"asset":"$asset"}""")

  private def list(c: TestApp.Caller) = c.get("/api/wallet-assets")

  private def quoted(s: Option[String]): String = s.fold("null")(v => s"\"$v\"")

  private def update(c: TestApp.Caller, asset: String, folder: Option[String] = None, name: Option[String] = None, icon: Option[String] = None) =
    c.put(s"/api/wallet-assets/$asset", s"""{"folder":${quoted(folder)},"displayName":${quoted(name)},"icon":${quoted(icon)}}""")

  private def move(c: TestApp.Caller, asset: String, to: Option[String], index: Int) =
    c.post(s"/api/wallet-assets/$asset/move", s"""{"folder":${quoted(to)},"index":$index}""")

  private def disable(c: TestApp.Caller, asset: String) = c.post(s"/api/wallet-assets/$asset/disable")

  private def display(c: TestApp.Caller, asset: Option[String]) =
    c.setDisplayAsset(asset)

  private def account(c: TestApp.Caller, name: String, assets: List[String]) =
    c.post("/api/accounts", s"""{"type":"Asset","name":"$name","supportedAssets":${assets.map(a => s"\"$a\"").mkString("[", ",", "]")},"tags":[]}""")

  def spec =
    (suite("Wallet assets")(
      test("invalid fields are reported together; the display name is trimmed") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          uah    <- global(9001, "UAH")
          _      <- enable(c, uah)
          _      <- TestSql.execute(
            s"INSERT INTO icons (wallet_id, id, content_type, content, created_at) VALUES (NULL, '$Hash', 'image/png', '\\x01', now())"
          )
          bad   <- update(c, uah, name = Some("x" * 65), icon = Some("abc"))
          blank <- update(c, uah, name = Some("  "))
          index <- move(c, uah, None, -1)
          ok    <- update(c, uah, name = Some("  Гривня  "), icon = Some(Hash))
          after <- list(c)
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad) == List("displayName", "icon"),
          violated(blank) == List("displayName"),
          violated(index) == List("index"),
          ok.str("displayName").contains("Гривня"),
          ok.str("icon").contains(Hash),
          objects(after).flatMap(field(_, "displayName")) == List("Гривня")
        )
      },
      test("only the wallet's assets are listed, disabled and retired in the catalogue included, in order") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          uah    <- global(9001, "UAH")
          usd    <- global(9002, "USD")
          btc    <- global(9003, "BTC")
          eur    <- global(9004, "EUR")
          _      <- enable(c, uah)
          _      <- enable(c, usd)
          _      <- enable(c, btc)
          _      <- disable(c, btc)
          _      <- enable(x, eur)
          _      <- TestSql.execute("UPDATE assets SET is_active = false WHERE id = 9001")
          r      <- list(c)
          theirs <- list(x)
        } yield assertTrue(
          r.status == Status.Ok,
          tickersIn(r, None) == List("UAH", "USD", "BTC"),
          idxsIn(r, None) == List(0, 1, 2),
          objects(r).map(_.get("isActive")) == List(Some(Json.Bool(true)), Some(Json.Bool(true)), Some(Json.Bool(false))),
          objects(r).head.get("asset").collect { case a: Json.Obj => a.get("isActive") }.flatten.contains(Json.Bool(false)),
          !r.body.contains("walletId"),
          tickersIn(theirs, None) == List("EUR")
        )
      },
      test("enabling places an asset last, re-enabling restores its settings, enabling twice is a no-op") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          uah    <- global(9001, "UAH")
          usd    <- global(9002, "USD")
          fold   <- folder(c, "Валюти")
          first  <- enable(c, uah)
          second <- enable(c, usd)
          _      <- update(c, usd, Some(id(fold)), Some("Долар"))
          _      <- disable(c, usd)
          back   <- enable(c, usd)
          again  <- enable(c, usd)
          once   <- enable(c, uah)
          count  <- TestSql.count("wallet_assets")
        } yield assertTrue(
          first.status == Status.Ok,
          first.at("idx").contains(Json.Num(0)),
          first.at("isActive").contains(Json.Bool(true)),
          first.at("displayName").forall(_ == Json.Null),
          second.at("idx").contains(Json.Num(1)),
          back.status == Status.Ok,
          back.at("isActive").contains(Json.Bool(true)),
          back.str("folder").contains(id(fold)),
          back.str("displayName").contains("Долар"),
          back.at("idx").contains(Json.Num(0)),
          again.status == Status.Ok,
          again.body == back.body,
          once.status == Status.Ok,
          once.at("idx").contains(Json.Num(0)),
          count == 2
        )
      },
      test("retired or foreign assets cannot be enabled; an enabled one stays when it is retired") {
        for {
          routes   <- fixture
          (c, w)   <- member(routes, "alice")
          (x, _)   <- member(routes, "bob")
          old      <- global(9001, "OLD", active = false)
          uah      <- global(9002, "UAH")
          theirs   <- custom(x, "XXX")
          _        <- enable(c, uah)
          _        <- TestSql.execute("UPDATE assets SET is_active = false WHERE id = 9002")
          retired  <- enable(c, old)
          foreign  <- enable(c, id(theirs))
          unknown  <- enable(c, "12345")
          kept     <- enable(c, uah)
          _        <- disable(c, uah)
          reenable <- enable(c, uah)
          count    <- TestSql.count(s"wallet_assets WHERE wallet_id = $w")
        } yield assertTrue(
          retired.status == Status.NotFound,
          retired.str("error").contains("AssetNotFound"),
          foreign.str("error").contains("AssetNotFound"),
          unknown.str("error").contains("AssetNotFound"),
          kept.status == Status.Ok,
          reenable.status == Status.NotFound,
          reenable.str("error").contains("AssetNotFound"),
          count == 1
        )
      },
      test("the wallet asset limit counts disabled assets and applies to custom assets too") {
        for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          extra  <- global(9999, "EXTRA")
          _      <- TestSql.execute(
            s"""INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active)
               |SELECT 10000 + n, 'Global', NULL, 'Fiat', 'T' || n, 'T' || n, true FROM generate_series(1, 500) AS n""".stripMargin
          )
          _ <- TestSql.execute(
            s"""INSERT INTO wallet_assets (wallet_id, asset_id, asset_scope, idx, is_active)
               |SELECT $w, 10000 + n, 'Global', n - 1, n % 2 = 0 FROM generate_series(1, 500) AS n""".stripMargin
          )
          refused <- enable(c, extra)
          created <- custom(c, "MINE")
          assets  <- TestSql.count("assets WHERE wallet_id IS NOT NULL")
          again   <- enable(c, "10001")
        } yield assertTrue(
          refused.status == Status.Conflict,
          refused.str("error").contains("WalletAssetLimitReached"),
          created.status == Status.Conflict,
          created.str("error").contains("WalletAssetLimitReached"),
          assets == 0,
          again.status == Status.Ok
        )
      },
      test("update with a folder change appends to the new folder and renumbers the old one") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          crypto <- folder(c, "Крипта")
          a      <- global(9001, "AAA")
          b      <- global(9002, "BBB")
          d      <- global(9003, "DDD")
          eth    <- global(9004, "ETH")
          _      <- ZIO.foreachDiscard(List(a, b, d, eth))(enable(c, _))
          _      <- update(c, eth, Some(id(crypto)))
          r      <- update(c, a, Some(id(crypto)), Some("Біткоїн"))
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("idx").contains(Json.Num(1)),
          r.str("displayName").contains("Біткоїн"),
          tickersIn(after, Some(id(crypto))) == List("ETH", "AAA"),
          tickersIn(after, None) == List("BBB", "DDD"),
          idxsIn(after, None) == List(0, 1)
        )
      },
      test("a folder of another kind or wallet is refused") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          uah    <- global(9001, "UAH")
          _      <- enable(c, uah)
          banks  <- folder(c, "Банки", "Accounts")
          theirs <- folder(x, "Чуже")
          wrong  <- update(c, uah, Some(id(banks)))
          alien  <- update(c, uah, Some(id(theirs)))
          mv     <- move(c, uah, Some(id(banks)), 0)
          after  <- list(c)
        } yield assertTrue(
          wrong.status == Status.NotFound,
          wrong.str("error").contains("WalletAssetFolderNotFound"),
          alien.str("error").contains("WalletAssetFolderNotFound"),
          mv.str("error").contains("WalletAssetFolderNotFound"),
          tickersIn(after, None) == List("UAH")
        )
      },
      test("an asset the wallet never enabled is not found by every operation") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          uah    <- global(9001, "UAH")
          _      <- enable(x, uah)
          up     <- update(c, uah, name = Some("x"))
          mv     <- move(c, uah, None, 0)
          dis    <- disable(c, uah)
          unk    <- disable(c, "12345")
        } yield assertTrue(
          up.status == Status.NotFound,
          up.str("error").contains("WalletAssetNotFound"),
          mv.str("error").contains("WalletAssetNotFound"),
          dis.str("error").contains("WalletAssetNotFound"),
          unk.str("error").contains("WalletAssetNotFound"),
          up.at("details", "asset").contains(Json.Str(uah))
        )
      },
      test("reorder within a folder, move to the top level past the end") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          fx     <- folder(c, "Валюти")
          uah    <- global(9001, "UAH")
          usd    <- global(9002, "USD")
          eur    <- global(9003, "EUR")
          _      <- ZIO.foreachDiscard(List(uah, usd, eur))(a => enable(c, a) *> update(c, a, Some(id(fx))))
          first  <- move(c, eur, Some(id(fx)), 0)
          afterA <- list(c)
          last   <- move(c, usd, None, 99)
          afterB <- list(c)
        } yield assertTrue(
          first.status == Status.Ok,
          first.at("idx").contains(Json.Num(0)),
          tickersIn(afterA, Some(id(fx))) == List("EUR", "UAH", "USD"),
          idxsIn(afterA, Some(id(fx))) == List(0, 1, 2),
          last.at("idx").contains(Json.Num(0)),
          tickersIn(afterB, None) == List("USD"),
          tickersIn(afterB, Some(id(fx))) == List("EUR", "UAH"),
          idxsIn(afterB, Some(id(fx))) == List(0, 1)
        )
      },
      test("disabling keeps the folder, position and account references") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          fx     <- folder(c, "Валюти")
          uah    <- global(9001, "UAH")
          usd    <- global(9002, "USD")
          _      <- enable(c, uah)
          _      <- enable(c, usd)
          _      <- move(c, usd, Some(id(fx)), 0)
          acc    <- account(c, "Mono Black", List(uah, usd))
          r      <- disable(c, usd)
          twice  <- disable(c, usd)
          after  <- list(c)
          accs   <- c.get("/api/accounts")
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("isActive").contains(Json.Bool(false)),
          r.str("folder").contains(id(fx)),
          twice.status == Status.Ok,
          tickersIn(after, Some(id(fx))) == List("USD"),
          acc.status == Status.Created,
          objects(accs).find(field(_, "name").contains("Mono Black")).flatMap(_.get("supportedAssets")).contains(Json.Arr(
            Json.Str(uah),
            Json.Str(usd)
          ))
        )
      },
      test("the reporting currency cannot be disabled until another one is picked") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          uah     <- global(9001, "UAH")
          usd     <- global(9002, "USD")
          _       <- enable(c, uah)
          _       <- enable(c, usd)
          _       <- display(c, Some(uah))
          refused <- disable(c, uah)
          _       <- display(c, Some(usd))
          ok      <- disable(c, uah)
          cleared <- display(c, None)
          okUsd   <- disable(c, usd)
        } yield assertTrue(
          refused.status == Status.Conflict,
          refused.str("error").contains("DisplayAssetCannotBeDisabled"),
          ok.status == Status.Ok,
          cleared.at("displayAsset").forall(_ == Json.Null),
          okUsd.at("isActive").contains(Json.Bool(false))
        )
      },
      test("member sets and clears the reporting currency; the wallet carries it") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          before <- c.get("/api/wallets/current")
          uah    <- global(9001, "UAH")
          _      <- enable(c, uah)
          set    <- display(c, Some(uah))
          now    <- c.get("/api/wallets/current")
          clear  <- display(c, None)
        } yield assertTrue(
          before.at("displayAsset").forall(_ == Json.Null),
          set.status == Status.Ok,
          set.str("displayAsset").contains(uah),
          now.str("displayAsset").contains(uah),
          clear.status == Status.Ok,
          clear.at("displayAsset").forall(_ == Json.Null)
        )
      },
      test("a disabled, not enabled or retired asset is refused as the reporting currency") {
        for {
          routes   <- fixture
          (c, _)   <- member(routes, "alice")
          uah      <- global(9001, "UAH")
          usd      <- global(9002, "USD")
          eur      <- global(9003, "EUR")
          _        <- enable(c, uah)
          _        <- enable(c, usd)
          _        <- disable(c, usd)
          _        <- enable(c, eur)
          _        <- TestSql.execute("UPDATE assets SET is_active = false WHERE id = 9003")
          disabled <- display(c, Some(usd))
          missing  <- display(c, Some("12345"))
          retired  <- display(c, Some(eur))
          now      <- c.get("/api/wallets/current")
        } yield assertTrue(
          disabled.status == Status.Conflict,
          disabled.str("error").contains("DisplayAssetNotEnabled"),
          missing.str("error").contains("DisplayAssetNotEnabled"),
          retired.str("error").contains("DisplayAssetNotEnabled"),
          now.at("displayAsset").forall(_ == Json.Null),
          uah.nonEmpty
        )
      },
      test("a custom asset is enabled on creation and stays enabled when retired") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          uah    <- global(9001, "UAH")
          _      <- enable(c, uah)
          flat   <- custom(c, "FLAT")
          before <- list(c)
          _      <- c.put(
            s"/api/assets/${id(flat)}",
            """{"type":"Fiat","ticker":"FLAT","name":"FLAT","identifiers":[],"isActive":false}"""
          )
          after <- list(c)
        } yield assertTrue(
          flat.status == Status.Created,
          tickersIn(before, None) == List("UAH", "FLAT"),
          idxsIn(before, None) == List(0, 1),
          tickersIn(after, None) == List("UAH", "FLAT"),
          objects(after).last.get("isActive").contains(Json.Bool(true)),
          objects(after).last.get("asset").collect { case a: Json.Obj => a.get("isActive") }.flatten.contains(Json.Bool(false))
        )
      },
      test("a folder holding only a disabled wallet asset cannot be deleted") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          crypto <- folder(c, "Крипта")
          btc    <- global(9001, "BTC")
          _      <- enable(c, btc)
          _      <- move(c, btc, Some(id(crypto)), 0)
          _      <- disable(c, btc)
          r      <- c.delete(s"/api/folders/${id(crypto)}")
          count  <- TestSql.count("folders")
        } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("FolderNotEmpty"), count == 1)
      },
      test("concurrent folder delete and wallet asset move leave no orphan") {
        val round = for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          dir    <- folder(c, "Папка")
          uah    <- global(9001, "UAH")
          _      <- enable(c, uah)
          both   <- TestSql.holdingTreeLock(w, "Assets")(
            for {
              del <- c.delete(s"/api/folders/${id(dir)}").fork
              mv  <- move(c, uah, Some(id(dir)), 0).fork
              _   <- Live.live(ZIO.sleep(300.millis))
            } yield (del, mv)
          ).flatMap((del, mv) => del.zip(mv).join)
          orphan <- TestSql.strings(
            "SELECT count(*)::text FROM wallet_assets a WHERE folder_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM folders f WHERE f.id = a.folder_id)"
          )
        } yield (both, orphan)
        ZIO.foreach(1 to 3)(_ => round.tap(_ => TestPostgres.reset.orDie)).map { rounds =>
          assertTrue(rounds.forall { case ((del, mv), orphan) =>
            orphan == List("0") && (
              (del.status == Status.NoContent && mv.str("error").contains("WalletAssetFolderNotFound")) ||
                (mv.status == Status.Ok && del.str("error").contains("FolderNotEmpty"))
            )
          })
        }
      },
      test("concurrent disable and move keep the positions and the disabled state") {
        for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          dir    <- folder(c, "Папка")
          a      <- global(9001, "AAA")
          b      <- global(9002, "BBB")
          d      <- global(9003, "CCC")
          _      <- ZIO.foreachDiscard(List(a, b, d))(enable(c, _))
          _      <- TestSql.holdingTreeLock(w, "Assets")(
            for {
              mv  <- move(c, b, Some(id(dir)), 0).fork
              dis <- disable(c, b).fork
              _   <- Live.live(ZIO.sleep(300.millis))
            } yield (mv, dis)
          ).flatMap((mv, dis) => mv.zip(dis).join)
          rows <- TestSql.strings("SELECT coalesce(folder_id::text, '-') || ':' || idx || ':' || is_active FROM wallet_assets ORDER BY asset_id")
        } yield assertTrue(rows == List("-:0:true", s"${id(dir)}:0:false", "-:1:true"))
      },
      test("update does not re-enable a disabled wallet asset") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          uah    <- global(9001, "UAH")
          _      <- enable(c, uah)
          _      <- disable(c, uah)
          upd    <- update(c, uah, name = Some("Гривня"))
          rows   <- TestSql.strings("SELECT is_active::text || ':' || display_name FROM wallet_assets")
        } yield assertTrue(upd.status == Status.Ok, rows == List("false:Гривня"))
      },
      test("endpoints answer 401 without a session; a malformed id or body is an invalid request") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          bad    <- c.post("/api/wallet-assets/abc/disable")
          body   <- c.post("/api/wallet-assets", """{"asset":"nope"}""")
          _      <- c.forget
          get    <- list(c)
          post   <- enable(c, "1")
          put    <- display(c, None)
        } yield assertTrue(
          bad.status == Status.BadRequest,
          body.status == Status.BadRequest,
          get.status == Status.Unauthorized,
          post.status == Status.Unauthorized,
          put.status == Status.Unauthorized
        )
      },
      test("other wallets' wallet assets are invisible to SQL") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          uah     <- global(9001, "UAH")
          usd     <- global(9002, "USD")
          _       <- enable(c, uah)
          _       <- enable(x, usd)
          inW     <- TestSql.asApp(Map("app.wallet_id" -> cw))("SELECT asset_id::text FROM wallet_assets")
          nobody  <- TestSql.asApp(Map.empty)("SELECT asset_id::text FROM wallet_assets")
        } yield assertTrue(inW == List(uah), nobody.isEmpty, usd.nonEmpty)
      },
      test("cross-wallet writes and deletes of wallet assets are refused") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          uah     <- global(9001, "UAH")
          usd     <- global(9002, "USD")
          eur     <- global(9003, "EUR")
          _       <- enable(c, uah)
          _       <- enable(x, usd)
          app = Map("app.wallet_id" -> cw)
          insert <- TestSql.refusal(app)(
            s"INSERT INTO wallet_assets (wallet_id, asset_id, asset_scope, idx, is_active) VALUES ($xw, $eur, 'Global', 5, true)"
          )
          update    <- TestSql.asApp(app)(s"UPDATE wallet_assets SET is_active = false WHERE asset_id = $usd RETURNING asset_id::text")
          delTheirs <- TestSql.asApp(app)(
            s"WITH d AS (DELETE FROM wallet_assets WHERE asset_id = $usd RETURNING asset_id) SELECT count(*)::text FROM d"
          )
          none <- TestSql.refusal(Map.empty)(
            s"INSERT INTO wallet_assets (wallet_id, asset_id, asset_scope, idx, is_active) VALUES ($cw, $eur, 'Global', 5, true)"
          )
          rows <- TestSql.strings("SELECT asset_id::text || ':' || is_active FROM wallet_assets ORDER BY asset_id")
        } yield assertTrue(
          insert.map(_.state).contains(TestSql.PolicyViolation),
          update.isEmpty,
          delTheirs == List("0"),
          none.map(_.state).contains(TestSql.PolicyViolation),
          rows == List(s"$uah:true", s"$usd:true")
        )
      },
      test("the database refuses a folder of the wrong kind or wallet, and deleting a folder with wallet assets") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          banks   <- folder(c, "Банки", "Accounts")
          crypto  <- folder(c, "Крипта")
          theirs  <- folder(x, "Чуже")
          uah     <- global(9001, "UAH")
          usd     <- global(9002, "USD")
          eur     <- global(9003, "EUR")
          insert = (asset: String, folder: String) =>
            s"INSERT INTO wallet_assets (wallet_id, asset_id, asset_scope, folder_id, idx, is_active) VALUES ($cw, $asset, 'Global', $folder, 0, true)"
          kind   <- TestSql.refusal(Map("app.wallet_id" -> cw))(insert(uah, id(banks)))
          wallet <- TestSql.refusal(Map("app.wallet_id" -> cw))(insert(usd, id(theirs)))
          fine   <- TestSql.execute(insert(eur, id(crypto))).either
          del    <- TestSql.execute(s"DELETE FROM folders WHERE id = ${id(crypto)}").either
        } yield assertTrue(
          kind.contains(TestSql.foreignKey("wallet_assets_wallet_id_folder_kind_folder_id_fkey")),
          wallet.contains(TestSql.foreignKey("wallet_assets_wallet_id_folder_kind_folder_id_fkey")),
          fine.isRight,
          del.isLeft
        )
      },
      test("the database refuses to enable another wallet's custom asset, whatever scope the row states") {
        for {
          routes  <- fixture
          (_, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          theirs  <- custom(x, "THEIRS").map(id)
          usd     <- global(9002, "USD")
          _       <- TestSql.execute(
            s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES (9100, 'Wallet', $cw, 'Fiat', 'SPARE', 'SPARE', true)"
          )
          insert = (wallet: String, asset: String, scope: String) =>
            TestSql.refusal(Map("app.wallet_id" -> wallet))(
              s"INSERT INTO wallet_assets (wallet_id, asset_id, asset_scope, idx, is_active) VALUES ($wallet, $asset, '$scope', 5, true)"
            )
          asWallet <- insert(cw, theirs, "Wallet")
          asGlobal <- insert(cw, theirs, "Global")
          wrongTop <- insert(cw, usd, "Wallet")
          wrongOwn <- insert(cw, "9100", "Global")
          global   <- insert(cw, usd, "Global")
          own      <- insert(cw, "9100", "Wallet")
        } yield assertTrue(
          asWallet.contains(TestSql.foreignKey(Own)),
          asGlobal.contains(TestSql.foreignKey(Own)),
          wrongTop.contains(TestSql.foreignKey(Own)),
          wrongOwn.contains(TestSql.foreignKey(Own)),
          global.isEmpty,
          own.isEmpty
        )
      },
      test("the database refuses a reporting currency that is not a wallet asset of the wallet") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          uah     <- global(9001, "UAH")
          usd     <- global(9002, "USD")
          _       <- enable(c, uah)
          _       <- enable(x, usd)
          other   <- TestSql.execute(s"UPDATE wallets SET display_asset_id = $usd WHERE id = $cw").either
          never   <- TestSql.execute(s"UPDATE wallets SET display_asset_id = 12345 WHERE id = $cw").either
          fine    <- TestSql.execute(s"UPDATE wallets SET display_asset_id = $uah WHERE id = $cw").either
        } yield assertTrue(other.isLeft, never.isLeft, fine.isRight)
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
