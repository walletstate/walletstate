package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object FoldersSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(r: TestResponse): List[Json.Obj] = r.json match {
    case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
    case _            => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def names(r: TestResponse): List[String] = objects(r).flatMap(field(_, "name"))

  private def idxs(r: TestResponse): List[Int] = objects(r).flatMap(_.get("idx").collect { case Json.Num(n) => n.intValue })

  private def violated(r: TestResponse): List[String] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => field(o, "field").getOrElse("") }
      case _            => Nil
    }

  private def create(c: TestApp.Caller, name: String, parent: Option[String] = None, kind: String = "Accounts") = {
    val p = parent.fold("")(p => s""","parent":"$p"""")
    c.post("/api/folders", s"""{"kind":"$kind","name":"$name"$p}""")
  }

  private def move(c: TestApp.Caller, folder: String, parent: Option[String], index: Int) =
    c.post(s"/api/folders/$folder/move", s"""{"parent":${parent.fold("null")(p => s"\"$p\"")},"index":$index}""")

  private def rename(c: TestApp.Caller, folder: String, name: String) = c.put(s"/api/folders/$folder", s"""{"name":"$name"}""")

  private def list(c: TestApp.Caller, kind: String = "Accounts") = c.get(s"/api/folders?kind=$kind")

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def fixture = TestApp.routes()

  private def chain(c: TestApp.Caller, depth: Int): Task[List[String]] =
    ZIO.foldLeft((1 to depth).toList)(List.empty[String]) { (ids, level) =>
      create(c, s"L$level", ids.headOption).map(r => id(r) :: ids)
    }

  def spec =
    (suite("Folders")(
      test("blank and long names are rejected, the name is trimmed") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          blank  <- create(c, " ")
          long   <- create(c, "x" * 65)
          bad    <- c.post("/api/folders", """{"kind":"Categories","name":" "}""")
          ok     <- create(c, "  Банки  ")
          rn     <- rename(c, id(ok), "y" * 65)
          count  <- TestSql.count("folders")
        } yield assertTrue(
          blank.status == Status.BadRequest,
          violated(blank) == List("name"),
          violated(long) == List("name"),
          violated(bad) == List("kind", "name"),
          ok.str("name").contains("Банки"),
          rn.status == Status.BadRequest,
          violated(rn) == List("name"),
          count == 1
        )
      },
      test("only the wallet's folders of the requested kind are listed, depth first") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          banks   <- create(c, "Банки")
          cash    <- create(c, "Готівка")
          _       <- create(c, "Monobank", Some(id(banks)))
          _       <- create(c, "Крипта", kind = "Assets")
          _       <- create(x, "Чуже")
          accList <- list(c)
          assList <- list(c, "Assets")
        } yield assertTrue(
          accList.status == Status.Ok,
          names(accList) == List("Банки", "Monobank", "Готівка"),
          idxs(accList) == List(0, 0, 1),
          objects(accList).flatMap(field(_, "kind")).distinct == List("Accounts"),
          !accList.body.contains("walletId"),
          names(assList) == List("Крипта"),
          id(cash).nonEmpty
        )
      },
      test("a fresh wallet has no folders; kind is required") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          acc     <- list(c)
          ass     <- list(c, "Assets")
          missing <- c.get("/api/folders")
          unknown <- list(c, "Categories")
        } yield assertTrue(
          acc.status == Status.Ok,
          objects(acc).isEmpty,
          objects(ass).isEmpty,
          missing.status == Status.BadRequest,
          missing.str("error").contains("ValidationFailed"),
          violated(missing) == List("kind"),
          violated(unknown) == List("kind")
        )
      },
      test("member creates top-level and nested folders with positions") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- create(c, "Банки")
          cash   <- create(c, "Готівка")
          mono   <- create(c, "Monobank", Some(id(banks)))
        } yield assertTrue(
          banks.status == Status.Created,
          cash.status == Status.Created,
          mono.status == Status.Created,
          banks.at("idx").contains(Json.Num(0)),
          cash.at("idx").contains(Json.Num(1)),
          mono.str("parent").contains(id(banks)),
          mono.at("idx").contains(Json.Num(0)),
          banks.at("parent").forall(_ == Json.Null)
        )
      },
      test("sibling names are unique regardless of case") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- create(c, "Банки")
          r      <- create(c, "банки")
          count  <- TestSql.count("folders")
        } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("FolderNameTaken"), count == 1)
      },
      test("the same name under another parent or kind is allowed") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- create(c, "Банки")
          _      <- create(c, "Картки", Some(id(banks)))
          top    <- create(c, "Картки")
          assets <- create(c, "Банки", kind = "Assets")
        } yield assertTrue(top.status == Status.Created, assets.status == Status.Created)
      },
      test("a parent of another kind or wallet is not found") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          assets <- create(c, "Крипта", kind = "Assets")
          other  <- create(x, "Чуже")
          wrong  <- create(c, "Папка", Some(id(assets)))
          alien  <- create(c, "Папка", Some(id(other)))
          count  <- TestSql.count("folders")
        } yield assertTrue(
          wrong.status == Status.NotFound,
          wrong.str("error").contains("ParentFolderNotFound"),
          alien.status == Status.NotFound,
          alien.str("error").contains("ParentFolderNotFound"),
          count == 2
        )
      },
      test("the sixth level is refused") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          ids    <- chain(c, 5)
          sixth  <- create(c, "L6", ids.headOption)
          count  <- TestSql.count("folders")
        } yield assertTrue(sixth.status == Status.Conflict, sixth.str("error").contains("FolderTooDeep"), count == 5)
      },
      test("the folder limit is per wallet and kind") {
        for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          _      <- TestSql.execute(
            s"INSERT INTO folders (wallet_id, id, kind, name, idx) SELECT $w, 1000 + n, 'Accounts', 'F' || n, n - 1 FROM generate_series(1, 500) AS n"
          )
          refused <- create(c, "Ще одна")
          assets  <- create(c, "Крипта", kind = "Assets")
        } yield assertTrue(
          refused.status == Status.Conflict,
          refused.str("error").contains("FolderLimitReached"),
          assets.status == Status.Created
        )
      },
      test("member renames a folder, also by case only") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          banks   <- create(c, "банки")
          _       <- create(c, "Готівка")
          renamed <- rename(c, id(banks), "Банки й картки")
          back    <- rename(c, id(banks), "БАНКИ Й КАРТКИ")
        } yield assertTrue(
          renamed.status == Status.Ok,
          renamed.str("name").contains("Банки й картки"),
          renamed.at("idx").contains(Json.Num(0)),
          back.status == Status.Ok,
          back.str("name").contains("БАНКИ Й КАРТКИ")
        )
      },
      test("rename to a sibling's name is refused") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- create(c, "Банки")
          cash   <- create(c, "Готівка")
          r      <- rename(c, id(cash), "БАНКИ")
          after  <- list(c)
        } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("FolderNameTaken"), names(after) == List("Банки", "Готівка"))
      },
      test("another wallet's folder or an unknown id is not found") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          alien   <- create(x, "Чуже")
          mine    <- create(c, "Моє")
          rn      <- rename(c, id(alien), "Hacked")
          mv      <- move(c, id(alien), None, 0)
          del     <- c.delete(s"/api/folders/${id(alien)}")
          unknown <- c.delete("/api/folders/1")
          within  <- move(c, id(mine), Some(id(alien)), 0)
          theirs  <- list(x)
        } yield assertTrue(
          rn.status == Status.NotFound,
          rn.str("error").contains("FolderNotFound"),
          mv.str("error").contains("FolderNotFound"),
          del.status == Status.NotFound,
          del.str("error").contains("FolderNotFound"),
          unknown.str("error").contains("FolderNotFound"),
          within.str("error").contains("ParentFolderNotFound"),
          names(theirs) == List("Чуже")
        )
      },
      test("reorder among siblings") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- create(c, "Банки")
          _      <- create(c, "Готівка")
          dep    <- create(c, "Депозити")
          r      <- move(c, id(dep), None, 0)
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("idx").contains(Json.Num(0)),
          names(after) == List("Депозити", "Банки", "Готівка"),
          idxs(after) == List(0, 1, 2)
        )
      },
      test("move into another folder with the subtree") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- create(c, "Банки")
          mono   <- create(c, "Monobank", Some(id(banks)))
          _      <- create(c, "Картки", Some(id(mono)))
          arch   <- create(c, "Архів")
          _      <- create(c, "Старе", Some(id(arch)))
          r      <- move(c, id(mono), Some(id(arch)), 0)
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("parent").contains(id(arch)),
          names(after) == List("Банки", "Архів", "Monobank", "Картки", "Старе"),
          idxs(after) == List(0, 1, 0, 0, 1)
        )
      },
      test("an index past the end places the folder last") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          arch   <- create(c, "Архів")
          _      <- create(c, "А", Some(id(arch)))
          _      <- create(c, "Б", Some(id(arch)))
          other  <- create(c, "Інше")
          r      <- move(c, id(other), Some(id(arch)), 99)
        } yield assertTrue(r.status == Status.Ok, r.at("idx").contains(Json.Num(2)))
      },
      test("a folder cannot move into its own subtree") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- create(c, "Банки")
          cards  <- create(c, "Картки", Some(id(banks)))
          self   <- move(c, id(banks), Some(id(banks)), 0)
          below  <- move(c, id(banks), Some(id(cards)), 0)
          after  <- list(c)
        } yield assertTrue(
          self.status == Status.Conflict,
          self.str("error").contains("FolderCycle"),
          below.str("error").contains("FolderCycle"),
          names(after) == List("Банки", "Картки")
        )
      },
      test("the moved subtree must fit the depth limit") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          top    <- create(c, "Верх")
          one    <- create(c, "Низ1б", Some(id(top)))
          two    <- create(c, "Низ2", Some(id(one)))
          _      <- create(c, "Низ3", Some(id(two)))
          ids    <- chain(c, 3)
          r      <- move(c, id(top), ids.headOption, 0)
          ok     <- move(c, id(two), ids.headOption, 0)
        } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("FolderTooDeep"), ok.status == Status.Ok)
      },
      test("a name taken in the target refuses the move and changes nothing") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- create(c, "Банки")
          cards  <- create(c, "Картки", Some(id(banks)))
          arch   <- create(c, "Архів")
          _      <- create(c, "картки", Some(id(arch)))
          _      <- create(c, "Інше", Some(id(banks)))
          r      <- move(c, id(cards), Some(id(arch)), 0)
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Conflict,
          r.str("error").contains("FolderNameTaken"),
          names(after) == List("Банки", "Картки", "Інше", "Архів", "картки"),
          idxs(after) == List(0, 0, 1, 1, 0)
        )
      },
      test("a negative index is invalid") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- create(c, "Банки")
          r      <- move(c, id(banks), None, -1)
        } yield assertTrue(r.status == Status.BadRequest, r.str("error").contains("ValidationFailed"), violated(r) == List("index"))
      },
      test("deleting an empty folder renumbers its siblings") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- create(c, "Банки")
          cash   <- create(c, "Готівка")
          _      <- create(c, "Депозити")
          r      <- c.delete(s"/api/folders/${id(cash)}")
          after  <- list(c)
        } yield assertTrue(r.status == Status.NoContent, names(after) == List("Банки", "Депозити"), idxs(after) == List(0, 1))
      },
      test("a folder with subfolders cannot be deleted") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          banks  <- create(c, "Банки")
          _      <- create(c, "Monobank", Some(id(banks)))
          r      <- c.delete(s"/api/folders/${id(banks)}")
          count  <- TestSql.count("folders")
        } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("FolderNotEmpty"), count == 2)
      },
      test("concurrent moves that would form a cycle: one wins, the other gets FolderCycle") {
        val round = for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          a      <- create(c, "А")
          b      <- create(c, "Б")
          both   <- move(c, id(a), Some(id(b)), 0).zipPar(move(c, id(b), Some(id(a)), 0))
          after  <- list(c)
        } yield (both, after)
        ZIO.foreach(1 to 5)(_ => round.tap(_ => TestPostgres.reset.orDie)).map { rounds =>
          assertTrue(rounds.forall { (both, after) =>
            val codes = List(both._1, both._2).map(r => (r.status, r.str("error")))
            codes.count(_._1 == Status.Ok) == 1 && codes.contains((Status.Conflict, Some("FolderCycle"))) && objects(after).size == 2
          })
        }
      },
      test("endpoints answer 401 without a session") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- c.forget
          get    <- list(c)
          post   <- create(c, "Банки")
          del    <- c.delete("/api/folders/1")
        } yield assertTrue(get.status == Status.Unauthorized, post.status == Status.Unauthorized, del.status == Status.Unauthorized)
      },
      test("a malformed id is an invalid request") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          r      <- c.delete("/api/folders/abc")
          body   <- c.post("/api/folders", """{"kind":"Accounts","name":"x","parent":"nope"}""")
        } yield assertTrue(r.status == Status.BadRequest, body.status == Status.BadRequest, body.str("error").contains("InvalidRequest"))
      },
      test("other wallets' folders are invisible to SQL") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          _       <- create(c, "Моє")
          _       <- create(x, "Чуже")
          inW     <- TestSql.asApp(Map("app.wallet_id" -> cw))("SELECT name FROM folders ORDER BY name")
          nobody  <- TestSql.asApp(Map.empty)("SELECT name FROM folders")
        } yield assertTrue(inW == List("Моє"), nobody.isEmpty)
      },
      test("a transaction cannot write another wallet's rows, or any without a wallet") {
        for {
          routes  <- fixture
          (_, cw) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          theirs  <- create(x, "Чуже")
          insert  <- TestSql
            .asApp(
              Map("app.wallet_id" -> cw)
            )(s"INSERT INTO folders (wallet_id, id, kind, name, idx) VALUES ($xw, 1, 'Accounts', 'X', 5) RETURNING id::text")
            .either
          update <- TestSql.asApp(Map("app.wallet_id" -> cw))(s"UPDATE folders SET name = 'Hacked' WHERE id = ${id(theirs)} RETURNING id::text")
          delete <- TestSql.asApp(
            Map("app.wallet_id" -> cw)
          )(s"WITH d AS (DELETE FROM folders WHERE id = ${id(theirs)} RETURNING id) SELECT count(*)::text FROM d")
          none <- TestSql
            .asApp(Map.empty)(s"INSERT INTO folders (wallet_id, id, kind, name, idx) VALUES ($cw, 2, 'Accounts', 'X', 0) RETURNING id::text")
            .either
          names <- TestSql.strings("SELECT name FROM folders")
        } yield assertTrue(insert.isLeft, update.isEmpty, delete == List("0"), none.isLeft, names == List("Чуже"))
      },
      test("the database refuses a parent of another kind or wallet, and deleting a folder with subfolders") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          banks   <- create(c, "Банки")
          _       <- create(c, "Monobank", Some(id(banks)))
          theirs  <- create(x, "Чуже")
          kind    <-
            TestSql.execute(s"INSERT INTO folders (wallet_id, id, kind, parent_id, name, idx) VALUES ($cw, 7, 'Assets', ${id(banks)}, 'X', 0)").either
          wallet <- TestSql.execute(
            s"INSERT INTO folders (wallet_id, id, kind, parent_id, name, idx) VALUES ($cw, 8, 'Accounts', ${id(theirs)}, 'X', 0)"
          ).either
          del   <- TestSql.execute(s"DELETE FROM folders WHERE id = ${id(banks)}").either
          count <- TestSql.count("folders")
        } yield assertTrue(kind.isLeft, wallet.isLeft, del.isLeft, count == 3)
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
