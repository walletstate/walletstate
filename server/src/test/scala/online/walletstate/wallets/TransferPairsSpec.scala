package online.walletstate.wallets

import online.walletstate.common.context.{TokenType, WalletContext}
import online.walletstate.common.ids.{Snowflake, UserId, WalletId}
import online.walletstate.testkit.ApiFixtures.{field, id}
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import online.walletstate.wallets.UnsortedFixtures.*
import online.walletstate.wallets.api.{EntryId, EntryRevision, TransferCandidate, TransferPairs}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object TransferPairsSpec extends ZIOSpecDefault {

  private def ctx(wallet: String) =
    ZLayer.succeed(WalletContext(UserId.fromLong(7L), WalletId.parse(wallet).toOption.get, TokenType.Cookie, Instant.EPOCH, Instant.EPOCH))

  private def entryId(s: String): EntryId = EntryId.parse(s).toOption.get

  private def candidate(out: TestResponse, in: TestResponse): TransferCandidate =
    TransferCandidate(EntryRevision(entryId(id(out)), versionOf(out)), EntryRevision(entryId(id(in)), versionOf(in)))

  private def sole(ports: TransferPairs, w: World, e: TestResponse) = ports.soleCandidate(entryId(id(e))).provideLayer(ctx(w.wallet))

  private def merged(ports: TransferPairs, w: World, c: TransferCandidate) = ports.merge(c).provideLayer(ctx(w.wallet))

  def spec =
    (suite("Port of the automatic merge")(
      test("the one partner of an entry is found from either half, with both versions") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:10Z")
          in            <- half(c, w, w.white, "500", "2026-12-10T14:05:11Z")
          (_, _, ports) <- TestApp.unsortedServices
          fromOut       <- sole(ports, w, out)
          fromIn        <- sole(ports, w, in)
        } yield assertTrue(fromOut.contains(candidate(out, in)), fromIn == fromOut)
      },
      test("halves ten minutes apart are a candidate and eleven are not") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
          ten           <- half(c, w, w.white, "500", "2026-12-10T14:15:00Z")
          other         <- half(c, w, w.black, "-70", "2026-12-10T14:05:00Z")
          eleven        <- half(c, w, w.white, "70", "2026-12-10T14:16:00Z")
          (_, _, ports) <- TestApp.unsortedServices
          a             <- sole(ports, w, out)
          b             <- sole(ports, w, other)
          before        <- half(c, w, w.black, "-90", "2026-12-10T14:05:00Z")
          early         <- half(c, w, w.white, "90", "2026-12-10T13:55:00Z")
          d             <- sole(ports, w, before)
        } yield assertTrue(a.contains(candidate(out, ten)), b.isEmpty, eleven.status == Status.Created, d.contains(candidate(before, early)))
      },
      test("two candidates for the entry, or for its partner, mean none") {
        for {
          routes <- TestApp.routes()
          (c, w) <- member(routes, "alice")
          out    <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
          a      <- half(c, w, w.white, "500", "2026-12-10T14:04:00Z")
          p      <- half(c, w, w.privat, "500", "2026-12-10T14:06:00Z")
          // the partner of x has another partner z, which is more than ten minutes from x
          x             <- half(c, w, w.black, "-70", "2026-12-10T14:05:00Z")
          y             <- half(c, w, w.white, "70", "2026-12-10T14:09:30Z")
          z             <- half(c, w, w.privat, "-70", "2026-12-10T14:16:00Z")
          (_, _, ports) <- TestApp.unsortedServices
          twoForOut     <- sole(ports, w, out)
          twoForIn      <- sole(ports, w, a)
          forX          <- sole(ports, w, x)
          forZ          <- sole(ports, w, z)
          forY          <- sole(ports, w, y)
        } yield assertTrue(twoForOut.isEmpty, twoForIn.isEmpty, p.status == Status.Created, forX.isEmpty, forY.isEmpty, forZ.isEmpty)
      },
      test("an edited half, a dismissed pair, a merged transfer and an entry that is not a half have no candidate") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
          in            <- half(c, w, w.white, "500", "2026-12-10T14:05:30Z")
          out2          <- half(c, w, w.black, "-70", "2026-12-10T14:05:00Z")
          in2           <- half(c, w, w.white, "70", "2026-12-10T14:05:30Z")
          out3          <- half(c, w, w.black, "-30", "2026-12-10T14:05:00Z")
          in3           <- half(c, w, w.white, "30", "2026-12-10T14:05:30Z")
          spend         <- create(c, "2026-12-10T14:05:00Z", List((w.black, w.uah, "-9"), (w.groceries, w.uah, "9")))
          edited        <- redescribe(c, in, "Змінено")
          _             <- dismiss(c, id(out2), id(in2))
          m3            <- merge(c, out3, in3)
          (_, _, ports) <- TestApp.unsortedServices
          afterEdit     <- sole(ports, w, out)
          dismissed     <- sole(ports, w, out2)
          transfer      <- sole(ports, w, m3)
          notHalf       <- sole(ports, w, spend)
          unknown       <- ports.soleCandidate(entryId("12345")).provideLayer(ctx(w.wallet))
        } yield assertTrue(edited.status == Status.Ok, afterEdit.isEmpty, dismissed.isEmpty, transfer.isEmpty, notHalf.isEmpty, unknown.isEmpty)
      },
      test("a dismissed pair still counts as another candidate, so the entry and a new partner are only proposed") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
          first         <- half(c, w, w.white, "500", "2026-12-10T14:05:30Z")
          _             <- dismiss(c, id(out), id(first))
          second        <- half(c, w, w.privat, "500", "2026-12-10T14:06:00Z")
          (_, _, ports) <- TestApp.unsortedServices
          forOut        <- sole(ports, w, out)
          forSecond     <- sole(ports, w, second)
          forFirst      <- sole(ports, w, first)
          done          <- merged(ports, w, candidate(out, second))
          rows          <- TestSql.count("entry_merges")
          pairs         <- pairIds(c)
        } yield assertTrue(forOut.isEmpty, forSecond.isEmpty, forFirst.isEmpty, !done, rows == 0, pairs == List((id(out), id(second))))
      },
      test("a dismissed pair is not merged even when it is the only candidate") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
          in            <- half(c, w, w.white, "500", "2026-12-10T14:05:30Z")
          _             <- dismiss(c, id(out), id(in))
          (_, _, ports) <- TestApp.unsortedServices
          found         <- sole(ports, w, out)
          done          <- merged(ports, w, candidate(out, in))
        } yield assertTrue(found.isEmpty, !done)
      },
      test("merging writes the transfer as the author of the context, marked automatic") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:10Z")
          in            <- half(c, w, w.white, "500", "2026-12-10T14:05:11Z")
          (_, _, ports) <- TestApp.unsortedServices
          done          <- merged(ports, w, candidate(out, in))
          all           <- mergeEntries(c)
          now           <- entry(c, id(out))
          queue         <- queueIds(c)
        } yield assertTrue(
          done,
          all.flatMap(_.get("automatic")) == List(Json.Bool(true)),
          all.flatMap(field(_, "mergedBy")) == List("7"),
          now.str("kind").contains("Transfer"),
          now.str("updatedBy").contains("7"),
          versionOf(now) == 2,
          queue.isEmpty
        )
      },
      test("merging answers false and changes nothing once the rule no longer holds") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
          in            <- half(c, w, w.white, "500", "2026-12-10T14:05:30Z")
          out2          <- half(c, w, w.black, "-70", "2026-12-10T14:05:00Z")
          in2           <- half(c, w, w.white, "70", "2026-12-10T14:05:30Z")
          out3          <- half(c, w, w.black, "-30", "2026-12-10T14:05:00Z")
          in3           <- half(c, w, w.white, "30", "2026-12-10T14:05:30Z")
          out4          <- half(c, w, w.black, "-11", "2026-12-10T14:05:00Z")
          in4           <- half(c, w, w.white, "11", "2026-12-10T14:05:30Z")
          (_, _, ports) <- TestApp.unsortedServices
          c1 = candidate(out, in)
          c2 = candidate(out2, in2)
          c3 = candidate(out3, in3)
          c4 = candidate(out4, in4)
          _         <- redescribe(c, in, "Змінено")
          _         <- dismiss(c, id(out2), id(in2))
          _         <- half(c, w, w.privat, "30", "2026-12-10T14:06:00Z")
          late      <- half(c, w, w.black, "-11", "2026-12-10T14:05:00Z")
          stale     <- merged(ports, w, c1)
          dismissed <- merged(ports, w, c2)
          crowded   <- merged(ports, w, c3)
          missing   <- merged(ports, w, c4.copy(incoming = EntryRevision(entryId("12345"), 1)))
          reversed  <- merged(ports, w, TransferCandidate(c4.incoming, c4.outgoing))
          sameEntry <- merged(ports, w, TransferCandidate(c4.outgoing, c4.outgoing))
          rows      <- TestSql.count("entry_merges")
          n         <- TestSql.count("entries")
        } yield assertTrue(late.status == Status.Created, !stale, !dismissed, !crowded, !missing, !reversed, !sameEntry, rows == 0, n == 10)
      },
      test("a candidate other than the sole partner is refused even when it is a pair by itself") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:00Z")
          a             <- half(c, w, w.white, "500", "2026-12-10T14:06:00Z")
          p             <- half(c, w, w.privat, "500", "2026-12-10T14:06:00Z")
          (_, _, ports) <- TestApp.unsortedServices
          first         <- merged(ports, w, candidate(out, a))
          second        <- merged(ports, w, candidate(out, p))
        } yield assertTrue(!first, !second)
      },
      test("two merges of one candidate at the same time write one transfer") {
        for {
          routes        <- TestApp.routes()
          (c, w)        <- member(routes, "alice")
          out           <- half(c, w, w.black, "-500", "2026-12-10T14:05:10Z")
          in            <- half(c, w, w.white, "500", "2026-12-10T14:05:11Z")
          (_, _, ports) <- TestApp.unsortedServices
          rs            <- ZIO.foreachPar(1 to 4)(_ => merged(ports, w, candidate(out, in)))
          rows          <- TestSql.count("entry_merges")
          n             <- TestSql.count("entries")
        } yield assertTrue(rs.count(identity) == 1, rows == 1, n == 1)
      } @@ TestAspect.repeats(5),
      test("the candidates of another wallet are not seen") {
        for {
          routes        <- TestApp.routes()
          (a, wa)       <- member(routes, "alice")
          (b, wb)       <- member(routes, "bob")
          mine          <- half(a, wa, wa.black, "-500", "2026-12-10T14:05:00Z")
          theirs        <- half(b, wb, wb.white, "500", "2026-12-10T14:05:30Z")
          (_, _, ports) <- TestApp.unsortedServices
          alone         <- sole(ports, wa, mine)
          across        <- merged(ports, wa, candidate(mine, theirs))
        } yield assertTrue(alone.isEmpty, !across)
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
