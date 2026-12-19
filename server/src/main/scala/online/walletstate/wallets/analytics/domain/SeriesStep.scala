package online.walletstate.wallets.analytics.domain

import online.walletstate.common.validation.Constraint
import zio.schema.annotation.caseName
import zio.schema.{DeriveSchema, Schema}

import java.time.temporal.{ChronoUnit, TemporalAdjusters}
import java.time.{DayOfWeek, LocalDate}

/** The calendar step of a series, in the wallet's zone; the week starts on Monday. */
enum SeriesStep {
  @caseName("day") case Day
  @caseName("week") case Week
  @caseName("month") case Month
  @caseName("quarter") case Quarter
  @caseName("year") case Year

  def code: String = toString.toLowerCase

  /** The first day of the step that holds `day`. */
  def start(day: LocalDate): LocalDate = this match {
    case Day     => day
    case Week    => day.`with`(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    case Month   => day.withDayOfMonth(1)
    case Quarter => day.withDayOfMonth(1).minusMonths((day.getMonthValue - 1) % 3L)
    case Year    => day.withDayOfYear(1)
  }

  /** The last day of the step that starts on `start`. */
  def end(start: LocalDate): LocalDate = this match {
    case Day     => start
    case Week    => start.plusDays(6)
    case Month   => start.plusMonths(1).minusDays(1)
    case Quarter => start.plusMonths(3).minusDays(1)
    case Year    => start.plusYears(1).minusDays(1)
  }

  /** The first day of the step after the one that starts on `start`. */
  def next(start: LocalDate): LocalDate = end(start).plusDays(1)

  /** How many steps the days from `from` to `to` touch. */
  def count(from: LocalDate, to: LocalDate): Long = {
    val first = start(from)
    val last  = start(to)
    this match {
      case Day     => ChronoUnit.DAYS.between(from, to) + 1
      case Week    => ChronoUnit.WEEKS.between(first, last) + 1
      case Month   => ChronoUnit.MONTHS.between(first, last) + 1
      case Quarter => ChronoUnit.MONTHS.between(first, last) / 3 + 1
      case Year    => ChronoUnit.YEARS.between(first, last) + 1
    }
  }
}

/** One point of a series: the days of its step inside the period, and whether the step is whole and over. */
final case class Bucket(from: LocalDate, to: LocalDate, complete: Boolean)

object SeriesStep {
  given Schema[SeriesStep] = DeriveSchema.gen[SeriesStep]

  /** The most points a series may have. */
  val Limit: Int = 400

  val codes: List[String] = values.toList.map(_.code)

  val constraint: Constraint[String, SeriesStep] = Constraint.oneOf(codes*).map(code => values.find(_.code == code).get)

  /** The step used when none is asked for, by the number of days of the period. */
  def pick(days: Long): SeriesStep =
    if (days <= 31) Day else if (days <= 182) Week else if (days <= 1096) Month else if (days <= 3653) Quarter else Year

  /** The days from `from` to `to`, both inclusive, as the steps they touch, oldest first; `today` tells which steps are not over. */
  def buckets(step: SeriesStep, from: LocalDate, to: LocalDate, today: LocalDate): List[Bucket] =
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
