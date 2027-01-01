package online.walletstate.wallets

import online.walletstate.common.context.{TokenType, WalletContext}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{Snowflake, UserId, WalletId}
import online.walletstate.common.values.Tags
import online.walletstate.testkit.ApiFixtures.{field, id, objects, violated}
import online.walletstate.testkit.{TestApp, TestPostgres, TestSql}
import online.walletstate.wallets.UnsortedFixtures.*
import online.walletstate.wallets.api.{AccountId, Amount, AssetId, EntryId}
import online.walletstate.wallets.entries.domain.{EntryData, EntryUnbalanced, EntryVersionConflict, Posting}
import online.walletstate.wallets.entries.domain.EntryNotFound
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object UnsortedMergeSpec extends ZIOSpecDefault {

  private val T = "2026-12-10T14:05:00Z"

  private def userOf(c: TestApp.Caller): Task[String] = c.get("/api/auth/session").map(_.str("user", "id").get)

  private def keyOf(w: World, account: String, asset: String = ""): String = s"$account ${if (asset.isEmpty) w.uah else asset}"

  private def own(w: World)(m: Map[String, BigDecimal]): List[BigDecimal] =
    List(w.black, w.white, w.unsorted).map(a => m.getOrElse(keyOf(w, a), BigDecimal(0)))

  def spec =
    (suite("Merging and undoing")(
      suite("Merge a pair")(
        test("a member merges a proposed pair: the first entry becomes the transfer at version 2 and the queue is empty") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z", Some("На білу картку"))
            in     <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z", Some("З чорної картки"))
            r      <- merge(c, out, in)
            queue  <- queueIds(c)
            pairs  <- pairIds(c)
            gone   <- entry(c, id(in))
            kept   <- entry(c, id(out))
          } yield assertTrue(
            r.status == Status.Created,
            r.str("id").contains(id(out)),
            versionOf(r) == 2,
            r.str("kind").contains("Transfer"),
            r.str("description").contains("На білу картку"),
            r.str("datetime").contains("2026-12-10T14:05:00Z"),
            lines(r) == List(s"${w.black} ${w.uah} -500", s"${w.white} ${w.uah} 500"),
            queue.isEmpty,
            pairs.isEmpty,
            gone.status == Status.NotFound,
            kept.status == Status.Ok
          )
        },
        test("the history of the transfer holds version 1 as imported and the incoming entry's ends with its deletion") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            in     <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
            _      <- merge(c, out, in)
            first  <- atVersion(c, id(out), 1)
            outV   <- versionsOf(c, id(out))
            inV    <- versionsOf(c, id(in))
            last   <- atVersion(c, id(in), 1)
          } yield assertTrue(
            first.map(e => lines(Some(e))).contains(List(s"${w.black} ${w.uah} -500", s"${w.unsorted} ${w.uah} 500")),
            outV == List((2, false), (1, false)),
            inV == List((2, true), (1, false)),
            last.map(e => lines(Some(e))).contains(List(s"${w.white} ${w.uah} 500", s"${w.unsorted} ${w.uah} -500"))
          )
        },
        test("the balances of the cards and of Unsorted stay") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            before <- balances(c)
            _      <- merge(c, out, in)
            after  <- balances(c)
          } yield assertTrue(own(w)(before) == List(BigDecimal(-500), BigDecimal(500), BigDecimal(0)), own(w)(after) == own(w)(before))
        },
        test("the merged transfer is not a half: it is proposed in no pair and cannot be merged again") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            other  <- half(c, w, w.privat, "-500", T)
            m      <- merge(c, out, in)
            pairs  <- pairIds(c)
            again  <- merge(c, other, m)
          } yield assertTrue(pairs.isEmpty, again.status == Status.Conflict, again.str("error").contains("UnsortedPairInvalid"))
        },
        test("the dates may be any distance apart") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            in     <- half(c, w, w.white, "500", "2026-11-05T09:00:00Z")
            pairs  <- pairIds(c)
            r      <- merge(c, out, in)
          } yield assertTrue(pairs.isEmpty, r.status == Status.Created, r.str("datetime").contains("2026-12-10T14:05:00Z"))
        },
        test("a stale version is refused and both entries are unchanged") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            edited <- redescribe(c, in, "Змінено")
            r      <- merge(c, out, in)
            now    <- entry(c, id(in))
            kept   <- entry(c, id(out))
            queue  <- queueIds(c)
            rows   <- TestSql.count("entry_merges")
          } yield assertTrue(
            edited.status == Status.Ok,
            r.status == Status.Conflict,
            r.str("error").contains("EntryVersionConflict"),
            versionOf(now) == 2,
            versionOf(kept) == 1,
            queue.toSet == Set(id(out), id(in)),
            rows == 0
          )
        },
        test("halves that are not a pair are refused and both entries are unchanged") {
          for {
            routes  <- TestApp.routes()
            (c, w)  <- member(routes, "alice")
            out     <- half(c, w, w.black, "-500", T)
            in      <- half(c, w, w.white, "500", T)
            other   <- half(c, w, w.white, "600", T)
            notPair <- merge(c, out, other)
            swapped <- merge(c, in, out)
            same    <- merge(c, out, out)
            queue   <- queueIds(c)
            rows    <- TestSql.count("entry_merges")
            kept    <- entry(c, id(out))
          } yield assertTrue(
            notPair.status == Status.Conflict,
            notPair.str("error").contains("UnsortedPairInvalid"),
            notPair.at("details", "outgoing").contains(Json.Str(id(out))),
            swapped.str("error").contains("UnsortedPairInvalid"),
            same.str("error").contains("UnsortedPairInvalid"),
            queue.size == 3,
            rows == 0,
            versionOf(kept) == 1
          )
        },
        test("a retired account in a half does not prevent a merge") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            _      <- c.post(s"/api/accounts/${w.white}/retire")
            r      <- merge(c, out, in)
          } yield assertTrue(r.status == Status.Created, lines(r) == List(s"${w.black} ${w.uah} -500", s"${w.white} ${w.uah} 500"))
        },
        test("a retired subject on a half does not prevent a merge and stays on its posting") {
          for {
            routes  <- TestApp.routes()
            (c, w)  <- member(routes, "alice")
            subject <- c.post("/api/subjects", """{"name":"Квартира","tags":[]}""").map(id)
            out     <- c.post(
              "/api/entries",
              s"""{"datetime":"$T","tags":[],"postings":[{"account":"${w.black}","asset":"${w.uah}","amount":"-500","subject":"$subject","tags":[]},${posting(
                  w.unsorted,
                  w.uah,
                  "500"
                )}]}"""
            )
            in <- half(c, w, w.white, "500", T)
            _  <- c.post(s"/api/subjects/$subject/retire")
            r  <- merge(c, out, in)
          } yield assertTrue(
            r.status == Status.Created,
            objects(r.at("postings")).flatMap(field(_, "subject")) == List(subject)
          )
        },
        test("a fee on one half is kept") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- create(
              c,
              T,
              List((w.black, w.uah, "-1000"), (w.unsorted, w.uah, "1000"), (w.black, w.uah, "-5"), (w.fees, w.uah, "5")),
              kind = Some("Other")
            )
            in <- half(c, w, w.white, "1000", T)
            r  <- merge(c, out, in)
          } yield assertTrue(
            lines(r) == List(s"${w.black} ${w.uah} -1000", s"${w.black} ${w.uah} -5", s"${w.fees} ${w.uah} 5", s"${w.white} ${w.uah} 1000")
          )
        },
        test("the incoming description is taken when the outgoing entry has none, and the tags of both are kept") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T, tags = List(("a", "out"), ("b", "out")))
            in     <- half(c, w, w.white, "500", T, Some("З чорної картки"), tags = List(("b", "in"), ("c", "in")))
            r      <- merge(c, out, in)
          } yield assertTrue(
            r.str("description").contains("З чорної картки"),
            objects(r.at("tags")).map(t => field(t, "key").get -> field(t, "value").get) == List("a" -> "out", "b" -> "out", "c" -> "in")
          )
        },
        test("an entry of another wallet is not found and nothing changes") {
          for {
            routes  <- TestApp.routes()
            (a, wa) <- member(routes, "alice")
            (b, wb) <- member(routes, "bob")
            mine    <- half(a, wa, wa.black, "-500", T)
            theirs  <- half(b, wb, wb.white, "500", T)
            r       <- merge(a, mine, theirs)
            reverse <- merge(a, theirs, mine)
            queueA  <- queueIds(a)
            queueB  <- queueIds(b)
            rows    <- TestSql.count("entry_merges")
          } yield assertTrue(
            r.status == Status.NotFound,
            r.str("error").contains("EntryNotFound"),
            reverse.status == Status.NotFound,
            queueA == List(id(mine)),
            queueB == List(id(theirs)),
            rows == 0
          )
        },
        test("bad versions are reported on their fields") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- c.post("/api/unsorted/merges", mergeBody("""{"entry":"1","version":0}""", """{"entry":"2","version":-1}"""))
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r).toSet == Set("outgoing.version", "incoming.version")
          )
        },
        test("two members merging one pair at the same time write one transfer and the other request fails with a declared error") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            rs     <- ZIO.foreachPar(1 to 4)(_ => merge(c, out, in))
            rows   <- TestSql.count("entry_merges")
            n      <- TestSql.count("entries")
            now    <- entry(c, id(out))
          } yield assertTrue(
            rs.count(_.status == Status.Created) == 1,
            rs.filterNot(_.status == Status.Created).forall(r => Set("EntryNotFound", "EntryVersionConflict").exists(r.str("error").contains)),
            rows == 1,
            n == 1,
            versionOf(now) == 2
          )
        } @@ TestAspect.repeats(5),
        test("merges that share an entry do not wait for each other") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            a      <- half(c, w, w.white, "500", T)
            b      <- half(c, w, w.privat, "500", T)
            rs     <- ZIO.foreachPar(List((out, a), (out, b), (out, a), (out, b)))((x, y) => merge(c, x, y))
          } yield assertTrue(rs.count(_.status == Status.Created) == 1, rs.size == 4)
        } @@ TestAspect.timeout(60.seconds) @@ TestAspect.repeats(5)
      ),
      suite("Dismissals and concurrent merges")(
        test("a dismissal outlives another merge of one of its halves and its undo") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            a      <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            b      <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
            _      <- dismiss(c, id(a), id(b))
            other  <- half(c, w, w.privat, "-500", "2026-12-10T14:07:00Z")
            m      <- merge(c, other, b)
            gone   <- pairIds(c)
            u      <- undo(c, id(other), versionOf(m))
            pairs  <- pairIds(c)
            rows   <- TestSql.count("unsorted_dismissals")
          } yield assertTrue(
            m.status == Status.Created,
            gone.isEmpty,
            u.status == Status.Ok,
            !pairs.contains((id(a), id(b))),
            pairs.isEmpty,
            rows == 2
          )
        },
        test("a dismissal made after an undone merge outlives a merge of one half with another") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            a      <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
            b      <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
            first  <- merge(c, a, b)
            _      <- undo(c, id(a), versionOf(first))
            other  <- half(c, w, w.privat, "-500", "2026-12-10T14:07:00Z")
            now    <- entry(c, id(b))
            m      <- merge(c, other, now)
            _      <- undo(c, id(other), versionOf(m))
            pairs  <- pairIds(c)
          } yield assertTrue(m.status == Status.Created, !pairs.contains((id(a), id(b))))
        },
        test("dismissing and merging one pair at the same time ends only in declared outcomes") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            rs     <- ZIO.foreachPar(1 to 8)(n =>
              if (n % 2 == 0) merge(c, out, in).map(r => ("merge", r)) else dismiss(c, id(out), id(in)).map(r => ("dismiss", r))
            )
            merges     = rs.filter(_._1 == "merge").map(_._2)
            dismissals = rs.filter(_._1 == "dismiss").map(_._2)
            n <- TestSql.count("entries")
          } yield assertTrue(
            merges.count(_.status == Status.Created) == 1,
            merges.filterNot(_.status == Status.Created).forall(r => Set("EntryNotFound", "EntryVersionConflict").exists(r.str("error").contains)),
            dismissals.forall(r => r.status == Status.NoContent || r.str("error").contains("EntryNotFound")),
            n == 1
          )
        } @@ TestAspect.timeout(60.seconds) @@ TestAspect.repeats(5)
      ),
      suite("Merged transfers")(
        test("a merge is listed with its transfer, the incoming id and who merged and when, the latest first") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            user   <- userOf(c)
            o1     <- half(c, w, w.black, "-100", "2026-12-08T10:00:00Z")
            i1     <- half(c, w, w.white, "100", "2026-12-08T10:00:00Z")
            o2     <- half(c, w, w.black, "-200", "2026-12-09T10:00:00Z")
            i2     <- half(c, w, w.white, "200", "2026-12-09T10:00:00Z")
            _      <- merge(c, o1, i1)
            _      <- TestClock.adjust(1.minute)
            _      <- merge(c, o2, i2)
            all    <- mergeEntries(c)
          } yield assertTrue(
            all.size == 2,
            all.map(m => m.get("entry").collect { case e: Json.Obj => field(e, "id").get }) == List(Some(id(o2)), Some(id(o1))),
            all.flatMap(field(_, "absorbed")) == List(id(i2), id(i1)),
            all.flatMap(_.get("automatic")) == List(Json.Bool(false), Json.Bool(false)),
            all.flatMap(field(_, "mergedBy")).forall(_ == user),
            all.flatMap(field(_, "mergedAt")).size == 2
          )
        },
        test("the merge a half belongs to is found by either entry's id") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            o1     <- half(c, w, w.black, "-100", T)
            i1     <- half(c, w, w.white, "100", T)
            o2     <- half(c, w, w.black, "-200", T)
            i2     <- half(c, w, w.white, "200", T)
            _      <- merge(c, o1, i1)
            _      <- merge(c, o2, i2)
            byIn   <- mergeEntries(c, s"?of=${id(i1)}")
            byOut  <- mergeEntries(c, s"?of=${id(o1)}")
            none   <- mergeEntries(c, "?of=12345")
            bad    <- c.get("/api/unsorted/merges?of=zzz&limit=0")
          } yield assertTrue(
            byIn.size == 1,
            byIn.flatMap(field(_, "absorbed")) == List(id(i1)),
            byOut.size == 1,
            none.isEmpty,
            bad.str("error").contains("ValidationFailed"),
            violated(bad).toSet == Set("of", "limit")
          )
        },
        test("merges are paged both ways") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            outs   <- ZIO.foreach(1 to 3) { n =>
              for {
                o <- half(c, w, w.black, s"-${n * 10}", T)
                i <- half(c, w, w.white, s"${n * 10}", T)
                _ <- merge(c, o, i)
                _ <- TestClock.adjust(1.minute)
              } yield id(o)
            }
            page1 <- c.get("/api/unsorted/merges?limit=2")
            page2 <- c.get(s"/api/unsorted/merges?limit=2&cursor=${page1.str("next").get}")
            back  <- c.get(s"/api/unsorted/merges?limit=2&cursor=${page2.str("prev").get}")
            ids = (r: online.walletstate.testkit.TestResponse) =>
              objects(r.at("items")).flatMap(_.get("entry").collect { case e: Json.Obj => field(e, "id").get })
          } yield assertTrue(
            ids(page1) == List(outs(2), outs(1)),
            ids(page2) == List(outs(0)),
            page2.at("next").contains(Json.Null),
            ids(back) == ids(page1)
          )
        },
        test("other wallets' merges are not seen") {
          for {
            routes   <- TestApp.routes()
            (a, _)   <- member(routes, "alice")
            (b, wb)  <- member(routes, "bob")
            o        <- half(b, wb, wb.black, "-100", T)
            i        <- half(b, wb, wb.white, "100", T)
            _        <- merge(b, o, i)
            mine     <- mergeEntries(a)
            ofTheirs <- mergeEntries(a, s"?of=${id(i)}")
            theirs   <- mergeEntries(b)
          } yield assertTrue(mine.isEmpty, ofTheirs.isEmpty, theirs.size == 1)
        },
        test("a merge is gone once it is undone or its transfer is deleted") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            o1     <- half(c, w, w.black, "-100", T)
            i1     <- half(c, w, w.white, "100", T)
            o2     <- half(c, w, w.black, "-200", T)
            i2     <- half(c, w, w.white, "200", T)
            m1     <- merge(c, o1, i1)
            m2     <- merge(c, o2, i2)
            both   <- mergeEntries(c)
            _      <- undo(c, id(o1), versionOf(m1))
            one    <- mergeEntries(c)
            _      <- c.delete(s"/api/entries/${id(o2)}?version=${versionOf(m2)}")
            none   <- mergeEntries(c)
          } yield assertTrue(both.size == 2, one.size == 1, none.isEmpty)
        }
      ),
      suite("Undo a merge")(
        test("an undone merge restores both halves under their ids with their contents, as new versions, in the queue and not proposed again") {
          for {
            routes    <- TestApp.routes()
            (c, w)    <- member(routes, "alice")
            out       <- half(c, w, w.black, "-500", "2026-12-10T14:05:10Z", Some("На білу картку"), tags = List(("k", "v")))
            in        <- half(c, w, w.white, "500", "2026-12-10T14:05:11Z", Some("З чорної картки"))
            m         <- merge(c, out, in)
            r         <- undo(c, id(out), versionOf(m))
            queue     <- queueIds(c)
            pairs     <- pairIds(c)
            merges    <- mergeEntries(c)
            outNow    <- entry(c, id(out))
            inNow     <- entry(c, id(in))
            outV      <- versionsOf(c, id(out))
            inV       <- versionsOf(c, id(in))
            dismissed <- TestSql.count("unsorted_dismissals")
            rows      <- TestSql.count("entry_merges")
            sameAs = (before: online.walletstate.testkit.TestResponse, after: online.walletstate.testkit.TestResponse) =>
              List("datetime", "description", "kind", "tags", "postings").forall(f => before.at(f) == after.at(f))
          } yield assertTrue(
            r.status == Status.Ok,
            r.at("outgoing", "id").contains(Json.Str(id(out))),
            r.at("incoming", "id").contains(Json.Str(id(in))),
            r.at("outgoing", "version").contains(Json.Num(3)),
            r.at("incoming", "version").contains(Json.Num(3)),
            versionOf(outNow) == 3,
            versionOf(inNow) == 3,
            sameAs(out, outNow),
            sameAs(in, inNow),
            queue.toSet == Set(id(out), id(in)),
            pairs.isEmpty,
            merges.isEmpty,
            outV == List((3, false), (2, false), (1, false)),
            inV == List((3, false), (2, true), (1, false)),
            dismissed == 1,
            rows == 0
          )
        },
        test("later changes to the transfer stay only in its history") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T, Some("На білу картку"))
            in     <- half(c, w, w.white, "500", T)
            m      <- merge(c, out, in)
            edited <- redescribe(c, m, "Змінено після об'єднання")
            r      <- undo(c, id(out), versionOf(edited))
            now    <- entry(c, id(out))
            third  <- atVersion(c, id(out), 3)
          } yield assertTrue(
            versionOf(edited) == 3,
            r.status == Status.Ok,
            versionOf(now) == 4,
            now.str("description").contains("На білу картку"),
            lines(now) == List(s"${w.black} ${w.uah} -500", s"${w.unsorted} ${w.uah} 500"),
            third.flatMap(e => field(e, "description")).contains("Змінено після об'єднання")
          )
        },
        test("an account retired since does not prevent the undo") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            m      <- merge(c, out, in)
            _      <- c.post(s"/api/accounts/${w.white}/retire")
            r      <- undo(c, id(out), versionOf(m))
            queue  <- queueIds(c)
          } yield assertTrue(r.status == Status.Ok, queue.toSet == Set(id(out), id(in)))
        },
        test("an entry that is not a merge, a deleted transfer and another wallet's transfer are not found") {
          for {
            routes   <- TestApp.routes()
            (a, wa)  <- member(routes, "alice")
            (b, wb)  <- member(routes, "bob")
            plain    <- create(a, T, List((wa.black, wa.uah, "-5"), (wa.groceries, wa.uah, "5")), kind = Some("Transfer"))
            out      <- half(a, wa, wa.black, "-500", T)
            in       <- half(a, wa, wa.white, "500", T)
            m        <- merge(a, out, in)
            bo       <- half(b, wb, wb.black, "-500", T)
            bi       <- half(b, wb, wb.white, "500", T)
            bm       <- merge(b, bo, bi)
            ordinary <- undo(a, id(plain), 1)
            unknown  <- undo(a, "12345", 1)
            foreign  <- undo(a, id(bo), versionOf(bm))
            _        <- a.delete(s"/api/entries/${id(out)}?version=${versionOf(m)}")
            deleted  <- undo(a, id(out), versionOf(m))
          } yield assertTrue(
            ordinary.status == Status.NotFound,
            ordinary.str("error").contains("UnsortedMergeNotFound"),
            unknown.str("error").contains("UnsortedMergeNotFound"),
            foreign.str("error").contains("UnsortedMergeNotFound"),
            deleted.status == Status.NotFound,
            deleted.str("error").contains("UnsortedMergeNotFound")
          )
        },
        test("a stale version is refused and the merge stays") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            m      <- merge(c, out, in)
            r      <- undo(c, id(out), 1)
            rows   <- TestSql.count("entry_merges")
            now    <- entry(c, id(out))
          } yield assertTrue(
            r.status == Status.Conflict,
            r.str("error").contains("EntryVersionConflict"),
            rows == 1,
            versionOf(now) == versionOf(m)
          )
        },
        test("a bad version is reported") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- c.post("/api/unsorted/merges/12345/undo", """{"version":0}""")
          } yield assertTrue(r.str("error").contains("ValidationFailed"), violated(r) == List("version"))
        },
        test("the same pair can be merged and undone again, the versions going on") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            m1     <- merge(c, out, in)
            u1     <- undo(c, id(out), versionOf(m1))
            outNow <- entry(c, id(out))
            inNow  <- entry(c, id(in))
            m2     <- merge(c, outNow, inNow)
            u2     <- undo(c, id(out), versionOf(m2))
            outV   <- versionsOf(c, id(out))
            inV    <- versionsOf(c, id(in))
          } yield assertTrue(
            u1.status == Status.Ok,
            m2.status == Status.Created,
            u2.status == Status.Ok,
            outV.map(_._1) == List(5, 4, 3, 2, 1),
            inV == List((5, false), (4, true), (3, false), (2, true), (1, false))
          )
        },
        test("two undos at the same time restore the halves once") {
          for {
            routes <- TestApp.routes()
            (c, w) <- member(routes, "alice")
            out    <- half(c, w, w.black, "-500", T)
            in     <- half(c, w, w.white, "500", T)
            m      <- merge(c, out, in)
            rs     <- ZIO.foreachPar(1 to 4)(_ => undo(c, id(out), versionOf(m)))
            n      <- TestSql.count("entries")
            inV    <- versionsOf(c, id(in))
          } yield assertTrue(
            rs.count(_.status == Status.Ok) == 1,
            rs.filterNot(_.status == Status.Ok).forall(r => Set("EntryVersionConflict", "UnsortedMergeNotFound").exists(r.str("error").contains)),
            n == 2,
            inV == List((3, false), (2, true), (1, false))
          )
        } @@ TestAspect.repeats(5)
      ),
      suite("Entries service in the caller's transaction")(
        test("replacing without the reference checks takes contents with a retired account that an update refuses, and keeps the balance rule") {
          for {
            routes          <- TestApp.routes()
            (c, w)          <- member(routes, "alice")
            old             <- c.post("/api/accounts", s"""{"type":"Asset","name":"Стара","supportedAssets":[],"tags":[]}""").map(id)
            e               <- create(c, T, List((w.black, w.uah, "-5"), (w.groceries, w.uah, "5")))
            _               <- c.post(s"/api/accounts/$old/retire")
            refused         <- c.put(s"/api/entries/${id(e)}", entryBody(T, List((old, w.uah, "-5"), (w.groceries, w.uah, "5")), version = Some(1)))
            (entries, _, _) <- TestApp.unsortedServices
            quill           <- ZIO.service[WalletStateQuill]
            data       = dataOf(T, (old, w.uah, "-5"), (w.groceries, w.uah, "5"))
            unbalanced = dataOf(T, (w.black, w.uah, "-5"), (w.groceries, w.uah, "6"))
            replaced <- quill.inWallet(entries.replaceUncheckedInTransaction(entryId(id(e)), 1, data)).provideLayer(ctx(w.wallet)).either
            conflict <- quill.inWallet(entries.replaceUncheckedInTransaction(entryId(id(e)), 1, data)).provideLayer(ctx(w.wallet)).either
            missing  <- quill.inWallet(entries.replaceUncheckedInTransaction(entryId("12345"), 1, data)).provideLayer(ctx(w.wallet)).either
            bad      <- quill.inWallet(entries.replaceUncheckedInTransaction(entryId(id(e)), 2, unbalanced)).provideLayer(ctx(w.wallet)).either
            now      <- entry(c, id(e))
            history  <- versionsOf(c, id(e))
          } yield assertTrue(
            refused.status == Status.Conflict,
            refused.str("error").contains("EntryAccountRetired"),
            replaced.exists(r => r.version == 2 && r.postings.map(_.account) == List(account(old), account(w.groceries))),
            conflict.left.exists(_.isInstanceOf[EntryVersionConflict]),
            missing.left.exists(_.isInstanceOf[EntryNotFound]),
            bad.left.exists(_.isInstanceOf[EntryUnbalanced]),
            versionOf(now) == 2,
            history == List((2, false), (1, false))
          )
        },
        test("deleting in a transaction leaves the history as a delete does, and the delete rolls back with its transaction") {
          for {
            routes          <- TestApp.routes()
            (c, w)          <- member(routes, "alice")
            a               <- create(c, T, List((w.black, w.uah, "-5"), (w.groceries, w.uah, "5")))
            b               <- create(c, T, List((w.black, w.uah, "-6"), (w.groceries, w.uah, "6")))
            (entries, _, _) <- TestApp.unsortedServices
            quill           <- ZIO.service[WalletStateQuill]
            _               <- c.delete(s"/api/entries/${id(a)}?version=1")
            stale           <- quill.inWallet(entries.deleteInTransaction(entryId(id(b)), 2)).provideLayer(ctx(w.wallet)).either
            done            <- quill.inWallet(entries.deleteInTransaction(entryId(id(b)), 1)).provideLayer(ctx(w.wallet)).either
            rolled          <- quill
              .inWallet(
                entries.deleteInTransaction(entryId(id(b)), 1) *> ZIO.fail("later step failed")
              )
              .provideLayer(ctx(w.wallet))
              .either
            aV   <- versionsOf(c, id(a))
            bV   <- versionsOf(c, id(b))
            gone <- entry(c, id(b))
          } yield assertTrue(
            stale.left.exists(_.isInstanceOf[EntryVersionConflict]),
            done.isRight,
            rolled.isLeft,
            aV == bV,
            bV == List((2, true), (1, false)),
            gone.status == Status.NotFound
          )
        },
        test("restoring brings a deleted entry back at the version after its deletion marker, the history kept") {
          for {
            routes          <- TestApp.routes()
            (c, w)          <- member(routes, "alice")
            e               <- create(c, T, List((w.black, w.uah, "-5"), (w.groceries, w.uah, "5")), Some("Кава"), Some("Spending"))
            (entries, _, _) <- TestApp.unsortedServices
            quill           <- ZIO.service[WalletStateQuill]
            _               <- c.delete(s"/api/entries/${id(e)}?version=1")
            data = dataOf(T, (w.black, w.uah, "-5"), (w.groceries, w.uah, "5"))
            restored <- quill.inWallet(entries.restoreInTransaction(entryId(id(e)), data)).provideLayer(ctx(w.wallet)).either
            now      <- entry(c, id(e))
            history  <- versionsOf(c, id(e))
            bal      <- balances(c)
          } yield assertTrue(
            restored.exists(r => r.version == 3 && r.id == entryId(id(e))),
            now.status == Status.Ok,
            versionOf(now) == 3,
            lines(now) == List(s"${w.black} ${w.uah} -5", s"${w.groceries} ${w.uah} 5"),
            history == List((3, false), (2, true), (1, false)),
            bal.get(keyOf(w, w.black)).contains(BigDecimal(-5))
          )
        },
        test("restoring refuses contents that do not balance and an entry that was not deleted") {
          for {
            routes          <- TestApp.routes()
            (c, w)          <- member(routes, "alice")
            gone            <- create(c, T, List((w.black, w.uah, "-5"), (w.groceries, w.uah, "5")))
            live            <- create(c, T, List((w.black, w.uah, "-6"), (w.groceries, w.uah, "6")))
            (entries, _, _) <- TestApp.unsortedServices
            quill           <- ZIO.service[WalletStateQuill]
            _               <- c.delete(s"/api/entries/${id(gone)}?version=1")
            bad  = dataOf(T, (w.black, w.uah, "-5"), (w.groceries, w.uah, "7"))
            good = dataOf(T, (w.black, w.uah, "-6"), (w.groceries, w.uah, "6"))
            unbalanced <- quill.inWallet(entries.restoreInTransaction(entryId(id(gone)), bad)).provideLayer(ctx(w.wallet)).either
            notDeleted <- quill.inWallet(entries.restoreInTransaction(entryId(id(live)), good)).provideLayer(ctx(w.wallet)).exit
            unknown    <- quill.inWallet(entries.restoreInTransaction(entryId("12345"), good)).provideLayer(ctx(w.wallet)).exit
            stillGone  <- entry(c, id(gone))
            liveNow    <- entry(c, id(live))
          } yield assertTrue(
            unbalanced.left.exists(_.isInstanceOf[EntryUnbalanced]),
            notDeleted.isFailure,
            unknown.isFailure,
            stillGone.status == Status.NotFound,
            versionOf(liveNow) == 1
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)

  private def ctx(wallet: String) =
    ZLayer.succeed(
      WalletContext(UserId.fromLong(1L), WalletId.parse(wallet).toOption.get, TokenType.Cookie, Instant.EPOCH, Instant.EPOCH)
    )

  private def entryId(s: String): EntryId   = EntryId.parse(s).toOption.get
  private def account(s: String): AccountId = AccountId.parse(s).toOption.get
  private def asset(s: String): AssetId     = AssetId.parse(s).toOption.get

  private def dataOf(at: String, postings: (String, String, String)*): EntryData =
    EntryData(
      Instant.parse(at),
      None,
      None,
      Tags.empty,
      postings.toList.map((a, s, n) => Posting(account(a), asset(s), Amount.unchecked(BigDecimal(n)), None, Tags.empty))
    )
}
