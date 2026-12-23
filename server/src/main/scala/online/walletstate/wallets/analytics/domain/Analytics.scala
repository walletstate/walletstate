package online.walletstate.wallets.analytics.domain

import online.walletstate.wallets.api.{LedgerPeriod, PeriodPreset, PriceScope}
import online.walletstate.wallets.api.{AccountId, AccountType, AssetId, FolderId, SubjectId}
import online.walletstate.wallets.entries.domain.{AccountOfSum, AccountSource, CategoryTotal, GroupTotal, SubjectOfSum, Total}
import zio.schema.{DeriveSchema, Schema}

import java.time.temporal.ChronoUnit
import java.time.{LocalDate, YearMonth}

/**
 * What the net worth covers: a period and, when any are chosen, the accounts and the folders of accounts; none chosen covers every account. `prices`
 * says which prices value them.
 */
final case class NetWorthFilter(period: Option[LedgerPeriod], accounts: List[AccountId], folders: List[FolderId], prices: PriceScope)

/** The compared period: the one before the period, or dates the member chose, both ends inclusive. */
enum ComparePeriod {
  case Previous
  case Dates(from: LocalDate, to: LocalDate)
}

object ComparePeriod {

  // The database holds no dates before the year 1.
  private val Earliest = LocalDate.of(1, 1, 1)

  private def span(from: LocalDate, to: LocalDate): Option[(LocalDate, LocalDate)] = Option.when(!from.isBefore(Earliest))((from, to))

  private def wholeMonths(from: LocalDate, to: LocalDate): Option[Long] =
    Option.when(from.getDayOfMonth == 1 && to == YearMonth.from(to).atEndOfMonth && !to.isBefore(from))(
      ChronoUnit.MONTHS.between(YearMonth.from(from), YearMonth.from(to)) + 1
    )

  /** The days of the period before `period` when today is `today`; none when the period has an open end or nothing is before it. */
  def previous(period: LedgerPeriod, today: LocalDate): Option[(LocalDate, LocalDate)] =
    period.days(today) match {
      case (Some(from), Some(to)) =>
        period match {
          case LedgerPeriod.Preset(PeriodPreset.Today | PeriodPreset.Last30Days)      => daysBefore(from, to)
          case LedgerPeriod.Preset(PeriodPreset.ThisWeek)                             => span(from.minusWeeks(1), to.minusWeeks(1))
          case LedgerPeriod.Preset(PeriodPreset.ThisMonth)                            => span(from.minusMonths(1), to.minusMonths(1))
          case LedgerPeriod.Preset(PeriodPreset.ThisYear | PeriodPreset.Last12Months) => span(from.minusYears(1), to.minusYears(1))
          case LedgerPeriod.Preset(PeriodPreset.LastMonth)                            => span(from.minusMonths(1), from.minusDays(1))
          case LedgerPeriod.Preset(PeriodPreset.LastYear)                             => span(from.minusYears(1), from.minusDays(1))
          case LedgerPeriod.Dates(_, _)                                               =>
            wholeMonths(from, to).fold(daysBefore(from, to))(n => span(from.minusMonths(n), from.minusDays(1)))
        }
      case _ => None
    }

  // As many days as the period has, right before it; `Today` and `Last30Days` are the two presets that mean exactly this.
  private def daysBefore(from: LocalDate, to: LocalDate): Option[(LocalDate, LocalDate)] = {
    val days = ChronoUnit.DAYS.between(from, to) + 1
    span(from.minusDays(days), from.minusDays(1))
  }
}

/** The local dates a period covers, both inclusive; an open end is null. */
final case class DaySpan(from: Option[LocalDate], to: Option[LocalDate])

object DaySpan {
  given Schema[DaySpan] = DeriveSchema.gen[DaySpan]
}

/** The sum of a category in an asset in the period and in the compared one (none when nothing is compared). */
final case class CategoryRow(category: AccountId, asset: AssetId, amount: Total, comparedAmount: Option[Total])

object CategoryRow {
  given Schema[CategoryRow] = DeriveSchema.gen[CategoryRow]

