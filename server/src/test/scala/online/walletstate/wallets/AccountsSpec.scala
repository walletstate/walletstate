package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object AccountsSpec extends ZIOSpecDefault {

  private val Hash = "a" * 64

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(r: TestResponse): List[Json.Obj] = r.json match {
    case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
    case _            => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def names(r: TestResponse): List[String] = objects(r).flatMap(field(_, "name"))

  // The user's accounts of one folder (None: top level) in list order.
  private def namesIn(r: TestResponse, folder: Option[String]): List[String] =
    objects(r).filter(o => field(o, "role").isEmpty && field(o, "folder") == folder).flatMap(field(_, "name"))

  private def idxsIn(r: TestResponse, folder: Option[String]): List[Int] =
    objects(r).filter(o => field(o, "role").isEmpty && field(o, "folder") == folder).flatMap(_.get("idx").collect { case Json.Num(n) => n.intValue })

  private def violated(r: TestResponse): List[String] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => field(o, "field").getOrElse("") }
      case _            => Nil
    }

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private def folder(c: TestApp.Caller, name: String, kind: String = "Accounts") =
    c.post("/api/folders", s"""{"kind":"$kind","name":"$name"}""")

  private def asset(c: TestApp.Caller, ticker: String) =
    c.post("/api/assets", s"""{"type":"Fiat","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def create(
      c: TestApp.Caller,
      tpe: String,
      name: String,
      in: Option[String] = None,
      assets: List[String] = Nil,
      tags: String = "[]",
      icon: Option[String] = None
  ) = {
    val f = in.fold("")(f => s""","folder":"$f"""")
    val i = icon.fold("")(i => s""","icon":"$i"""")
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name"$f,"supportedAssets":${quoted(assets)},"tags":$tags$i}""")
  }

  private def update(
      c: TestApp.Caller,
      account: String,
      name: String,
      in: Option[String] = None,
      assets: List[String] = Nil,
      tags: String = "[]"
  ) = {
    val f = in.fold("")(f => s""""folder":"$f",""")
    c.put(s"/api/accounts/$account", s"""{$f"name":"$name","supportedAssets":${quoted(assets)},"tags":$tags}""")
  }

  private def move(c: TestApp.Caller, account: String, to: Option[String], index: Int) =
    c.post(s"/api/accounts/$account/move", s"""{"folder":${to.fold("null")(f => s"\"$f\"")},"index":$index}""")

  private def list(c: TestApp.Caller) = c.get("/api/accounts")

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def fixture = TestApp.routes()

  private def systemId(c: TestApp.Caller, role: String): Task[String] =
    list(c).map(r => objects(r).find(field(_, "role").contains(role)).flatMap(field(_, "id")).getOrElse(""))

  private def insertAccount(wallet: String, n: Long, tpe: String, name: String, idx: Int, folder: String = "NULL", role: String = "NULL") =
    s"INSERT INTO accounts (wallet_id, id, type, role, folder_id, name, idx, is_active) VALUES ($wallet, $n, '$tpe', $role, $folder, '$name', $idx, true)"

  private def globalAsset(n: Long, ticker: String): Task[String] =
    TestSql
      .execute(
        s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES ($n, 'Global', NULL, 'Fiat', '$ticker', '$ticker', true)"
      )
      .as(n.toString)

  def spec =
    (suite("Accounts")(
      test("invalid fields are reported together") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          bad    <- c.post(
            "/api/accounts",
            s"""{"type":"Asset","name":" ","supportedAssets":["5","5"],"tags":[{"key":"k","value":"${"v" * 51}"}]}"""
          )
          many  <- c.post("/api/accounts", s"""{"type":"Savings","name":"${"x" * 65}","supportedAssets":[],"icon":"bank","tags":[]}""")
          tags  <- create(c, "Asset", "A", tags = """[{"key":"k","value":"1"},{"key":" k ","value":"2"}]""")
          count <- TestSql.count("accounts")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad) == List("name", "supportedAssets[1]", "tags[0].value"),
          violated(many) == List("type", "name", "icon"),
          violated(tags) == List("tags[1].key"),
          count == 3
        )
      },
      test("name is trimmed") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- create(c, "Asset", "  Mono Black  ")
        } yield assertTrue(r.status == Status.Created, r.str("name").contains("Mono Black"))
      },
      test("malformed icon is rejected, a hash is kept") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- TestSql.execute(
            s"INSERT INTO icons (wallet_id, id, content_type, content, created_at) VALUES (NULL, '$Hash', 'image/png', '\\x01', now())"
          )
          bad   <- create(c, "Asset", "A", icon = Some("bank"))
          upper <- create(c, "Asset", "B", icon = Some("A" * 64))
          ok    <- create(c, "Asset", "C", icon = Some(Hash))
        } yield assertTrue(
          bad.status == Status.BadRequest,
          violated(bad) == List("icon"),
          violated(upper) == List("icon"),
          ok.str("icon").contains(Hash)
        )
      },
      test("new wallet has its system accounts") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- list(c)
          os = objects(r)
        } yield assertTrue(
          r.status == Status.Ok,
          os.flatMap(field(_, "role")) == List("Conversion", "Opening", "Unsorted"),
          os.flatMap(field(_, "name")) == List("Conversion", "Opening", "Unsorted"),
          os.flatMap(field(_, "type")).forall(_ == "Equity"),
          os.forall(o => o.get("folder").forall(_ == Json.Null)),
          os.forall(_.get("supportedAssets").contains(Json.Arr())),
          os.forall(_.get("isActive").contains(Json.Bool(true))),
          !r.body.contains("walletId")
        )
      },
      test("system account cannot be updated, moved or retired") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          sys    <- systemId(c, "Unsorted")
          dir    <- folder(c, "Банки")
          up     <- update(c, sys, "Other")
          mv     <- move(c, sys, Some(id(dir)), 0)
          rt     <- c.post(s"/api/accounts/$sys/retire")
          react  <- c.post(s"/api/accounts/$sys/reactivate")
          after  <- list(c)
        } yield assertTrue(
          up.status == Status.Conflict,
          up.str("error").contains("SystemAccountReadOnly"),
          mv.str("error").contains("SystemAccountReadOnly"),
          rt.status == Status.Conflict,
          rt.str("error").contains("SystemAccountReadOnly"),
          react.status == Status.Ok,
          react.str("isActive").isEmpty && react.at("isActive").contains(Json.Bool(true)),
          names(after) == List("Conversion", "Opening", "Unsorted")
        )
      },
      test("system account name does not block a user account") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- create(c, "Equity", "Unsorted")
          again  <- create(c, "Equity", "unsorted")
        } yield assertTrue(r.status == Status.Created, again.status == Status.Conflict, again.str("error").contains("AccountNameTaken"))
      },
      test("only the wallet's accounts are listed, in tree order, retired included") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          _      <- create(x, "Asset", "Готівка")
          exp    <- create(c, "Expense", "Продукти")
          _      <- create(c, "Income", "Зарплата")
          mono   <- create(c, "Asset", "Mono Black")
          priv   <- create(c, "Liability", "Privat")
          _      <- c.post(s"/api/accounts/${id(priv)}/retire")
          r      <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          names(r) == List("Mono Black", "Privat", "Conversion", "Opening", "Unsorted", "Зарплата", "Продукти"),
          objects(r).find(field(_, "name").contains("Privat")).exists(_.get("isActive").contains(Json.Bool(false))),
          id(mono).nonEmpty,
          id(exp).nonEmpty
        )
      },
      test("member creates an account and a category") {
        for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          banks  <- folder(c, "Банки")
          food   <- folder(c, "Їжа", "Expense")
          uah    <- asset(c, "UAH")
          usd    <- asset(c, "USD")
          mono   <- create(c, "Asset", "Mono Black", Some(id(banks)), List(id(uah), id(usd)))
          cat    <- create(c, "Expense", "Продукти", Some(id(food)))
          rows   <- TestSql.strings(s"SELECT asset_id || ':' || idx FROM account_assets WHERE wallet_id = $w ORDER BY idx")
        } yield assertTrue(
          mono.status == Status.Created,
          cat.status == Status.Created,
          mono.at("supportedAssets").contains(Json.Arr(Json.Str(id(uah)), Json.Str(id(usd)))),
          mono.at("icon").forall(_ == Json.Null),
          mono.at("tags").contains(Json.Arr()),
          mono.at("isActive").contains(Json.Bool(true)),
          mono.at("idx").contains(Json.Num(0)),
          mono.str("folder").contains(id(banks)),
          cat.str("type").contains("Expense"),
          rows == List(s"${id(uah)}:0", s"${id(usd)}:1")
        )
      },
      test("accounts are placed last in their folder and tags come back sorted by key") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- folder(c, "Банки")
          _      <- create(c, "Asset", "А", Some(id(banks)))
          b      <- create(c, "Asset", "Б", Some(id(banks)), tags = """[{"key":"z","value":"1"},{"key":"a","value":"2"}]""")
          top    <- create(c, "Asset", "В")
        } yield assertTrue(
          b.at("idx").contains(Json.Num(1)),
          b.at("tags").exists(_.toString == """[{"key":"a","value":"2"},{"key":"z","value":"1"}]"""),
          top.at("idx").contains(Json.Num(0))
        )
      },
      test("a folder of another tree or wallet is not found") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          banks  <- folder(c, "Банки")
          other  <- folder(x, "Чуже")
          wrong  <- create(c, "Expense", "Продукти", Some(id(banks)))
          alien  <- create(c, "Asset", "Mono", Some(id(other)))
          count  <- TestSql.count("accounts")
        } yield assertTrue(
          wrong.status == Status.NotFound,
          wrong.str("error").contains("AccountFolderNotFound"),
          alien.str("error").contains("AccountFolderNotFound"),
          count == 6
        )
      },
      test("name is unique within a tree") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- create(c, "Asset", "Готівка")
          lia    <- create(c, "Liability", "готівка")
          cat    <- create(c, "Expense", "Готівка")
          count  <- TestSql.count("accounts")
        } yield assertTrue(
          lia.status == Status.Conflict,
          lia.str("error").contains("AccountNameTaken"),
          cat.status == Status.Created,
          count == 5
        )
      },
      test("supported assets must be enabled and active") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          theirs <- asset(x, "XXX")
          mine   <- asset(c, "MMM")
          _      <- TestSql.execute(
            "INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES (9001, 'Global', NULL, 'Fiat', 'OLD', 'Old', true), (9002, 'Global', NULL, 'Fiat', 'UAH', 'Hryvnia', true), (9003, 'Global', NULL, 'Fiat', 'USD', 'Dollar', true), (9004, 'Global', NULL, 'Fiat', 'EUR', 'Euro', true)"
          )
          _       <- ZIO.foreachDiscard(List("9001", "9002", "9003"))(a => c.post("/api/wallet-assets", s"""{"asset":"$a"}"""))
          _       <- c.post("/api/wallet-assets/9003/disable")
          _       <- TestSql.execute("UPDATE assets SET is_active = false WHERE id = 9001")
          alien   <- create(c, "Asset", "A", assets = List(id(mine), id(theirs)))
          retired <- create(c, "Asset", "B", assets = List("9002", "9001"))
          unknown <- create(c, "Asset", "C", assets = List("12345"))
          notOn   <- create(c, "Asset", "E", assets = List("9004"))
          off     <- create(c, "Asset", "F", assets = List("9003"))
          ok      <- create(c, "Asset", "D", assets = List("9002", id(mine)))
          count   <- TestSql.count("account_assets")
        } yield assertTrue(
          alien.status == Status.NotFound,
          alien.str("error").contains("SupportedAssetNotFound"),
          alien.at("details", "asset").exists(_ == Json.Str(id(theirs))),
          retired.at("details", "asset").exists(_ == Json.Str("9001")),
          unknown.str("error").contains("SupportedAssetNotFound"),
          notOn.at("details", "asset").exists(_ == Json.Str("9004")),
          off.at("details", "asset").exists(_ == Json.Str("9003")),
          ok.status == Status.Created,
          count == 2
        )
      },
      test("the account limit is per tree") {
        for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          _      <- TestSql.execute(s"""INSERT INTO accounts (wallet_id, id, type, name, idx, is_active)
                                        |SELECT $w, 1000 + n, 'Expense', 'E' || n, n - 1, true FROM generate_series(1, 1000) AS n""".stripMargin)
          refused <- create(c, "Expense", "Ще одна")
          income  <- create(c, "Income", "Зарплата")
          asset   <- create(c, "Asset", "Mono")
        } yield assertTrue(
          refused.status == Status.Conflict,
          refused.str("error").contains("AccountLimitReached"),
          income.status == Status.Created,
          asset.status == Status.Created
        )
      },
      test("member edits an account") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          uah    <- asset(c, "UAH")
          usd    <- asset(c, "USD")
          banks  <- folder(c, "Банки")
          _      <- create(c, "Asset", "Перший", Some(id(banks)))
          mono   <- create(c, "Asset", "Mono Black", Some(id(banks)), List(id(uah), id(usd)))
          r      <- update(c, id(mono), "Mono Black (UAH)", Some(id(banks)), List(id(uah)), """[{"key":"bank","value":"mono"}]""")
          rows   <- TestSql.count("account_assets")
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("name").contains("Mono Black (UAH)"),
          r.at("supportedAssets").contains(Json.Arr(Json.Str(id(uah)))),
          r.at("tags").exists(_.toString == """[{"key":"bank","value":"mono"}]"""),
          r.str("folder").contains(id(banks)),
          r.at("idx").contains(Json.Num(1)),
          r.str("type").contains("Asset"),
          rows == 1
        )
      },
      test("update refuses a taken name, an unknown folder and a new retired asset") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- create(c, "Asset", "Mono")
          priv   <- create(c, "Asset", "Privat")
          exp    <- folder(c, "Їжа", "Expense")
          _      <- TestSql.execute(
            "INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES (9001, 'Global', NULL, 'Fiat', 'OLD', 'Old', false)"
          )
          taken   <- update(c, id(priv), "MONO")
          wrong   <- update(c, id(priv), "Privat", Some(id(exp)))
          retired <- update(c, id(priv), "Privat", assets = List("9001"))
          same    <- update(c, id(priv), "PRIVAT")
        } yield assertTrue(
          taken.str("error").contains("AccountNameTaken"),
          wrong.str("error").contains("AccountFolderNotFound"),
          retired.str("error").contains("SupportedAssetNotFound"),
          same.status == Status.Ok,
          same.str("name").contains("PRIVAT")
        )
      },
      test("retired supported asset may stay") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          usd    <- asset(c, "USD")
          eur    <- asset(c, "EUR")
          mono   <- create(c, "Asset", "Mono Black", assets = List(id(usd)))
          _      <- c.put(s"/api/assets/${id(usd)}", """{"type":"Fiat","ticker":"USD","name":"USD","identifiers":[],"isActive":false}""")
          r      <- update(c, id(mono), "Mono Black", assets = List(id(usd), id(eur)))
          added  <- update(c, id(mono), "Mono Black", assets = List(id(usd), id(eur), id(usd)))
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("supportedAssets").contains(Json.Arr(Json.Str(id(usd)), Json.Str(id(eur)))),
          added.status == Status.BadRequest
        )
      },
      test("disabled and retired supported assets may stay on update, a disabled one cannot be added") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          usd    <- asset(c, "USD")
          gbp    <- asset(c, "GBP")
          eur    <- asset(c, "EUR")
          mono   <- create(c, "Asset", "Mono Black", assets = List(id(usd), id(gbp)))
          _      <- c.put(s"/api/assets/${id(usd)}", """{"type":"Fiat","ticker":"USD","name":"USD","identifiers":[],"isActive":false}""")
          _      <- c.post(s"/api/wallet-assets/${id(gbp)}/disable")
          kept   <- update(c, id(mono), "Mono Black", assets = List(id(usd), id(gbp), id(eur)))
          _      <- c.post(s"/api/wallet-assets/${id(eur)}/disable")
          other  <- create(c, "Asset", "Other")
          added  <- update(c, id(other), "Other", assets = List(id(eur)))
        } yield assertTrue(
          kept.status == Status.Ok,
          kept.at("supportedAssets").contains(Json.Arr(Json.Str(id(usd)), Json.Str(id(gbp)), Json.Str(id(eur)))),
          added.status == Status.NotFound,
          added.str("error").contains("SupportedAssetNotFound"),
          added.at("details", "asset").exists(_ == Json.Str(id(eur)))
        )
      },
      test("changing the folder appends to the new folder and renumbers the old one") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- folder(c, "Банки")
          arch   <- folder(c, "Архів")
          a      <- create(c, "Asset", "А", Some(id(banks)))
          _      <- create(c, "Asset", "Б", Some(id(banks)))
          _      <- create(c, "Asset", "В", Some(id(banks)))
          _      <- create(c, "Asset", "Г", Some(id(arch)))
          r      <- update(c, id(a), "А", Some(id(arch)))
          after  <- list(c)
        } yield assertTrue(
          r.at("idx").contains(Json.Num(1)),
          namesIn(after, Some(id(banks))) == List("Б", "В"),
          idxsIn(after, Some(id(banks))) == List(0, 1),
          namesIn(after, Some(id(arch))) == List("Г", "А")
        )
      },
      test("another wallet's or an unknown account is not found for every operation") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          alien   <- create(x, "Asset", "Чуже")
          up      <- update(c, id(alien), "Hacked")
          mv      <- move(c, id(alien), None, 0)
          rt      <- c.post(s"/api/accounts/${id(alien)}/retire")
          re      <- c.post(s"/api/accounts/${id(alien)}/reactivate")
          unknown <- c.post("/api/accounts/1/retire")
          theirs  <- list(x)
        } yield assertTrue(
          List(up, mv, rt, re, unknown).forall(r => r.status == Status.NotFound && r.str("error").contains("AccountNotFound")),
          names(theirs).contains("Чуже")
        )
      },
      test("reorder within a folder") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- folder(c, "Банки")
          _      <- create(c, "Asset", "Mono Black", Some(id(banks)))
          _      <- create(c, "Asset", "Mono White", Some(id(banks)))
          priv   <- create(c, "Asset", "Privat", Some(id(banks)))
          r      <- move(c, id(priv), Some(id(banks)), 0)
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("idx").contains(Json.Num(0)),
          namesIn(after, Some(id(banks))) == List("Privat", "Mono Black", "Mono White"),
          idxsIn(after, Some(id(banks))) == List(0, 1, 2)
        )
      },
      test("move into another folder, index past the end, and to the top level") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- folder(c, "Банки")
          arch   <- folder(c, "Архів")
          _      <- create(c, "Asset", "Mono Black", Some(id(banks)))
          white  <- create(c, "Asset", "Mono White", Some(id(banks)))
          _      <- create(c, "Asset", "Privat", Some(id(banks)))
          _      <- create(c, "Asset", "Старе", Some(id(arch)))
          r      <- move(c, id(white), Some(id(arch)), 99)
          top    <- move(c, id(white), None, 0)
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("idx").contains(Json.Num(1)),
          top.str("folder").isEmpty,
          namesIn(after, Some(id(banks))) == List("Mono Black", "Privat"),
          idxsIn(after, Some(id(banks))) == List(0, 1),
          namesIn(after, Some(id(arch))) == List("Старе"),
          namesIn(after, None) == List("Mono White")
        )
      },
      test("a folder of another tree is refused, a negative index is invalid") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          food   <- folder(c, "Їжа", "Expense")
          mono   <- create(c, "Asset", "Mono Black")
          r      <- move(c, id(mono), Some(id(food)), 0)
          neg    <- move(c, id(mono), None, -1)
        } yield assertTrue(
          r.status == Status.NotFound,
          r.str("error").contains("AccountFolderNotFound"),
          neg.status == Status.BadRequest,
          violated(neg) == List("index")
        )
      },
      test("retire and reactivate keep folder and position; repeats are no-ops") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- folder(c, "Банки")
          _      <- create(c, "Asset", "Mono", Some(id(banks)))
          priv   <- create(c, "Asset", "Privat", Some(id(banks)))
          off    <- c.post(s"/api/accounts/${id(priv)}/retire")
          off2   <- c.post(s"/api/accounts/${id(priv)}/retire")
          on     <- c.post(s"/api/accounts/${id(priv)}/reactivate")
          on2    <- c.post(s"/api/accounts/${id(priv)}/reactivate")
        } yield assertTrue(
          off.at("isActive").contains(Json.Bool(false)),
          off2.status == Status.Ok,
          off2.at("isActive").contains(Json.Bool(false)),
          on.at("isActive").contains(Json.Bool(true)),
          on2.status == Status.Ok,
          List(off, off2, on, on2).forall(r => r.str("folder").contains(id(banks)) && r.at("idx").contains(Json.Num(1)))
        )
      },
      test("a folder with only a retired account cannot be deleted") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          arch   <- folder(c, "Архів")
          priv   <- create(c, "Asset", "Privat", Some(id(arch)))
          _      <- c.post(s"/api/accounts/${id(priv)}/retire")
          r      <- c.delete(s"/api/folders/${id(arch)}")
          _      <- move(c, id(priv), None, 0)
          ok     <- c.delete(s"/api/folders/${id(arch)}")
        } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("FolderNotEmpty"), ok.status == Status.NoContent)
      },
      test("category folders are separate trees") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          exp    <- folder(c, "Їжа", "Expense")
          inc    <- folder(c, "Їжа", "Income")
          e      <- c.get("/api/folders?kind=Expense")
          i      <- c.get("/api/folders?kind=Income")
          a      <- c.get("/api/folders?kind=Accounts")
        } yield assertTrue(
          exp.status == Status.Created,
          inc.status == Status.Created,
          names(e) == List("Їжа"),
          objects(e).flatMap(field(_, "id")) == List(id(exp)),
          objects(i).flatMap(field(_, "id")) == List(id(inc)),
          objects(a).isEmpty
        )
      },
      test("concurrent folder delete and account move leave no orphan") {
        val round = for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          dir    <- folder(c, "Папка")
          acc    <- create(c, "Asset", "Mono")
          both   <- TestSql.holdingTreeLock(w, "Accounts")(
            for {
              del <- c.delete(s"/api/folders/${id(dir)}").fork
              mv  <- move(c, id(acc), Some(id(dir)), 0).fork
              _   <- Live.live(ZIO.sleep(300.millis))
            } yield (del, mv)
          ).flatMap((del, mv) => del.zip(mv).join)
          orphan <- TestSql.strings(
            "SELECT count(*)::text FROM accounts a WHERE folder_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM folders f WHERE f.id = a.folder_id)"
          )
        } yield (both, orphan)
        ZIO.foreach(1 to 3)(_ => round.tap(_ => TestPostgres.reset.orDie)).map { rounds =>
          assertTrue(rounds.forall { case ((del, mv), orphan) =>
            orphan == List("0") && (
              (del.status == Status.NoContent && mv.str("error").contains("AccountFolderNotFound")) ||
                (mv.status == Status.Ok && del.str("error").contains("FolderNotEmpty"))
            )
          })
        }
      },
      test("endpoints answer 401 without a session; a malformed id is an invalid request") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          bad    <- c.post("/api/accounts/abc/retire")
          _      <- c.forget
          get    <- list(c)
          post   <- create(c, "Asset", "A")
          rt     <- c.post("/api/accounts/1/retire")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          get.status == Status.Unauthorized,
          post.status == Status.Unauthorized,
          rt.status == Status.Unauthorized
        )
      },
      test("the database refuses a supported asset the wallet has not enabled, whoever else enabled it") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          mine    <- asset(c, "UAH").map(id)
          theirs  <- asset(x, "UAH").map(id)
          other   <- globalAsset(9001, "USD")
          _       <- x.post("/api/wallet-assets", s"""{"asset":"$other"}""")
          acc     <- create(c, "Asset", "Моє").map(id)
          app  = Map("app.wallet_id" -> cw)
          link = (asset: String) => s"INSERT INTO account_assets (wallet_id, account_id, asset_id, idx) VALUES ($cw, $acc, $asset, 0)"
          enabledElsewhere <- TestSql.refusal(app)(link(other))
          custom           <- TestSql.refusal(app)(link(theirs))
          unknown          <- TestSql.refusal(app)(link("12345"))
          fine             <- TestSql.refusal(app)(link(mine))
        } yield assertTrue(
          enabledElsewhere.contains(TestSql.foreignKey("account_assets_wallet_id_asset_id_fkey")),
          custom.contains(TestSql.foreignKey("account_assets_wallet_id_asset_id_fkey")),
          unknown.contains(TestSql.foreignKey("account_assets_wallet_id_asset_id_fkey")),
          fine.isEmpty
        )
      },
      test("other wallets' accounts are invisible to SQL") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          uah     <- asset(c, "UAH")
          xa      <- asset(x, "UAH")
          _       <- create(c, "Asset", "Моє", assets = List(id(uah)))
          _       <- create(x, "Asset", "Чуже", assets = List(id(xa)))
          inW     <- TestSql.asApp(Map("app.wallet_id" -> cw))("SELECT name FROM accounts WHERE role IS NULL ORDER BY name")
          sys     <- TestSql.asApp(Map("app.wallet_id" -> cw))("SELECT count(*)::text FROM accounts")
          links   <- TestSql.asApp(Map("app.wallet_id" -> cw))("SELECT account_id::text FROM account_assets")
          nobody  <- TestSql.asApp(Map.empty)("SELECT name FROM accounts")
          nolinks <- TestSql.asApp(Map.empty)("SELECT account_id::text FROM account_assets")
        } yield assertTrue(inW == List("Моє"), sys == List("4"), links.size == 1, nobody.isEmpty, nolinks.isEmpty)
      },
      test("cross-wallet writes and deletes of accounts are refused") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          _       <- create(c, "Asset", "Моє")
          theirs  <- create(x, "Asset", "Чуже")
          app = Map("app.wallet_id" -> cw)
          insert    <- TestSql.asApp(app)(insertAccount(xw, 7, "Asset", "X", 5) + " RETURNING id::text").either
          update    <- TestSql.asApp(app)(s"UPDATE accounts SET name = 'Hacked' WHERE id = ${id(theirs)} RETURNING id::text")
          delTheirs <- TestSql.asApp(app)(
            s"WITH d AS (DELETE FROM accounts WHERE id = ${id(theirs)} RETURNING id) SELECT count(*)::text FROM d"
          )
          none  <- TestSql.asApp(Map.empty)(insertAccount(cw, 8, "Asset", "X", 0) + " RETURNING id::text").either
          names <- TestSql.strings("SELECT name FROM accounts WHERE role IS NULL ORDER BY name")
        } yield assertTrue(insert.isLeft, update.isEmpty, delTheirs == List("0"), none.isLeft, names == List("Моє", "Чуже"))
      },
      test("the database refuses a folder of the wrong kind or wallet, and deleting a folder with accounts") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          banks   <- folder(c, "Банки")
          food    <- folder(c, "Їжа", "Expense")
          theirs  <- folder(x, "Чуже")
          _       <- create(c, "Asset", "Mono", Some(id(banks)))
          kind    <- TestSql.execute(insertAccount(cw, 7, "Expense", "X", 0, id(banks))).either
          wallet  <- TestSql.execute(insertAccount(cw, 8, "Asset", "Y", 0, id(theirs))).either
          fine    <- TestSql.execute(insertAccount(cw, 9, "Expense", "Z", 0, id(food))).either
          del     <- TestSql.execute(s"DELETE FROM folders WHERE id = ${id(banks)}").either
        } yield assertTrue(kind.isLeft, wallet.isLeft, fine.isRight, del.isLeft)
      },
      test("the database refuses a second system account of a role") {
        for {
          routes  <- fixture
          (_, cw) <- member(routes, "alice")
          dup     <- TestSql.execute(insertAccount(cw, 7, "Equity", "Opening 2", 5, role = "'Opening'")).either
          typed   <- TestSql.execute(insertAccount(cw, 8, "Asset", "Typed", 6, role = "'Opening'")).either
        } yield assertTrue(dup.isLeft, typed.isLeft)
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
