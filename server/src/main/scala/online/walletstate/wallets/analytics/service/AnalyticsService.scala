package online.walletstate.wallets.analytics.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.common.values.Zone
import online.walletstate.wallets.analytics.domain.*
import online.walletstate.wallets.api.*
import online.walletstate.wallets.entries.domain.{CategoryTotal, FlowDayTotal, GroupDayTotal, GroupTotal}
import online.walletstate.wallets.entries.service.EntriesService
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.deposits.service.DepositsService
import online.walletstate.wallets.folders.domain.FolderKind
import online.walletstate.wallets.folders.service.FoldersService
import online.walletstate.wallets.management.service.{DisplayAssets, WalletZones}
import online.walletstate.wallets.prices.domain.ValuationAssetRequired
import zio.*

import java.time.temporal.ChronoUnit
import java.time.{Instant, LocalDate}

trait AnalyticsService {

  /**
   * The sums of the counted postings per category and asset over the filter's period and over the compared one, each day's sums converted into `in`
   * when it is given.
   */
  def categories(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, CategoryTotals]

  /** The sums of the counted postings per account of a sum, type of category and asset, over the same periods as `categories`. */
  def accounts(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, AccountTotals]

  /** The sums of the counted postings per subject of the posting itself, type of category and asset, over the same periods as `categories`. */
  def subjects(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, SubjectTotals]

  /** What was put into assets and on deposits, per placement and asset, over the same periods as `categories`. */
  def placements(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, PlacementTotals]

  /** Income and expenses per step over the filter's period, in `in` or the reporting currency. */
  def incomeExpenses(
      filter: LedgerFilter,
      step: Option[SeriesStep],
      in: Option[AssetId]
  ): WalletIO[SeriesTooLong | AssetNotFound | ValuationAssetRequired, IncomeExpensesSeries]

  /** The value of the covered accounts at the end of each step, in `in` or the reporting currency. */
  def netWorth(
      filter: NetWorthFilter,
      step: Option[SeriesStep],
      in: Option[AssetId]
  ): WalletIO[SeriesTooLong | AssetNotFound | ValuationAssetRequired, NetWorthSeries]
}

