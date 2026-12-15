package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object WalletsSpec extends ZIOSpecDefault {

  private def signedIn(routes: Routes[Any, Response], username: String) =
    TestApp.caller(routes).tap(_.register(username))

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def names(r: TestResponse): List[String] = r.json match {
    case Json.Arr(items) =>
      items.toList.flatMap { case o: Json.Obj => o.get("name").collect { case Json.Str(s) => s }; case _ => None }
    case _ => Nil
  }

  private def violated(r: TestResponse): List[String] = r.at("details", "fields") match {
    case Some(Json.Arr(items)) => items.toList.flatMap { case o: Json.Obj => o.get("field").collect { case Json.Str(f) => f }; case _ => None }
    case _                     => Nil
  }

  private def update(c: TestApp.Caller, name: String, zone: String, asset: String = "null") =
    c.put("/api/wallets/current", s"""{"name":"$name","zone":"$zone","displayAsset":$asset}""")

  def spec =
    (suite("Own wallets")(
      test("creating a wallet makes the caller its owner and enters it") {
        for {
          routes  <- TestApp.routes()
          c       <- signedIn(routes, "john")
          created <- c.createWallet(" Домашній ")
          session <- c.get("/api/auth/session")
          list    <- c.get("/api/wallets")
          current <- c.get("/api/wallets/current")
        } yield assertTrue(
          created.status == Status.Created,
          created.str("name").contains("Домашній"),
          created.str("zone").contains("Europe/Kyiv"),
          current.str("zone").contains("Europe/Kyiv"),
          created.str("createdBy") == session.str("user", "id"),
          TestApp.setCookie(created).exists(_.content.nonEmpty),
          session.str("walletId").contains(id(created)),
          list.body.contains("\"role\":\"Owner\""),
          current.str("id").contains(id(created))
        )
      },
      test("wallet and owner membership are written together") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          _      <- TestSql.execute(
            """CREATE FUNCTION fail_membership() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$ LANGUAGE plpgsql;
            |CREATE TRIGGER fail_membership BEFORE INSERT ON wallet_users FOR EACH ROW EXECUTE FUNCTION fail_membership();""".stripMargin
          )
          r       <- c.createWallet("Домашній")
          _       <- TestSql.execute("DROP TRIGGER fail_membership ON wallet_users; DROP FUNCTION fail_membership();")
          wallets <- TestSql.count("wallets")
          members <- TestSql.count("wallet_users")
        } yield assertTrue(r.status == Status.InternalServerError, wallets == 0, members == 0)
      },
      test("blank name is rejected") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          r      <- c.createWallet("   ")
          count  <- TestSql.count("wallets")
        } yield assertTrue(
          r.status == Status.BadRequest,
          r.str("error").contains("ValidationFailed"),
          r.at("details", "fields").exists(_.toString == """[{"field":"name","rule":{"kind":"required"}}]"""),
          count == 0
        )
      },
      test("blank name and an old zone name are reported together") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          r      <- c.createWallet("   ", "Europe/Kiev")
          count  <- TestSql.count("wallets")
        } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("name", "zone"), count == 0)
      },
      test("a wallet without a zone is refused") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          r      <- c.post("/api/wallets", """{"name":"Домашній"}""")
          count  <- TestSql.count("wallets")
        } yield assertTrue(r.status == Status.BadRequest, count == 0)
      },
      test("list of zones: canonical zones and the old names that map to them") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          r      <- c.get("/api/zones")
          _      <- c.forget
          anon   <- c.get("/api/zones")
          zones = r.at("zones") match {
            case Some(Json.Arr(items)) => items.toList.collect { case Json.Str(z) => z }
            case _                     => Nil
          }
        } yield assertTrue(
          r.status == Status.Ok,
          zones.contains("Europe/Kyiv"),
          zones.contains("Etc/UTC"),
          !zones.contains("Europe/Kiev"),
          !zones.contains("UTC"),
          zones == zones.sorted,
          r.str("links", "Europe/Kiev").contains("Europe/Kyiv"),
          r.str("links", "UTC").contains("Etc/UTC"),
          anon.status == Status.Unauthorized
        )
      },
      test("old name of a zone is refused, a canonical one is accepted") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          _      <- c.createWallet("Домашній", "Europe/Lisbon")
          kiev   <- update(c, "Домашній", "Europe/Kiev")
          east   <- update(c, "Домашній", "US/Eastern")
          utc    <- update(c, "Домашній", "UTC")
          offset <- update(c, "Домашній", "+03:00")
          gmt    <- update(c, "Домашній", "Etc/GMT+3")
          after  <- c.get("/api/wallets/current")
          ok     <- update(c, "Домашній", "Europe/Kyiv")
        } yield assertTrue(
          List(kiev, east, utc, offset, gmt).forall(r => r.status == Status.BadRequest && violated(r) == List("zone")),
          after.str("zone").contains("Europe/Lisbon"),
          ok.status == Status.Ok,
          ok.str("zone").contains("Europe/Kyiv")
        )
      },
      test("member renames the wallet and moves it to another zone") {
        for {
          routes  <- TestApp.routes()
          c       <- signedIn(routes, "john")
          created <- c.createWallet("Домашній")
          r       <- update(c, "Сімейний", "Europe/Lisbon")
          current <- c.get("/api/wallets/current")
          list    <- c.get("/api/wallets")
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("id").contains(id(created)),
          r.str("name").contains("Сімейний"),
          r.str("zone").contains("Europe/Lisbon"),
          current.str("name").contains("Сімейний"),
          current.str("zone").contains("Europe/Lisbon"),
          names(list) == List("Сімейний")
        )
      },
      test("invalid fields of the update are reported together and nothing changes") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          _      <- c.createWallet("Домашній")
          r      <- update(c, "  ", "Europe/Kiev")
          after  <- c.get("/api/wallets/current")
        } yield assertTrue(
          r.status == Status.BadRequest,
          violated(r) == List("name", "zone"),
          after.str("name").contains("Домашній"),
          after.str("zone").contains("Europe/Kyiv")
        )
      },
      test("a reporting currency that is not enabled fails the whole update") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          _      <- c.createWallet("Домашній")
          r      <- update(c, "Сімейний", "Europe/Lisbon", """"12345"""")
          after  <- c.get("/api/wallets/current")
        } yield assertTrue(
          r.status == Status.Conflict,
          r.str("error").contains("DisplayAssetNotEnabled"),
          after.str("name").contains("Домашній"),
          after.str("zone").contains("Europe/Kyiv")
        )
      },
      test("the update needs a wallet and a zone") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          none   <- update(c, "Домашній", "Europe/Kyiv")
          _      <- c.createWallet("Домашній")
          part   <- c.put("/api/wallets/current", """{"name":"Домашній","displayAsset":null}""")
          old    <- c.put("/api/wallets/current/display-asset", """{"asset":null}""")
        } yield assertTrue(none.status == Status.Unauthorized, part.status == Status.BadRequest, old.status == Status.NotFound)
      },
      test("only member wallets are listed; no wallets yet") {
        for {
          routes <- TestApp.routes()
          a      <- signedIn(routes, "alice")
          b      <- signedIn(routes, "bob")
          fresh  <- signedIn(routes, "carol")
          _      <- a.createWallet("Батьки")
          _      <- a.createWallet("Домашній")
          _      <- b.createWallet("Чужий")
          listA  <- a.get("/api/wallets")
          listC  <- fresh.get("/api/wallets")
        } yield assertTrue(names(listA) == List("Батьки", "Домашній"), listC.body == "[]")
      },
      test("member enters a wallet; non-member cannot enter") {
        for {
          routes  <- TestApp.routes()
          a       <- signedIn(routes, "alice")
          b       <- signedIn(routes, "bob")
          first   <- a.createWallet("Перший")
          second  <- a.createWallet("Другий")
          before  <- a.get("/api/auth/session")
          entered <- a.post(s"/api/wallets/${id(first)}/enter")
          after   <- a.get("/api/auth/session")
          foreign <- b.post(s"/api/wallets/${id(second)}/enter")
          unknown <- b.post("/api/wallets/118079435134992384/enter")
        } yield assertTrue(
          entered.status == Status.Ok,
          after.str("walletId").contains(id(first)),
          after.str("expiresAt") == before.str("expiresAt"),
          foreign.status == Status.NotFound,
          foreign.str("error").contains("WalletNotFound"),
          unknown.str("error").contains("WalletNotFound"),
          TestApp.setCookie(foreign).isEmpty
        )
      },
      test("current wallet needs a wallet context") {
        for {
          routes <- TestApp.routes()
          c      <- signedIn(routes, "john")
          r      <- c.get("/api/wallets/current")
        } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("WalletContextRequired"))
      },
      test("removed member is refused on wallet routes") {
        for {
          routes  <- TestApp.routes()
          c       <- signedIn(routes, "john")
          created <- c.createWallet("Домашній")
          alice   <- signedIn(routes, "alice")
          aliceId <- alice.get("/api/auth/session").map(_.str("user", "id").get)
          john    <- c.get("/api/auth/session").map(_.str("user", "id").get)
          _ <- TestSql.execute(s"INSERT INTO wallet_users (wallet_id, user_id, role, added_at) VALUES (${id(created)}, $aliceId, 'Member', now())")
          _ <- TestSql.execute(s"DELETE FROM wallet_users WHERE wallet_id = ${id(created)} AND user_id = $john")
          r <- c.get("/api/wallets/current")
        } yield assertTrue(r.status == Status.Forbidden, r.str("error").contains("NotWalletMember"))
      },
      test("another user's wallets are not listed") {
        for {
          routes <- TestApp.routes()
          a      <- signedIn(routes, "alice")
          b      <- signedIn(routes, "bob")
          wa     <- a.createWallet("Аліса")
          wb     <- b.createWallet("Боб")
          asA    <- a.get("/api/wallets")
          asB    <- b.get("/api/wallets")
        } yield assertTrue(
          asA.body.contains(id(wa)),
          !asA.body.contains(id(wb)),
          asB.body.contains(id(wb)),
          !asB.body.contains(id(wa))
        )
      },
      test("a non-member cannot enter a wallet") {
        for {
          routes <- TestApp.routes()
          a      <- signedIn(routes, "alice")
          b      <- signedIn(routes, "bob")
          wa     <- a.createWallet("Аліса")
          r      <- b.post(s"/api/wallets/${id(wa)}/enter")
        } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("WalletNotFound"), TestApp.setCookie(r).isEmpty)
      },
      test("the current wallet is the token's wallet") {
        for {
          routes <- TestApp.routes()
          b      <- signedIn(routes, "bob")
          _      <- b.createWallet("Боб")
          c      <- signedIn(routes, "john")
          first  <- c.createWallet("Перший")
          second <- c.createWallet("Другий")
          r      <- c.get("/api/wallets/current")
        } yield assertTrue(r.status == Status.Ok, r.str("id").contains(id(second)), !r.body.contains(id(first)))
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
