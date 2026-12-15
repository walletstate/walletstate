package online.walletstate.marketdata.service

import online.walletstate.marketdata.api.PriceJobKey
import zio.*

/** Starts every job once a day, and at start-up the jobs that have not run since today's start time. */
final case class DailyScheduler(config: MarketDataConfig, target: ScheduleTarget) {

  def run: UIO[Nothing] = catchUp *> daily

  private def startAll(date: java.time.LocalDate): UIO[Unit] =
    ZIO.foreachDiscard(PriceJobKey.values.toList)(job => guarded(job, target.startScheduled(job, date)))

  // One job failing to start must not end the loop or keep the others from starting.
  private def guarded(job: PriceJobKey, start: UIO[Unit]): UIO[Unit] =
    start.catchAllCause(cause =>
      if (cause.isInterruptedOnly) ZIO.refailCause(cause) else ZIO.logErrorCause(s"Starting the price job $job failed", cause)
    )

  private val catchUp: UIO[Unit] =
    Clock.instant.flatMap { now =>
      val date = config.schedule.dateOf(now)
      val at   = config.schedule.on(date)
      ZIO.unless(now.isBefore(at))(
        ZIO.foreachDiscard(PriceJobKey.values.toList)(job =>
          guarded(job, target.startedSince(job, at, date).flatMap(ran => target.startScheduled(job, date).unless(ran).unit))
        )
      ).unit
    }

  private val daily: UIO[Nothing] =
    (for {
      now <- Clock.instant
      next = config.schedule.next(now)
      _ <- ZIO.sleep(Duration.fromInterval(now, next))
      _ <- startAll(config.schedule.dateOf(next))
    } yield ()).forever
}
