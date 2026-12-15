package online.walletstate.common.time

import zio.*

import java.time.Instant
import java.time.temporal.ChronoUnit

object WalletStateClock {

  /** Current time at Postgres precision, so a stored timestamp reads back equal. */
  val now: UIO[Instant] = Clock.instant.map(_.truncatedTo(ChronoUnit.MICROS))
}
