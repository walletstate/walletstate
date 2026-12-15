package online.walletstate.marketdata

import online.walletstate.marketdata.domain.DailyAt
import zio.test.*

import java.time.{Instant, LocalDate, LocalTime, ZoneId}

object DailyAtSpec extends ZIOSpecDefault {

  private val kyiv = DailyAt(ZoneId.of("Europe/Kyiv"), LocalTime.of(3, 0))

  private def next(now: String): String = kyiv.next(Instant.parse(now)).toString

  def spec = suite("Daily start")(
    test("before the hour the start is today's") {
      assertTrue(next("2026-12-15T00:30:00Z") == "2026-12-15T01:00:00Z")
    },
    test("after the hour the start is tomorrow's") {
      assertTrue(next("2026-12-15T07:00:00Z") == "2026-12-16T01:00:00Z")
    },
    test("at the hour exactly the start is tomorrow's") {
      assertTrue(next("2026-12-15T01:00:00Z") == "2026-12-16T01:00:00Z")
    },
    test("across the change to summer time, the start follows the clock") {
      // 29 March 2026: 03:00 does not exist in Kyiv, the clock jumps to 04:00
      assertTrue(
        next("2026-03-28T01:00:00Z") == "2026-03-29T01:00:00Z",
        next("2026-03-29T01:00:00Z") == "2026-03-30T00:00:00Z"
      )
    },
    test("across the change to winter time, the start follows the clock") {
      // 25 October 2026: 03:00 happens twice, the first one counts
      assertTrue(
        next("2026-10-24T00:00:00Z") == "2026-10-25T00:00:00Z",
        next("2026-10-25T00:00:00Z") == "2026-10-26T01:00:00Z"
      )
    },
    test("a start later than the hour is a day of the zone, not of UTC") {
      assertTrue(
        kyiv.dateOf(Instant.parse("2026-12-15T22:30:00Z")) == LocalDate.parse("2026-12-16"),
        kyiv.on(LocalDate.parse("2026-12-16")) == Instant.parse("2026-12-16T01:00:00Z")
      )
    }
  )
}
