package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.ApiFixtures.{field, id, objects, violated}
import online.walletstate.testkit.{TestApp, TestPostgres, TestSql}
import online.walletstate.wallets.UnsortedFixtures.*
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object UnsortedQueueSpec extends ZIOSpecDefault {

  private val T = "2026-12-10T14:05:00Z"

  def spec =
    (suite("Unsorted queue and pairs")(
      suite("Unsorted queue")(
        test("every entry on Unsorted is listed, whoever wrote it, newest first, and counted") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            first  <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            second <- create(c, "2026-12-11T09:00:00Z", List((w.white, w.uah, "-30"), (w.unsorted, w.uah, "30")))
            _      <- create(c, "2026-12-12T09:00:00Z", List((w.black, w.uah, "-70"), (w.groceries, w.uah, "70")))
            queue  <- queueIds(c)
            sum    <- c.get("/api/unsorted/summary")
          } yield assertTrue(
            queue == List(id(second), id(first)),
            sum.at("entries").contains(Json.Num(2)),
            objects(sum.at("balances")).map(b => field(b, "asset") -> field(b, "amount").map(a => plain(dec(a)))) == List(Some(w.uah) -> Some("530"))
          )
        },
        test("an entry with two postings on Unsorted is listed and counted once") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            e      <- create(c, T, List((w.black, w.uah, "-500"), (w.unsorted, w.uah, "300"), (w.unsorted, w.uah, "200")))
            queue  <- queueIds(c)
            sum    <- c.get("/api/unsorted/summary")
          } yield assertTrue(queue == List(id(e)), sum.at("entries").contains(Json.Num(1)))
        },
        test("balances are per asset and zero balances are left out") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            _      <- half(c, w, w.black, "-500", T)
            _      <- half(c, w, w.white, "500", T)
            _      <- half(c, w, w.black, "-20", T, asset = Some(w.usd))
            sum    <- c.get("/api/unsorted/summary")
          } yield assertTrue(
            sum.at("entries").contains(Json.Num(3)),
            objects(sum.at("balances")).map(b => field(b, "asset").get -> plain(dec(field(b, "amount").get))) == List(w.usd -> "20")
          )
        },
        test("a completed entry leaves the queue and the balance of Unsorted falls") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            e      <- half(c, w, w.black, "-500", T)
            before <- c.get("/api/unsorted/summary")
            r      <- c.put(
              s"/api/entries/${id(e)}",
              entryBody(T, List((w.black, w.uah, "-500"), (w.groceries, w.uah, "500")), version = Some(1))
            )
            queue <- queueIds(c)
            after <- c.get("/api/unsorted/summary")
          } yield assertTrue(
            r.status == Status.Ok,
            objects(before.at("balances")).flatMap(b => field(b, "amount")).map(a => plain(dec(a))) == List("500"),
            queue.isEmpty,
            after.at("entries").contains(Json.Num(0)),
            objects(after.at("balances")).isEmpty
          )
        },
        test("other wallets are not seen") {
          for {
            routes  <- TestApp.routes()
            (a, wa) <- member(routes, "alice")
            (b, wb) <- member(routes, "bob")
            mine    <- half(a, wa, wa.black, "-500", T)
            _       <- half(b, wb, wb.black, "-100", T)
            _       <- half(b, wb, wb.white, "-200", T)
            queue   <- queueIds(a)
            sum     <- a.get("/api/unsorted/summary")
            theirs  <- b.get("/api/unsorted/summary")
          } yield assertTrue(
            queue == List(id(mine)),
            sum.at("entries").contains(Json.Num(1)),
            objects(sum.at("balances")).flatMap(x => field(x, "amount")).map(x => plain(dec(x))) == List("500"),
            theirs.at("entries").contains(Json.Num(2))
          )
        },
        test("the queue is paged both ways and bad paging is reported") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            a      <- half(c, w, w.black, "-1", "2026-12-10T10:00:00Z")
            b      <- half(c, w, w.black, "-2", "2026-12-10T11:00:00Z")
            d      <- half(c, w, w.black, "-3", "2026-12-10T12:00:00Z")
            page1  <- c.get("/api/unsorted?limit=2")
            page2  <- c.get(s"/api/unsorted?limit=2&cursor=${page1.str("next").get}")
            back   <- c.get(s"/api/unsorted?limit=2&cursor=${page2.str("prev").get}")
            bad    <- c.get("/api/unsorted?limit=0&cursor=zzz")
            big    <- c.get("/api/unsorted?limit=101")
            ids = (r: online.walletstate.testkit.TestResponse) => objects(r.at("items")).flatMap(field(_, "id"))
          } yield assertTrue(
            ids(page1) == List(id(d), id(b)),
            ids(page2) == List(id(a)),
            page2.at("next").contains(Json.Null),
            ids(back) == List(id(d), id(b)),
            bad.status == Status.BadRequest,
            bad.str("error").contains("ValidationFailed"),
            violated(bad).toSet == Set("limit", "cursor"),
            violated(big) == List("limit")
          )
        }
      ),
      suite("Halves and pairs")(
        test("card to card is a pair with the entry of the card the money left as the outgoing one") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:10Z")
            in     <- half(c, w, w.white, "500", "2026-12-10T14:05:11Z")
            pairs  <- pairIds(c)
            raw    <- c.get("/api/unsorted/pairs")
          } yield assertTrue(pairs == List((id(out), id(in))), objects(Some(raw.json)).size == 1)
        },
        test("a purchase and its cancellation on one card are not a pair") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            _      <- half(c, w, w.black, "-300", T)
            _      <- half(c, w, w.black, "300", T)
            pairs  <- pairIds(c)
          } yield assertTrue(pairs.isEmpty)
        },
        test("different amounts or assets are not a pair") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            _      <- half(c, w, w.black, "-1005", T)
            _      <- half(c, w, w.white, "1000", T)
            _      <- half(c, w, w.white, "1005", T, asset = Some(w.usd))
            pairs  <- pairIds(c)
          } yield assertTrue(pairs.isEmpty)
        },
        test("an entry that is not a half is in no pair") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            _      <- half(c, w, w.groceries, "-500", T)
            _      <- half(c, w, w.white, "500", T)
            _      <- create(c, T, List((w.black, w.uah, "-250"), (w.unsorted, w.uah, "125"), (w.unsorted, w.uah, "125")))
            pairs  <- pairIds(c)
          } yield assertTrue(pairs.isEmpty)
        },
        test("halves a day apart are proposed") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-2000", "2026-12-10T14:05:00Z")
            in     <- half(c, w, w.white, "2000", "2026-12-11T14:05:00Z")
            pairs  <- pairIds(c)
          } yield assertTrue(pairs == List((id(out), id(in))))
        },
        test("halves 72 hours apart are proposed and halves 73 hours apart are not, but a member can still merge them") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-2000", "2026-12-10T14:05:00Z")
            near   <- half(c, w, w.white, "2000", "2026-12-13T14:05:00Z")
            far    <- half(c, w, w.privat, "2000", "2026-12-13T15:05:00Z")
            pairs  <- pairIds(c)
            merged <- merge(c, out, far)
          } yield assertTrue(pairs == List((id(out), id(near))), merged.status == Status.Created)
        },
        test("a half with two possible partners is in a pair with each, the closer one first") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            far    <- half(c, w, w.privat, "500", "2026-12-10T20:05:00Z")
            close  <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
            pairs  <- pairIds(c)
          } yield assertTrue(pairs == List((id(out), id(close)), (id(out), id(far))))
        },
        test("pairs come newest outgoing half first") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            o1     <- half(c, w, w.black, "-100", "2026-12-08T10:00:00Z")
            i1     <- half(c, w, w.white, "100", "2026-12-08T10:01:00Z")
            o2     <- half(c, w, w.black, "-200", "2026-12-09T10:00:00Z")
            i2     <- half(c, w, w.white, "200", "2026-12-09T10:01:00Z")
            pairs  <- pairIds(c)
          } yield assertTrue(pairs == List((id(o2), id(i2)), (id(o1), id(i1))))
        },
        test("halves of another wallet are not partners") {
          for {
            routes  <- TestApp.routes()
            (a, wa) <- member(routes, "alice")
            (b, wb) <- member(routes, "bob")
            _       <- half(a, wa, wa.black, "-500", T)
            _       <- half(b, wb, wb.white, "500", T)
            mine    <- pairIds(a)
            theirs  <- pairIds(b)
          } yield assertTrue(mine.isEmpty, theirs.isEmpty)
        },
        test("at most 50 pairs are proposed") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            _      <- ZIO.foreachDiscard(1 to 52) { n =>
              half(c, w, w.black, s"-${100 + n}", f"2026-12-10T10:$n%02d:00Z") *> half(c, w, w.white, s"${100 + n}", f"2026-12-10T10:$n%02d:30Z")
            }
            pairs <- pairIds(c)
          } yield assertTrue(pairs.size == 50, pairs.distinct.size == 50)
        } @@ TestAspect.timeout(120.seconds),
        test("pairs are found behind more candidates than one read holds that turn out not to be pairs") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            old1   <- half(c, w, w.black, "-7001", "2026-12-01T10:00:00Z")
            old1i  <- half(c, w, w.white, "7001", "2026-12-01T10:01:00Z")
            old2   <- half(c, w, w.black, "-7002", "2026-12-01T11:00:00Z")
            old2i  <- half(c, w, w.privat, "7002", "2026-12-01T11:01:00Z")
            _      <- TestSql.execute(
              s"""INSERT INTO entries (wallet_id, id, version, datetime, kind, tags, updated_by, updated_at)
                 |SELECT ${w.wallet}, 5000000000 + n, 1, timestamptz '2026-12-20T10:00:00Z' + (n / 2) * interval '1 minute', 'Other', '{}', 1, now()
                 |FROM generate_series(1, 410) n;
                 |INSERT INTO postings (wallet_id, entry_id, idx, datetime, account_id, asset_id, amount, tags)
                 |SELECT ${w.wallet}, e.id, s.idx, e.datetime, CASE s.idx WHEN 0 THEN ${w.black} ELSE ${w.unsorted} END, ${w.uah},
                 |       CASE WHEN e.id % 2 = 1 THEN -1 ELSE 1 END * (CASE s.idx WHEN 0 THEN 1 ELSE -1 END) * (100 + (e.id - 5000000000 + 1) / 2), '{}'
                 |FROM entries e CROSS JOIN (VALUES (0), (1)) s(idx) WHERE e.id BETWEEN 5000000001 AND 5000000410;""".stripMargin
            )
            pairs <- pairIds(c)
          } yield assertTrue(pairs == List((id(old2), id(old2i)), (id(old1), id(old1i))))
        } @@ TestAspect.timeout(120.seconds)
      ),
      suite("Dismiss a pair")(
        test("a dismissed pair is no longer proposed and both entries stay in the queue") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            in     <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
            r      <- dismiss(c, id(out), id(in))
            again  <- dismiss(c, id(out), id(in))
            pairs  <- pairIds(c)
            queue  <- queueIds(c)
            rows   <- TestSql.count("unsorted_dismissals")
          } yield assertTrue(
            r.status == Status.NoContent,
            again.status == Status.NoContent,
            pairs.isEmpty,
            queue.toSet == Set(id(out), id(in)),
            rows == 1
          )
        },
        test("each half can still be proposed with other partners") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            in     <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
            other  <- half(c, w, w.privat, "500", "2026-12-10T15:00:00Z")
            _      <- dismiss(c, id(out), id(in))
            pairs  <- pairIds(c)
          } yield assertTrue(pairs == List((id(out), id(other))))
        },
        test("a dismissed pair can still be merged") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            in     <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
            _      <- dismiss(c, id(out), id(in))
            merged <- merge(c, out, in)
          } yield assertTrue(merged.status == Status.Created)
        },
        test("entries that are not a pair, in that order, or not found are refused") {
          for {
            routes  <- TestApp.routes()
            (a, wa) <- member(routes, "alice")
            (b, wb) <- member(routes, "bob")
            out     <- half(a, wa, wa.black, "-500", T)
            in      <- half(a, wa, wa.white, "500", T)
            wrong   <- half(a, wa, wa.white, "600", T)
            foreign <- half(b, wb, wb.white, "500", T)
            notPair <- dismiss(a, id(out), id(wrong))
            swapped <- dismiss(a, id(in), id(out))
            same    <- dismiss(a, id(out), id(out))
            missing <- dismiss(a, id(out), "12345")
            other   <- dismiss(a, id(out), id(foreign))
            rows    <- TestSql.count("unsorted_dismissals")
          } yield assertTrue(
            notPair.status == Status.Conflict,
            notPair.str("error").contains("UnsortedPairInvalid"),
            swapped.str("error").contains("UnsortedPairInvalid"),
            same.str("error").contains("UnsortedPairInvalid"),
            missing.status == Status.NotFound,
            missing.str("error").contains("EntryNotFound"),
            other.status == Status.NotFound,
            other.str("error").contains("EntryNotFound"),
            rows == 0
          )
        }
      ),
      suite("Isolation in the database")(
        test("other wallets' merges and dismissals are invisible and cannot be written") {
          for {
            routes  <- TestApp.routes()
            (a, wa) <- member(routes, "alice")
            (b, wb) <- member(routes, "bob")
            mine    <- half(a, wa, wa.black, "-500", T)
            myIn    <- half(a, wa, wa.white, "500", T)
            out     <- half(b, wb, wb.black, "-500", T)
            in      <- half(b, wb, wb.white, "500", T)
            out2    <- half(b, wb, wb.black, "-70", T)
            in2     <- half(b, wb, wb.privat, "70", T)
            _       <- merge(b, out, in)
            _       <- dismiss(b, id(out2), id(in2))
            asA = Map("app.wallet_id" -> wa.wallet)
            asB = Map("app.wallet_id" -> wb.wallet)
            noneA      <- TestSql.asApp(asA)("SELECT count(*)::text FROM entry_merges")
            noneD      <- TestSql.asApp(asA)("SELECT count(*)::text FROM unsorted_dismissals")
            seesM      <- TestSql.asApp(asB)("SELECT count(*)::text FROM entry_merges")
            seesD      <- TestSql.asApp(asB)("SELECT count(*)::text FROM unsorted_dismissals")
            noWallet   <- TestSql.asApp(Map.empty)("SELECT (SELECT count(*) FROM entry_merges) + (SELECT count(*) FROM unsorted_dismissals) || ''")
            mergeIntoB <- TestSql.refusal(asA)(
              s"INSERT INTO entry_merges VALUES (${wb.wallet}, ${id(out2)}, 1, 1, 1, false, 1, now())"
            )
            dismissIntoB <- TestSql.refusal(asA)(s"INSERT INTO unsorted_dismissals VALUES (${wb.wallet}, ${id(out2)}, ${id(in2)})")
            ownRow       <- TestSql.refusal(asA)(s"INSERT INTO unsorted_dismissals VALUES (${wa.wallet}, ${id(mine)}, ${id(myIn)})")
            foreignMerge <- TestSql.refusal(asA)(s"INSERT INTO entry_merges VALUES (${wa.wallet}, ${id(out)}, 1, 1, 1, false, 1, now())")
          } yield assertTrue(
            noneA == List("0"),
            noneD == List("0"),
            seesM == List("1"),
            seesD == List("1"),
            noWallet == List("0"),
            mergeIntoB.exists(_.state == TestSql.PolicyViolation),
            dismissIntoB.exists(_.state == TestSql.PolicyViolation),
            ownRow.isEmpty,
            foreignMerge.exists(_.state == "23503")
          )
        },
        test("deleting an entry removes its merge and leaves the dismissals") {
          for {
            routes    <- TestApp.routes()
            (c, w)    <- member(routes, "alice")
            out       <- half(c, w, w.black, "-500", T)
            in        <- half(c, w, w.white, "500", T)
            other     <- half(c, w, w.privat, "500", T)
            _         <- dismiss(c, id(out), id(other))
            m         <- merge(c, out, in)
            gone      <- c.delete(s"/api/entries/${id(out)}?version=${versionOf(m)}")
            merges    <- TestSql.count("entry_merges")
            dismissed <- TestSql.count("unsorted_dismissals")
          } yield assertTrue(gone.status == Status.NoContent, merges == 0, dismissed == 1)
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
