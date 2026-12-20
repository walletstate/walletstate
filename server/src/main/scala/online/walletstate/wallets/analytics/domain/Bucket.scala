package online.walletstate.wallets.analytics.domain

import online.walletstate.wallets.api.SeriesStep

import java.time.LocalDate

/** One point of a series: the days of its step inside the period, and whether the step is whole and over. */
final case class Bucket(from: LocalDate, to: LocalDate, complete: Boolean)

object Bucket {

  /** The days from `from` to `to`, both inclusive, as the steps they touch, oldest first; `today` tells which steps are not over. */
  def over(step: SeriesStep, from: LocalDate, to: LocalDate, today: LocalDate): List[Bucket] =
    Iterator
      .iterate(step.start(from))(step.next)
      .takeWhile(!_.isAfter(to))
      .map { first =>
        val last = step.end(first)
        Bucket(
          if (first.isBefore(from)) from else first,
          if (last.isAfter(to)) to else last,
          !first.isBefore(from) && !last.isAfter(to) && last.isBefore(today)
        )
      }
      .toList
}
