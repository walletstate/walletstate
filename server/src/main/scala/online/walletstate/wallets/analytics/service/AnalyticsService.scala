package online.walletstate.wallets.analytics.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.analytics.domain.*
import online.walletstate.wallets.entries.domain.{LedgerFilter, LedgerPeriod}
import online.walletstate.wallets.entries.service.EntriesService
import online.walletstate.wallets.management.service.WalletZones
import zio.*

trait AnalyticsService {

  /** The sums of the counted postings per category and asset over the filter's period and over the compared one. */
  def categories(filter: LedgerFilter, compare: Option[ComparePeriod]): WalletIO[Nothing, CategoryTotals]
}

final case class AnalyticsServiceLive(quill: WalletStateQuill, entries: EntriesService, zones: WalletZones) extends AnalyticsService {

  def categories(filter: LedgerFilter, compare: Option[ComparePeriod]): WalletIO[Nothing, CategoryTotals] =
    quill.inWallet(
      for {
        now  <- Clock.instant
        zone <- zones.inTransaction
        today      = now.atZone(zone.zoneId).toLocalDate
        (from, to) = filter.period.fold((None, None))(_.days(today))
        days       = compare.flatMap {
          case ComparePeriod.Previous        => filter.period.flatMap(ComparePeriod.previous(_, today))
          case ComparePeriod.Dates(from, to) => Some((from, to))
        }
        ranges = filter.timeRange(now, zone) :: days.map((f, t) => LedgerPeriod.Dates(Some(f), Some(t)).range(zone.zoneId, now)).toList
        sums <- entries.categoryTotalsInTransaction(filter, ranges)
      } yield CategoryTotals(
        DaySpan(from, to),
        days.map((f, t) => DaySpan(Some(f), Some(t))),
        CategoryRow.merge(sums.head, days.map(_ => sums(1)))
      )
    )
}

object AnalyticsServiceLive {
  val layer = ZLayer.fromFunction(AnalyticsServiceLive.apply)
}
