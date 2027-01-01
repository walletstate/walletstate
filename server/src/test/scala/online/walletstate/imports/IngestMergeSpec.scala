package online.walletstate.imports

import online.walletstate.common.ids.Snowflake
import online.walletstate.imports.ImportsFixtures.*
import online.walletstate.imports.IngestFixtures.*
import online.walletstate.imports.IngestSteps.*
import online.walletstate.testkit.ApiFixtures.{field, id}
import online.walletstate.testkit.{TestApp, TestSql}
import online.walletstate.testkit.TestPostgres
import online.walletstate.wallets.api.TransferPairs
import online.walletstate.wallets.UnsortedFixtures as UF
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object IngestMergeSpec extends ZIOSpecDefault {

  private[imports] val Base = 1733822400L

  private[imports] def tx(n: Int, card: String, minor: Long, at: Long): String =
    s"""{"type":"StatementItem","data":{"account":"$card","statementItem":{"id":"T$n","time":$at,"amount":$minor,"currencyCode":980,"mcc":4829,"description":"Переказ","commissionRate":0}}}"""

  private[imports] def out(n: Int, minor: Long = 50000, at: Long = Base)               = tx(n, "abc", -minor, at)
  private[imports] def in(n: Int, minor: Long = 50000, at: Long, card: String = "def") = tx(n, card, minor, at)

  private[imports] final case class Setup(c: TestApp.Caller, w: World, mapper: String, black: String, white: String, privat: String)

  private[imports] def setup(routes: Routes[Any, Response], username: String = "alice"): Task[Setup] =
    for {
      (c, w, l, m) <- withMapper(routes, username)
      account = (name: String) =>
        c.post("/api/accounts", s"""{"type":"Asset","name":"$name","supportedAssets":["${w.uah}"],"tags":[]}""").map(id)
      white  <- account("Mono White")
      privat <- account("Privat")
      _      <- c.put(
        s"/api/imports/lookups/${l.cards}",
        updateBody("Mono cards", List(exact("abc", w.mono), exact("def", white), exact("ghi", privat)))
      )
      _ <- c.put(
        s"/api/imports/lookups/${l.mcc}",
        updateBody(
          "MCC",
          List(range("5411", "5411", w.groceries), range("5811", "5814", w.restaurants), range("4829", "4829", w.unsorted))
        )
      )
    } yield Setup(c, w, m, w.mono, white, privat)

  private def merges(c: TestApp.Caller) = UF.mergeEntries(c)

  private def entryOf(item: Json.Obj): String = field(item, "entry").get

  def spec =
    (suite("Merging imported halves of a transfer")(
      test("both halves of a transfer delivered one after the other become one automatic transfer") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), out(1, at = Base))
          before <- UF.queueIds(s.c)
          _      <- hook(routes, secretOf(src), in(2, at = Base + 30))
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
          items  <- itemsOf(s.c, id(src))
          entry = entryOf(items.last)
          read  <- s.c.get(s"/api/entries/$entry")
          pairs <- UF.pairIds(s.c)
        } yield assertTrue(
          before.size == 1,
          all.size == 1,
          all.flatMap(_.get("automatic")) == List(Json.Bool(true)),
          queue.isEmpty,
          pairs.isEmpty,
          read.str("kind").contains("Transfer"),
          UF.lines(read) == List(s"${s.black} ${s.w.uah} -500", s"${s.white} ${s.w.uah} 500"),
          items.forall(hasStatus(_, "Committed"))
        )
      },
      test("the incoming half delivered first, the outgoing one later, are merged just the same") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), in(1, at = Base + 30))
          _      <- hook(routes, secretOf(src), out(2, at = Base))
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
          pairs  <- UF.pairIds(s.c)
        } yield assertTrue(all.size == 1, all.flatMap(_.get("automatic")) == List(Json.Bool(true)), queue.isEmpty, pairs.isEmpty)
      },
      test("the halves in two sources are merged too") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          black  <- createSource(s.c, s.mapper, "Mono Black", mode = "Auto")
          white  <- createSource(s.c, s.mapper, "Mono White", mode = "Auto")
          _      <- hook(routes, secretOf(black), out(1))
          _      <- hook(routes, secretOf(white), in(2, at = Base + 5))
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
        } yield assertTrue(all.size == 1, queue.isEmpty)
      },
      test("exactly ten minutes apart are merged and eleven are only proposed") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), out(1, 50000, Base))
          _      <- hook(routes, secretOf(src), in(2, 50000, Base + 600))
          _      <- hook(routes, secretOf(src), out(3, 70000, Base))
          _      <- hook(routes, secretOf(src), in(4, 70000, Base + 660))
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
          pairs  <- UF.pairIds(s.c)
        } yield assertTrue(all.size == 1, queue.size == 2, pairs.size == 1)
      },
      test("an entry with two possible partners is not merged and both pairs are proposed") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), in(2, at = Base + 10))
          _      <- hook(routes, secretOf(src), in(3, at = Base + 20, card = "ghi"))
          _      <- hook(routes, secretOf(src), out(1, at = Base))
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
          pairs  <- UF.pairIds(s.c)
        } yield assertTrue(all.isEmpty, queue.size == 3, pairs.size == 2)
      },
      test("a half that was changed after the import is not merged") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), out(1))
          items  <- itemsOf(s.c, id(src))
          first  <- s.c.get(s"/api/entries/${entryOf(items.head)}")
          _      <- UF.redescribe(s.c, first, "Змінено")
          _      <- hook(routes, secretOf(src), in(2, at = Base + 30))
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
          pairs  <- UF.pairIds(s.c)
        } yield assertTrue(all.isEmpty, queue.size == 2, pairs.size == 1)
      },
      test("a half written by hand is not merged") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- UF.create(
            s.c,
            "2024-12-10T10:40:00Z",
            List((s.black, s.w.uah, "-500"), (s.w.unsorted, s.w.uah, "500")),
            kind = Some("Other")
          )
          _     <- hook(routes, secretOf(src), in(1, at = Base + 30))
          all   <- merges(s.c)
          queue <- UF.queueIds(s.c)
          pairs <- UF.pairIds(s.c)
        } yield assertTrue(all.isEmpty, queue.size == 2, pairs.size == 1)
      },
      test("a dismissed pair is not merged when a half arrives later") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          a      <- UF.create(s.c, "2024-12-10T10:40:00Z", List((s.black, s.w.uah, "-500"), (s.w.unsorted, s.w.uah, "500")), kind = Some("Other"))
          b      <- UF.create(s.c, "2024-12-10T10:40:10Z", List((s.white, s.w.uah, "500"), (s.w.unsorted, s.w.uah, "-500")), kind = Some("Other"))
          _      <- UF.dismiss(s.c, id(a), id(b))
          _      <- hook(routes, secretOf(src), out(1))
          all    <- merges(s.c)
        } yield assertTrue(all.isEmpty)
      },
      test("a member who commits both halves in a Review source is the author of the transfer") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper)
          _      <- hook(routes, secretOf(src), out(1))
          _      <- hook(routes, secretOf(src), in(2, at = Base + 30))
          waits  <- merges(s.c)
          r      <- s.c.post(s"/api/imports/sources/${id(src)}/commit", "{}")
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
          user   <- s.c.get("/api/auth/session").map(_.str("user", "id").get)
          st     <- statuses(s.c, id(src))
        } yield assertTrue(
          waits.isEmpty,
          r.status == Status.Ok,
          all.size == 1,
          all.flatMap(field(_, "mergedBy")) == List(user),
          all.flatMap(_.get("automatic")) == List(Json.Bool(true)),
          queue.isEmpty,
          st == List("Committed", "Committed")
        )
      },
      test("a redelivery after the merge is a duplicate and writes nothing") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), out(1))
          _      <- hook(routes, secretOf(src), in(2, at = Base + 30))
          _      <- hook(routes, secretOf(src), out(1))
          _      <- hook(routes, secretOf(src), in(2, at = Base + 30))
          st     <- statuses(s.c, id(src))
          all    <- merges(s.c)
          queue  <- UF.queueIds(s.c)
          alive  <- TestSql.count("entries")
        } yield assertTrue(st == List("Committed", "Committed", "Duplicate", "Duplicate"), all.size == 1, queue.isEmpty, alive == 1)
      },
      test("the import items stay as they were through a merge and an undo") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), out(1))
          _      <- hook(routes, secretOf(src), in(2, at = Base + 30))
          snap = TestSql.strings("SELECT row_to_json(i)::text FROM import_items i ORDER BY id")
          merged <- snap
          all    <- merges(s.c)
          entry   = field(all.head.get("entry").collect { case o: Json.Obj => o }.get, "id").get
          version = all.head.get("entry").collect { case o: Json.Obj => o.get("version") }.flatten.collect { case Json.Num(n) => n.intValue }.get
          r      <- UF.undo(s.c, entry, version)
          undone <- snap
          items  <- itemsOf(s.c, id(src))
        } yield assertTrue(r.status == Status.Ok, merged.size == 2, merged == undone, items.forall(hasStatus(_, "Committed")))
      },
      test("a merged transfer that is undone is not merged again by a redelivery") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), out(1))
          _      <- hook(routes, secretOf(src), in(2, at = Base + 30))
          all    <- merges(s.c)
          entry   = field(all.head.get("entry").collect { case o: Json.Obj => o }.get, "id").get
          version = all.head.get("entry").collect { case o: Json.Obj => o.get("version") }.flatten.collect { case Json.Num(n) => n.intValue }.get
          _     <- UF.undo(s.c, entry, version)
          _     <- hook(routes, secretOf(src), in(2, at = Base + 30))
          after <- merges(s.c)
          queue <- UF.queueIds(s.c)
        } yield assertTrue(all.size == 1, after.isEmpty, queue.size == 2)
      },
      test("the merges are listed with the automatic ones marked, the latest first") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(src), out(1, 50000))
          _      <- hook(routes, secretOf(src), in(2, 50000, Base + 5))
          _      <- TestClock.adjust(1.hour)
          a      <- UF.create(s.c, "2024-12-12T10:00:00Z", List((s.black, s.w.uah, "-70"), (s.w.unsorted, s.w.uah, "70")), kind = Some("Other"))
          b      <- UF.create(s.c, "2024-12-12T10:00:00Z", List((s.white, s.w.uah, "70"), (s.w.unsorted, s.w.uah, "-70")), kind = Some("Other"))
          _      <- UF.merge(s.c, a, b)
          all    <- merges(s.c)
        } yield assertTrue(all.size == 2, all.flatMap(_.get("automatic")) == List(Json.Bool(false), Json.Bool(true)))
      },
      test("a failing merge step is logged, the hook answers 200, the item stays committed and the pair is proposed") {
        val failing: TransferPairs => TransferPairs = real =>
          new TransferPairs {
            def soleCandidate(entry: online.walletstate.wallets.api.EntryId)       = real.soleCandidate(entry)
            def merge(candidate: online.walletstate.wallets.api.TransferCandidate) = ZIO.die(new IllegalStateException("merge broke"))
          }
        for {
          server <- TestApp.server(transfers = failing)
          routes = server.app
          s     <- setup(routes)
          src   <- createSource(s.c, s.mapper, mode = "Auto")
          _     <- hook(routes, secretOf(src), out(1))
          r     <- hook(routes, secretOf(src), in(2, at = Base + 30))
          st    <- statuses(s.c, id(src))
          all   <- merges(s.c)
          pairs <- UF.pairIds(s.c)
          logs  <- ZTestLogger.logOutput
          text = logs.map(e => s"${e.message()} ${e.cause.prettyPrint}").mkString("\n")
        } yield assertTrue(
          r.status == Status.Ok,
          st == List("Committed", "Committed"),
          all.isEmpty,
          pairs.size == 1,
          text.contains("Merging an imported entry with its pair failed"),
          text.contains("merge broke")
        )
      },
      test("a failing search for the partner leaves the item committed too") {
        val failing: TransferPairs => TransferPairs = real =>
          new TransferPairs {
            def soleCandidate(entry: online.walletstate.wallets.api.EntryId)       = ZIO.die(new IllegalStateException("search broke"))
            def merge(candidate: online.walletstate.wallets.api.TransferCandidate) = real.merge(candidate)
          }
        for {
          server <- TestApp.server(transfers = failing)
          routes = server.app
          s   <- setup(routes)
          src <- createSource(s.c, s.mapper, mode = "Auto")
          r   <- hook(routes, secretOf(src), out(1))
          st  <- statuses(s.c, id(src))
        } yield assertTrue(r.status == Status.Ok, st == List("Committed"))
      },
      test("the two halves delivered at the same time make one transfer for every pair, without a deadlock") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes)
          src    <- createSource(s.c, s.mapper, mode = "Auto")
          n     = 6
          sends = (1 to n).toList.flatMap { k =>
            List(hook(routes, secretOf(src), out(2 * k, 10000L * (k + 1))), hook(routes, secretOf(src), in(2 * k + 1, 10000L * (k + 1), Base + 5)))
          }
          _     <- ZIO.foreachParDiscard(sends)(identity)
          all   <- merges(s.c)
          queue <- UF.queueIds(s.c)
          st    <- statuses(s.c, id(src))
          alive <- TestSql.count("entries")
        } yield assertTrue(all.size == n, queue.isEmpty, st.forall(_ == "Committed"), alive == n)
      } @@ TestAspect.timeout(120.seconds) @@ TestAspect.repeats(3),
      test("halves of another wallet are not partners") {
        for {
          routes <- TestApp.routes()
          s      <- setup(routes, "alice")
          o      <- setup(routes, "bob")
          mine   <- createSource(s.c, s.mapper, mode = "Auto")
          theirs <- createSource(o.c, o.mapper, mode = "Auto")
          _      <- hook(routes, secretOf(mine), out(1))
          _      <- hook(routes, secretOf(theirs), in(2, at = Base + 30))
          a      <- merges(s.c)
          b      <- merges(o.c)
          qa     <- UF.queueIds(s.c)
          qb     <- UF.queueIds(o.c)
        } yield assertTrue(a.isEmpty, b.isEmpty, qa.size == 1, qb.size == 1)
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)

  private def hasStatus(o: Json.Obj, status: String): Boolean = field(o, "status").contains(status)
}
