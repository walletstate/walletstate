package online.walletstate.marketdata.domain

import java.time.{Instant, LocalDate, LocalTime, ZoneId, ZonedDateTime}

/** The moment of the day the jobs start, in the market-data zone; where that wall-clock time does not exist the clock's shift moves it. */
final case class DailyAt(zone: ZoneId, at: LocalTime) {

  def dateOf(now: Instant): LocalDate = now.atZone(zone).toLocalDate

  /** The instant the jobs of `date` start. */
  def on(date: LocalDate): Instant = ZonedDateTime.of(date, at, zone).toInstant

  /** The first start strictly after `now`. */
  def next(now: Instant): Instant = {
    val today = on(dateOf(now))
    if (today.isAfter(now)) today else on(dateOf(now).plusDays(1))
  }
}
