package online.walletstate.wallets.prices.domain

import java.time.temporal.ChronoUnit
import java.time.{Instant, LocalDate, ZoneId}

/** The instant a local day is converted at: its last microsecond, or `now` for today and later days, so no price from the future is used. */
object DayEnd {
  def instant(day: LocalDate, zone: ZoneId, now: Instant): Instant =
    if (day.isBefore(now.atZone(zone).toLocalDate)) day.plusDays(1).atStartOfDay(zone).toInstant.minus(1, ChronoUnit.MICROS) else now
}
