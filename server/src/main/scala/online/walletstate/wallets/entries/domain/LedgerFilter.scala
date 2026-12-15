package online.walletstate.wallets.entries.domain

import online.walletstate.common.validation.{Constraint, Rule}
import online.walletstate.common.values.{DecimalCompanion, TagFilter, ValueCompanion, Zone}

import online.walletstate.wallets.api.{AccountId, AssetId, EntryKind}
import online.walletstate.wallets.folders.domain.FolderId
import online.walletstate.wallets.subjects.domain.SubjectId

import java.time.temporal.TemporalAdjusters
import java.time.{DayOfWeek, Instant, LocalDate, ZoneId}

/** Text searched in descriptions. */
opaque type LedgerSearch = String

object LedgerSearch extends ValueCompanion[String, LedgerSearch](Constraint.text(maxLength = 100))

/** A bound of an absolute posting amount: a non-negative decimal; JSON string. */
opaque type FilterAmount = BigDecimal

object FilterAmount extends DecimalCompanion[FilterAmount](Some(Rule.Min(0)), _.signum >= 0)

final case class AmountRange(min: Option[FilterAmount], max: Option[FilterAmount])

enum PeriodPreset(val code: String) {
  case Today      extends PeriodPreset("today")
  case ThisWeek   extends PeriodPreset("this-week")
  case ThisMonth  extends PeriodPreset("this-month")
  case LastMonth  extends PeriodPreset("last-month")
  case Last30Days extends PeriodPreset("last-30-days")
  case ThisYear   extends PeriodPreset("this-year")
  case LastYear   extends PeriodPreset("last-year")
}

object PeriodPreset {
  val codes: List[String] = values.toList.map(_.code)

  val constraint: Constraint[String, PeriodPreset] = Constraint.oneOf(codes*).map(code => values.find(_.code == code).get)
}

/** A relative preset or a range of dates, both ends inclusive and either of them optional. */
enum LedgerPeriod {
  case Preset(preset: PeriodPreset)
  case Dates(from: Option[LocalDate], to: Option[LocalDate])

  /** The days the period covers when today is `today`; a missing end is open. */
  def days(today: LocalDate): (Option[LocalDate], Option[LocalDate]) = this match {
    case Dates(from, to) => (from, to)
    case Preset(preset)  =>
      val month = today.withDayOfMonth(1)
      val year  = today.withDayOfYear(1)
      preset match {
        case PeriodPreset.Today      => (Some(today), Some(today))
        case PeriodPreset.ThisWeek   => (Some(today.`with`(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))), Some(today))
        case PeriodPreset.ThisMonth  => (Some(month), Some(today))
        case PeriodPreset.LastMonth  => (Some(month.minusMonths(1)), Some(month.minusDays(1)))
        case PeriodPreset.Last30Days => (Some(today.minusDays(29)), Some(today))
        case PeriodPreset.ThisYear   => (Some(year), Some(today))
        case PeriodPreset.LastYear   => (Some(year.minusYears(1)), Some(year.minusDays(1)))
      }
  }

  /** The instants `[from, until)` of the period at `now` in `zone`. */
  def range(zone: ZoneId, now: Instant): TimeRange = {
    val (from, to) = days(now.atZone(zone).toLocalDate)
    TimeRange(from.map(_.atStartOfDay(zone).toInstant), to.map(_.plusDays(1).atStartOfDay(zone).toInstant))
  }
}

/** A half-open range of instants; a missing end is open. */
final case class TimeRange(from: Option[Instant], until: Option[Instant])

object TimeRange {
  val All: TimeRange = TimeRange(None, None)
}

/**
 * A valid selection of entries. Values of one dimension combine with OR, dimensions with AND; an empty list is a dimension that is not set.
 */
final case class LedgerFilter(
    search: Option[LedgerSearch],
    period: Option[LedgerPeriod],
    kinds: List[EntryKind],
    accounts: List[AccountId],
    categories: List[AccountId],
    assets: List[AssetId],
    subjects: List[SubjectId],
    folders: List[FolderId],
    tags: List[TagFilter],
    amount: Option[AmountRange]
) {

  def timeRange(now: Instant, zone: Zone): TimeRange = period.fold(TimeRange.All)(_.range(zone.zoneId, now))
}

object LedgerFilter {
  val MaxIds: Int  = 50
  val MaxTags: Int = 20

  val empty: LedgerFilter = LedgerFilter(None, None, Nil, Nil, Nil, Nil, Nil, Nil, Nil, None)
}

/**
 * A filter ready to run: the period as instants and the folders expanded. A posting dimension is `None` when it is not set and `Some(empty)` when it
 * is set but nothing resolved, which matches nothing; `matchesNothing` is set when the filter can match no entry at all.
 */
final case class ResolvedLedgerFilter(
    search: Option[LedgerSearch],
    range: TimeRange,
    kinds: Option[Set[EntryKind]],
    accounts: Option[Set[AccountId]],
    categories: Option[Set[AccountId]],
    assets: Option[Set[AssetId]],
    subjects: Option[Set[SubjectId]],
    tags: List[TagFilter],
    amount: Option[AmountRange],
    matchesNothing: Boolean
)
