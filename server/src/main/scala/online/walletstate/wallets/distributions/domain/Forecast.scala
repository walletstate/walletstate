package online.walletstate.wallets.distributions.domain

import online.walletstate.wallets.api.Frequency

import java.time.LocalDate

/** The projected pay dates after the last announced payment; pure. */
object Forecast {

  val HorizonMonths: Int = 12

  private def stepMonths(frequency: Frequency): Option[Int] = frequency match {
    case Frequency.Monthly    => Some(1)
    case Frequency.Quarterly  => Some(3)
    case Frequency.SemiAnnual => Some(6)
    case Frequency.Annual     => Some(12)
    case Frequency.Irregular  => None
  }

  /**
   * `last + k × step` months for k = 1, 2, …, each counted from `last` (the day clamped to the month's end), after `today` and within 12 months of
   * it.
   */
  def after(last: LocalDate, frequency: Frequency, today: LocalDate): List[LocalDate] =
    stepMonths(frequency).fold(List.empty[LocalDate]) { step =>
      val limit = today.plusMonths(HorizonMonths.toLong)
      LazyList
        .from(1)
        .map(k => last.plusMonths(k.toLong * step))
        .dropWhile(!_.isAfter(today))
        .takeWhile(!_.isAfter(limit))
        .toList
    }
}
