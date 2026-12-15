package online.walletstate.marketdata.service

import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{IdGenerator, UserId}
import online.walletstate.common.paging.{Page, PageRequest}
import online.walletstate.common.time.WalletStateClock
import online.walletstate.marketdata.api.*
import online.walletstate.marketdata.db.MarketDataQueries
import online.walletstate.marketdata.domain.{JobAsset, JobRun}
import online.walletstate.wallets.api.{Asset, AssetId}
import zio.*

import java.sql.SQLException
import java.time.{Instant, LocalDate}

/** What the scheduler needs: whether today's run of a job has started, and to start it. */
trait ScheduleTarget {
  def startedSince(job: PriceJobKey, since: Instant, date: LocalDate): UIO[Boolean]
  def startScheduled(job: PriceJobKey, date: LocalDate): UIO[Unit]
}

/** Runs run on `scope`, the module's, so a manual run outlives its request and ends with the server. */
final case class PriceJobsService(
    quill: WalletStateQuill,
    ids: IdGenerator,
    catalogue: GlobalCatalogue,
    runner: JobRunner,
    config: MarketDataConfig,
    scope: Scope
) extends PriceJobs, ScheduleTarget, MarketDataQueries {

  def jobs: UIO[List[PriceJobView]] =
    for {
      now  <- Clock.instant
      last <- ZIO.foreach(PriceJobKey.values.toList)(job => quill.global(lastRunOf(job)).orDie.map(job -> _))
      next = Option.when(config.schedulerEnabled)(config.schedule.next(now))
    } yield last.map((job, run) =>
      PriceJobView(job, job.hasMapping, job.hasKey, job.assetTypes, job.takesRange, job.historyDays, next, run.map(_.summary))
    )

  def today: UIO[LocalDate] = config.today

  def runs(job: PriceJobKey, page: PageRequest[RunKey]): UIO[Page[PriceRunSummary]] =
    quill.global(runsOf(job, page)).orDie.map(rows => Page.of(rows, page)(r => RunKey(r.startedAt, r.id)).map(_.summary))

  def run(id: PriceRunId): IO[PriceRunNotFound, PriceRunView] =
    quill.global(runById(id)).orDie.someOrFail(PriceRunNotFound(id)).map(_.view)

  def start(job: PriceJobKey, range: RunRange, by: UserId): IO[PriceJobRangeUnsupported | PriceJobRunning, PriceRunView] =
    begin(job, range, RunTrigger.Manual, Some(by)).map(_.view)

  def startedSince(job: PriceJobKey, since: Instant, date: LocalDate): UIO[Boolean] =
    quill.global(runStartedSince(job, since, date)).orDie

  def startScheduled(job: PriceJobKey, date: LocalDate): UIO[Unit] =
    begin(job, RunRange(date, date), RunTrigger.Schedule, None).foldZIO(
      {
        case PriceJobRunning(_)          => ZIO.logInfo(s"Price job $job is still running, the scheduled run is skipped")
        case PriceJobRangeUnsupported(_) => ZIO.unit
      },
      _ => ZIO.unit
    )

  private def begin(
      job: PriceJobKey,
      range: RunRange,
      trigger: RunTrigger,
      by: Option[UserId]
  ): IO[PriceJobRangeUnsupported | PriceJobRunning, JobRun] =
    for {
      today <- config.today
      _     <- ZIO.fail(PriceJobRangeUnsupported(job)).unless(job.takesRange || (range.from == range.to && range.from == today))
      now   <- WalletStateClock.now
      _     <- closeStale(job, now)
      id    <- ids.next[PriceRunId]
      run = JobRun(id, job, trigger, by, range.from, range.to, now, now, None, RunStatus.Running, 0, Nil, 0)
      // The row and its fiber go together: a client that disconnects must not leave a Running row without one. The runner makes its work
      // interruptible itself, otherwise closing the module scope would wait for it forever.
      _ <-
      (quill.global(insertRun(run)).catchAll(e => if (e.getSQLState == "23505") ZIO.fail(PriceJobRunning(job)) else ZIO.die(e)) *>
        runner.execute(run).forkIn(scope)).uninterruptible
    } yield run

  /** Ends the runs of every job that a stopped server left running. */
  val closeStaleRuns: UIO[Unit] = WalletStateClock.now.flatMap(now => ZIO.foreachDiscard(PriceJobKey.values.toList)(closeStale(_, now)))

  // A run whose server stopped is not running any more: it ends as failed so that the job can start again.
  private def closeStale(job: PriceJobKey, now: Instant): UIO[Unit] =
    quill
      .global(staleRuns(job, now.minus(PriceJobsService.StaleAfter)).flatMap(rows => ZIO.foreachDiscard(rows)(r => endRun(r.interrupted(now)))))
      .orDie

  // ---- the list of assets of a job

  def mapping(job: PriceJobKey): IO[PriceJobHasNoMapping, List[MappingView]] =
    for {
      _    <- requireMapping(job)
      rows <- quill.global(jobAssetsOf(job)).orDie
      all  <- catalogue.read
    } yield rows.flatMap(row => all.get(row.assetId).map(view(_, row))).sortBy(v => (v.ticker.value.toLowerCase, v.asset.toLong))

  def addAsset(job: PriceJobKey, data: MappingData): IO[PriceJobHasNoMapping | PriceJobAssetInvalid | PriceJobAssetTaken, MappingView] =
    for {
      _     <- requireMapping(job)
      all   <- catalogue.read
      asset <- ZIO.fromOption(all.active(data.asset, job.assetTypes)).orElseFail(PriceJobAssetInvalid(job, data.asset))
      now   <- WalletStateClock.now
      key = data.key.filter(_ => job.hasKey)
      row = JobAsset(job, asset.id, key, now)
      _ <- quill.global[Any, PriceJobAssetTaken, Unit](
        for {
          existing <- jobAssetOf(job, asset.id).orDie
          _        <- ZIO.fail(PriceJobAssetTaken(job, "asset")).when(existing.isDefined)
          _        <- keyHeld(job, key, asset.id)
          _        <- insertJobAsset(row).catchAll(taken(job))
        } yield ()
      )
    } yield view(asset, row)

  def changeKey(
      job: PriceJobKey,
      asset: AssetId,
      key: Option[SourceKey]
  ): IO[PriceJobHasNoMapping | PriceJobAssetNotFound | PriceJobAssetTaken, MappingView] =
    for {
      _   <- requireMapping(job)
      all <- catalogue.read
      row <- quill.global(jobAssetOf(job, asset)).orDie.someOrFail(PriceJobAssetNotFound(job, asset))
      a   <- ZIO.fromOption(all.get(asset)).orElseFail(PriceJobAssetNotFound(job, asset))
      next = if (job.hasKey) row.copy(key = key) else row
      _ <- quill
        .global[Any, PriceJobAssetTaken, Unit](
          keyHeld(job, next.key, asset) *> setJobAssetKey(job, asset, next.key).catchAll(taken(job))
        )
        .when(job.hasKey)
    } yield view(a, next)

  def removeAsset(job: PriceJobKey, asset: AssetId): IO[PriceJobHasNoMapping | PriceJobAssetNotFound, Unit] =
    for {
      _ <- requireMapping(job)
      _ <- quill.global(jobAssetOf(job, asset)).orDie.someOrFail(PriceJobAssetNotFound(job, asset))
      _ <- quill.global(deleteJobAsset(job, asset)).orDie
    } yield ()

  private def requireMapping(job: PriceJobKey): IO[PriceJobHasNoMapping, Unit] = ZIO.fail(PriceJobHasNoMapping(job)).unless(job.hasMapping).unit

  private def view(asset: Asset, row: JobAsset): MappingView = MappingView(asset.id, asset.ticker, asset.name, asset.`type`, asset.isActive, row.key)

  // Another asset of the job already has the key.
  private def keyHeld(job: PriceJobKey, key: Option[SourceKey], except: AssetId): ZIO[Any, PriceJobAssetTaken, Unit] =
    ZIO.foreachDiscard(key)(k =>
      jobAssetByKey(job, k).orDie.flatMap(holder => ZIO.fail(PriceJobAssetTaken(job, "key")).when(holder.exists(_.assetId != except)))
    )

  private def taken(job: PriceJobKey)(e: SQLException): IO[PriceJobAssetTaken, Nothing] =
    if (e.getSQLState == "23505") ZIO.fail(PriceJobAssetTaken(job, "key")) else ZIO.die(e)
}

object PriceJobsService {

  /** A running run whose heartbeat is older belongs to a server that stopped. */
  val StaleAfter: Duration = 2.minutes
}