  /** Both lists of sums as rows by category, then asset; a row whose sums are both zero is left out. */
  def merge(current: List[CategoryTotal], compared: Option[List[CategoryTotal]]): List[CategoryRow] = {
    val byCurrent  = current.map(t => (t.category, t.asset) -> t.amount).toMap
    val byCompared = compared.getOrElse(Nil).map(t => (t.category, t.asset) -> t.amount).toMap
    (byCurrent.keySet ++ byCompared.keySet).toList
      .sortBy((category, asset) => (category, asset))
      .map(key => CategoryRow(key._1, key._2, byCurrent.getOrElse(key, Total.Zero), compared.map(_ => byCompared.getOrElse(key, Total.Zero))))
      .filterNot(r => r.amount.isZero && r.comparedAmount.forall(_.isZero))
  }
}

/** The answer: the dates of both periods and the sums per category and asset. */
final case class CategoryTotals(period: DaySpan, compared: Option[DaySpan], rows: List[CategoryRow])

object CategoryTotals {
  given Schema[CategoryTotals] = DeriveSchema.gen[CategoryTotals]
}

/** The sum of the counted postings of a group in an asset in the period and in the compared one (none when nothing is compared). */
final case class GroupSum[K](group: K, asset: AssetId, amount: Total, comparedAmount: Option[Total])

object GroupSum {

  /** Both lists of sums as sums by group in `order`, then asset; a sum that is zero in both periods is left out. */
  def merge[K, O](current: List[GroupTotal[K]], compared: Option[List[GroupTotal[K]]])(order: K => O)(using Ordering[O]): List[GroupSum[K]] = {
    val byCurrent  = current.map(t => (t.group, t.asset) -> t.amount).toMap
    val byCompared = compared.getOrElse(Nil).map(t => (t.group, t.asset) -> t.amount).toMap
    (byCurrent.keySet ++ byCompared.keySet).toList
      .sortBy((group, asset) => (order(group), asset.toLong))
      .map(key => GroupSum(key._1, key._2, byCurrent.getOrElse(key, Total.Zero), compared.map(_ => byCompared.getOrElse(key, Total.Zero))))
      .filterNot(r => r.amount.isZero && r.comparedAmount.forall(_.isZero))
  }
}

/** The sum of the counted postings of an account of a sum, by type of category and asset, in the period and in the compared one. */
final case class AccountRow(
    source: AccountSource,
    account: Option[AccountId],
    `type`: AccountType,
    asset: AssetId,
    amount: Total,
    comparedAmount: Option[Total]
)

object AccountRow {
  given Schema[AccountRow] = DeriveSchema.gen[AccountRow]

  /** Accounts first, then several accounts, then none; within a source by account, then `Income` before `Expense`. */
  private def order(g: AccountOfSum): (Int, Long, Int) = (g.source.ordinal, g.account.fold(0L)(_.toLong), g.accountType.ordinal)

  def merge(current: List[GroupTotal[AccountOfSum]], compared: Option[List[GroupTotal[AccountOfSum]]]): List[AccountRow] =
    GroupSum.merge(current, compared)(order).map(s =>
      AccountRow(s.group.source, s.group.account, s.group.accountType, s.asset, s.amount, s.comparedAmount)
    )
}

/** The answer: the dates of both periods and the sums per account of a sum. */
final case class AccountTotals(period: DaySpan, compared: Option[DaySpan], rows: List[AccountRow])

object AccountTotals {
  given Schema[AccountTotals] = DeriveSchema.gen[AccountTotals]
}

/** The sum of the counted postings of a subject (null: none), by type of category and asset, in the period and in the compared one. */
final case class SubjectRow(
    subject: Option[SubjectId],
    `type`: AccountType,
    asset: AssetId,
    amount: Total,
    comparedAmount: Option[Total]
)

object SubjectRow {
  given Schema[SubjectRow] = DeriveSchema.gen[SubjectRow]

  /** By subject with those without one last, then `Income` before `Expense`. */
  private def order(g: SubjectOfSum): (Boolean, Long, Int) = (g.subject.isEmpty, g.subject.fold(0L)(_.toLong), g.accountType.ordinal)

  def merge(current: List[GroupTotal[SubjectOfSum]], compared: Option[List[GroupTotal[SubjectOfSum]]]): List[SubjectRow] =
    GroupSum.merge(current, compared)(order).map(s => SubjectRow(s.group.subject, s.group.accountType, s.asset, s.amount, s.comparedAmount))
}

/** The answer: the dates of both periods and the sums per subject. */
final case class SubjectTotals(period: DaySpan, compared: Option[DaySpan], rows: List[SubjectRow])

object SubjectTotals {
  given Schema[SubjectTotals] = DeriveSchema.gen[SubjectTotals]
}
