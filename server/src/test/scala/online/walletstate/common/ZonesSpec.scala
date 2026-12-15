package online.walletstate.common

import online.walletstate.testkit.{TestPostgres, TestSql}
import online.walletstate.common.values.Zone
import zio.*
import zio.test.*

import java.time.ZoneId

object ZonesSpec extends ZIOSpecDefault {

  private def accepted(raw: String): Boolean = Zone.from(raw).isDefined

  def spec =
    (suite("Supported zones")(
      test("canonical zones are accepted, trimmed") {
        assertTrue(
          accepted("Europe/Kyiv"),
          accepted("Etc/UTC"),
          accepted("America/New_York"),
          Zone.from(" Europe/Kyiv ").map(_.value).contains("Europe/Kyiv")
        )
      },
      test("old names, links, offsets and unknown names are refused") {
        assertTrue(
          !accepted("Europe/Kiev"),
          !accepted("UTC"),
          !accepted("GMT"),
          !accepted("US/Eastern"),
          !accepted("Etc/GMT+3"),
          !accepted("EST5EDT"),
          !accepted("+03:00"),
          !accepted("GMT+3"),
          !accepted("Mars/Base"),
          !accepted("")
        )
      },
      test("the list is sorted and every link points to a listed zone") {
        val zones = Zone.all.map(_.value)
        assertTrue(
          zones == zones.sorted,
          zones.distinct == zones,
          Zone.links.get("Europe/Kiev").map(_.value).contains("Europe/Kyiv"),
          Zone.links.get("UTC").map(_.value).contains("Etc/UTC"),
          Zone.links.keys.forall(!accepted(_)),
          Zone.links.values.forall(z => zones.contains(z.value))
        )
      },
      test("every listed zone is known to the JVM") {
        val unknown = Zone.all.map(_.value).filterNot(ZoneId.getAvailableZoneIds.contains)
        assertTrue(unknown.isEmpty)
      },
      test("every listed zone is known to PostgreSQL") {
        for {
          known <- TestSql.strings("SELECT name FROM pg_timezone_names").map(_.toSet)
          missing = Zone.all.map(_.value).filterNot(known.contains)
        } yield assertTrue(missing.isEmpty)
      }
    ) @@ TestPostgres.isolated).provideShared(TestPostgres.layer.orDie)
}
