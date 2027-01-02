package online.walletstate.common.time

import online.walletstate.common.values.Zone
import zio.*

import java.time.{Instant, LocalDate}
import java.time.temporal.ChronoUnit

object WalletStateClock {

  /** Current time at Postgres precision, so a stored timestamp reads back equal. */
  val now: UIO[Instant] = Clock.instant.map(_.truncatedTo(ChronoUnit.MICROS))

  def today(zone: Zone): UIO[LocalDate] = now.map(_.atZone(zone.zoneId).toLocalDate)
}