final case class AnalyticsServiceLive(
    quill: WalletStateQuill,
    entries: EntriesService,
    zones: WalletZones,
    prices: Prices,
    displayAssets: DisplayAssets,
    assets: AssetsService,
    accounts: AccountsService,
    folders: FoldersService,
    deposits: DepositsService
) extends AnalyticsService {

  // The period, the compared one and the time ranges of both, with the clock and the zone every day of them is read in.
  private final case class Periods(now: Instant, zone: Zone, period: DaySpan, compared: Option[(LocalDate, LocalDate)], ranges: List[TimeRange])

  private def periods(filter: LedgerFilter, compare: Option[ComparePeriod]): WalletIO[Nothing, Periods] =
    for {
      now  <- WalletStateClock.now
      zone <- zones.inTransaction
      today      = now.atZone(zone.zoneId).toLocalDate
      (from, to) = filter.period.fold((None, None))(_.days(today))
      days       = compare.flatMap {
        case ComparePeriod.Previous        => filter.period.flatMap(ComparePeriod.previous(_, today))
        case ComparePeriod.Dates(from, to) => Some((from, to))
      }
      ranges = filter.timeRange(now, zone) :: days.map((f, t) => LedgerPeriod.Dates(Some(f), Some(t)).range(zone.zoneId, now)).toList
    } yield Periods(now, zone, DaySpan(from, to), days, ranges)

  private def compared(p: Periods): Option[DaySpan] = p.compared.map((f, t) => DaySpan(Some(f), Some(t)))

  def categories(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, CategoryTotals] =
    quill.inWallet[WalletContext, AssetNotFound, CategoryTotals](
      for {
        p    <- periods(filter, compare)
        sums <- in.fold(entries.categoryTotalsInTransaction(filter, p.ranges))(converted(filter, p.ranges, p.zone, p.now, _))
      } yield CategoryTotals(p.period, compared(p), CategoryRow.merge(sums.head, p.compared.map(_ => sums(1))))
    )

  def accounts(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, AccountTotals] =
    quill.inWallet[WalletContext, AssetNotFound, AccountTotals](
      for {
        p    <- periods(filter, compare)
        sums <- in.fold(entries.accountTotalsInTransaction(filter, p.ranges))(into =>
          convertedGroups(p, into)(entries.accountDayTotalsInTransaction(filter, p.ranges, p.zone))
        )
      } yield AccountTotals(p.period, compared(p), AccountRow.merge(sums.head, p.compared.map(_ => sums(1))))
    )

  def subjects(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, SubjectTotals] =
    quill.inWallet[WalletContext, AssetNotFound, SubjectTotals](
      for {
        p    <- periods(filter, compare)
        sums <- in.fold(entries.subjectTotalsInTransaction(filter, p.ranges))(into =>
          convertedGroups(p, into)(entries.subjectDayTotalsInTransaction(filter, p.ranges, p.zone))
        )
      } yield SubjectTotals(p.period, compared(p), SubjectRow.merge(sums.head, p.compared.map(_ => sums(1))))
    )

  def placements(filter: LedgerFilter, compare: Option[ComparePeriod], in: Option[AssetId]): WalletIO[AssetNotFound, PlacementTotals] =
    quill.inWallet[WalletContext, AssetNotFound, PlacementTotals](
      for {
        p         <- periods(filter, compare)
        exchanged <- entries.conversionDayTotalsInTransaction(filter, p.ranges, p.zone)
        accounts  <- deposits.accountsInTransaction
        held      <- entries.settledDayTotalsInTransaction(filter, accounts, p.ranges, p.zone)
        found     <- assets.assetsInTransaction((exchanged.flatten.map(_.asset) ++ held.flatten.map(_.asset)).distinct)
        money    = found.filter(_.`type` == AssetType.Fiat).map(_.id).toSet
        perRange = exchanged.zip(held).map((trades, onDeposits) => Placements.trades(trades, money) ++ Placements.deposits(onDeposits, money))
        sums <- in.fold(ZIO.succeed(perRange.map(Placements.totals)))(into => convertedGroups(p, into)(ZIO.succeed(perRange)))
      } yield PlacementTotals(p.period, compared(p), PlacementRow.merge(sums.head, p.compared.map(_ => sums(1))))
    )

  // The day sums of every range go through one conversion, as the categories' do.
  private def convertedGroups[K](p: Periods, into: AssetId)(
      read: WalletIO[Nothing, List[List[GroupDayTotal[K]]]]
  ): WalletIO[AssetNotFound, List[List[GroupTotal[K]]]] =
    for {
      perRange <- read
      result   <- prices.convertDays(p.now, p.zone, into, perRange.flatten.map(r => DayHolding(r.day, r.asset, r.amount.value)))
    } yield {
      val items = perRange.flatten.zip(result).map((r, c) => r.group -> Converted(r.day, r.asset, c.amount, c.value))
      regroup(perRange.map(_.size), items).map(Series.grouped(into, _))
    }

  // Every range's day sums go through one conversion, so the prices are read once for the whole span.
  private def converted(
      filter: LedgerFilter,
      ranges: List[TimeRange],
      zone: Zone,
      now: Instant,
      into: AssetId
  ): WalletIO[AssetNotFound, List[List[CategoryTotal]]] =
    for {
      perRange <- entries.categoryDayTotalsInTransaction(filter, ranges, zone)
      result   <- prices.convertDays(now, zone, into, perRange.flatten.map(r => DayHolding(r.day, r.asset, r.amount.value)))
    } yield {
      val items = perRange.flatten.zip(result).map((r, c) => r.category -> Converted(r.day, r.asset, c.amount, c.value))
      regroup(perRange.map(_.size), items).map(Series.categories(into, _))
    }

  def incomeExpenses(
      filter: LedgerFilter,
      step: Option[SeriesStep],
      in: Option[AssetId]
  ): WalletIO[SeriesTooLong | AssetNotFound | ValuationAssetRequired, IncomeExpensesSeries] =
    quill.inWallet[WalletContext, SeriesTooLong | AssetNotFound | ValuationAssetRequired, IncomeExpensesSeries](
      for {
        now    <- WalletStateClock.now
        zone   <- zones.inTransaction
        target <- target(in)
        today = now.atZone(zone.zoneId).toLocalDate
        rows <- entries.flowDayTotalsInTransaction(filter, filter.timeRange(now, zone), zone)
        (periodFrom, periodTo) = filter.period.fold((None, None))(_.days(today))
        days                   = rows.map(_.day)
        from                   = periodFrom.orElse(days.minByOption(_.toEpochDay))
        to                     = periodTo.orElse(from.map(_ => (today :: days).maxBy(_.toEpochDay)))
        planned <- plan(step, from, to, today)
        result  <- planned match {
          case None                  => ZIO.succeed(IncomeExpensesSeries(target, step.getOrElse(SeriesStep.Month), None, Nil))
          case Some((used, buckets)) =>
            val flows = dayFlows(rows)
            for {
              earned <-
                convert(now, zone, target, flows.collect { case (day, asset, income, _) if income.signum != 0 => DayHolding(day, asset, income) })
              spent <- convert(
                now,
                zone,
                target,
                flows.collect { case (day, asset, _, expenses) if expenses.signum != 0 => DayHolding(day, asset, expenses) }
              )
            } yield IncomeExpensesSeries(
              target,
              used,
              Some(SeriesPeriod(buckets.head.from, buckets.last.to)),
              Series.flows(used, buckets, earned, spent)
            )
        }
      } yield result
    )

  // Income reads positive: the ledger holds it negative on `Income` accounts.
  private def dayFlows(rows: List[FlowDayTotal]): List[(LocalDate, AssetId, BigDecimal, BigDecimal)] =
    rows.groupBy(r => (r.day, r.asset)).toList.sortBy((key, _) => (key._1.toEpochDay, key._2.toLong)).map { case ((day, asset), xs) =>
      def of(tpe: AccountType) =
        xs.filter(_.accountType == tpe).map(_.amount.value).foldLeft(BigDecimal(0))((a, b) => BigDecimal(a.bigDecimal.add(b.bigDecimal)))
      (day, asset, of(AccountType.Income).unary_-, of(AccountType.Expense))
    }

  private def convert(
      now: Instant,
      zone: Zone,
      into: AssetId,
      holdings: List[DayHolding],
      scope: PriceScope = PriceScope.All
  ): WalletIO[AssetNotFound, List[Converted]] =
    prices.convertDays(now, zone, into, holdings, scope).map(_.zip(holdings).map((c, h) => Converted(h.day, h.asset, c.amount, c.value, c.ownPriced)))

  def netWorth(
      filter: NetWorthFilter,
      step: Option[SeriesStep],
      in: Option[AssetId]
  ): WalletIO[SeriesTooLong | AssetNotFound | ValuationAssetRequired, NetWorthSeries] =
    quill.inWallet[WalletContext, SeriesTooLong | AssetNotFound | ValuationAssetRequired, NetWorthSeries](
      for {
        now     <- WalletStateClock.now
        zone    <- zones.inTransaction
        target  <- target(in)
        covered <- coveredAccounts(filter)
        changes <- entries.balanceChangesInTransaction(covered, now, zone)
        today                  = now.atZone(zone.zoneId).toLocalDate
        (periodFrom, periodTo) = filter.period.fold((None, None))(_.days(today))
        from                   = periodFrom.orElse(changes.map(_.day).minByOption(_.toEpochDay))
        to                     = Some(periodTo.fold(today)(t => if (t.isAfter(today)) today else t))
        planned <- if (changes.isEmpty) ZIO.none else plan(step, from, to, today)
        result  <- planned match {
          case None                  => ZIO.succeed(NetWorthSeries(target, step.getOrElse(SeriesStep.Month), None, None, Nil))
          case Some((used, buckets)) =>
            val opening  = periodFrom.map(_.minusDays(1))
            val days     = opening.toList ++ buckets.map(_.to)
            val held     = Series.balancesAt(changes.map(c => (c.day, c.asset, c.amount.value)), days)
            val holdings = days.zip(held).map((day, balances) =>
              balances.toList.sortBy(_._1.toLong).map((asset, amount) => DayHolding(day, asset, amount))
            )
            for {
              all <- convert(now, zone, target, holdings.flatten, filter.prices)
              perDay = regroup(holdings.map(_.size), all)
            } yield NetWorthSeries(
              target,
              used,
              Some(SeriesPeriod(buckets.head.from, buckets.last.to)),
              opening.map(_ => Series.value(perDay.head)),
              Series.worth(buckets, if (opening.isDefined) perDay.tail else perDay)
            )
        }
      } yield result
    )

  // The accounts the net worth covers among those chosen and those in the chosen folders, or every account when nothing is chosen. What does not
  // exist adds nothing and never widens the choice.
  private def coveredAccounts(filter: NetWorthFilter): WalletIO[Nothing, Option[Set[AccountId]]] =
    if (filter.accounts.isEmpty && filter.folders.isEmpty) ZIO.none
    else
      for {
        found <- if (filter.folders.isEmpty) ZIO.succeed(Nil) else folders.withDescendantsInTransaction(filter.folders)
        inFolders = found.filter(_.kind == FolderKind.Accounts).map(_.id).toSet
        members <- if (inFolders.isEmpty) ZIO.succeed(Set.empty[AccountId]) else accounts.inFoldersInTransaction(inFolders)
      } yield Some(filter.accounts.toSet ++ members)

  // The currency of a series: the one asked for, else the reporting currency; it must be an asset the wallet sees, whatever the series holds.
  private def target(in: Option[AssetId]): WalletIO[ValuationAssetRequired | AssetNotFound, AssetId] =
    in.fold(displayAssets.current.someOrFail(ValuationAssetRequired()))(id =>
      assets.visibleInTransaction(List(id)).filterOrFail(_.contains(id))(AssetNotFound(id)).as(id)
    )

  // The step and the points of the days from `from` to `to`, or nothing when the period holds no day.
  private def plan(
      step: Option[SeriesStep],
      from: Option[LocalDate],
      to: Option[LocalDate],
      today: LocalDate
  ): IO[SeriesTooLong, Option[(SeriesStep, List[Bucket])]] =
    from.zip(to).filter((f, t) => !f.isAfter(t)) match {
      case None         => ZIO.none
      case Some((f, t)) =>
        val used   = step.getOrElse(SeriesStep.pick(ChronoUnit.DAYS.between(f, t) + 1))
        val points = used.count(f, t)
        if (points > SeriesStep.Limit) ZIO.fail(SeriesTooLong(points.toInt, SeriesStep.Limit))
        else ZIO.some((used, Bucket.over(used, f, t, today)))
    }

  private def regroup[A](sizes: List[Int], items: List[A]): List[List[A]] =
    sizes.foldLeft((List.empty[List[A]], items)) { case ((done, rest), size) =>
      val (taken, left) = rest.splitAt(size)
      (taken :: done, left)
    }._1.reverse
}

object AnalyticsServiceLive {
  val layer = ZLayer.fromFunction(AnalyticsServiceLive.apply)
}
