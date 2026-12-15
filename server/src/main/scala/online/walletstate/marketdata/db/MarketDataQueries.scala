package online.walletstate.marketdata.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.paging.{Direction, PageRequest}
import online.walletstate.marketdata.api.*
import online.walletstate.marketdata.domain.{JobAsset, JobRun}
import online.walletstate.wallets.api.AssetId
import zio.*
import zio.json.JsonCodec as ZJsonCodec
import zio.schema.Schema
import zio.schema.codec.JsonCodec

import java.sql.SQLException
import java.time.{Instant, LocalDate}

/** The lists of assets of the price jobs and their runs; global data, read and written outside any wallet. */
trait MarketDataQueries {
  val quill: WalletStateQuill
  import quill.*

  given ZJsonCodec[List[RunProblem]] = JsonCodec.jsonCodec(Schema[List[RunProblem]])

  given MappedEncoding[List[RunProblem], JsonbValue[List[RunProblem]]] = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[List[RunProblem]], List[RunProblem]] = MappedEncoding(_.value)

  // ---- the list of assets of a job

  protected def jobAssetsOf(job: PriceJobKey): IO[SQLException, List[JobAsset]] = run(query[JobAsset].filter(_.job == lift(job)))

  protected def jobAssetOf(job: PriceJobKey, asset: AssetId): IO[SQLException, Option[JobAsset]] =
    run(query[JobAsset].filter(a => a.job == lift(job) && a.assetId == lift(asset))).map(_.headOption)

  /** The asset of the job that has the key. */
  protected def jobAssetByKey(job: PriceJobKey, key: SourceKey): IO[SQLException, Option[JobAsset]] =
    run(query[JobAsset].filter(a => a.job == lift(job) && a.key.exists(_ == lift(key)))).map(_.headOption)

  protected def insertJobAsset(a: JobAsset): IO[SQLException, Unit] = run(query[JobAsset].insertValue(lift(a))).unit

  protected def setJobAssetKey(job: PriceJobKey, asset: AssetId, key: Option[SourceKey]): IO[SQLException, Unit] =
    run(query[JobAsset].filter(a => a.job == lift(job) && a.assetId == lift(asset)).update(_.key -> lift(key))).unit

  protected def deleteJobAsset(job: PriceJobKey, asset: AssetId): IO[SQLException, Unit] =
    run(query[JobAsset].filter(a => a.job == lift(job) && a.assetId == lift(asset)).delete).unit

  // ---- runs

  protected def insertRun(r: JobRun): IO[SQLException, Unit] = run(query[JobRun].insertValue(lift(r))).unit

  protected def runById(id: PriceRunId): IO[SQLException, Option[JobRun]] = run(query[JobRun].filter(_.id == lift(id))).map(_.headOption)

  protected def lastRunOf(job: PriceJobKey): IO[SQLException, Option[JobRun]] =
    run(query[JobRun].filter(_.job == lift(job)).sortBy(r => (r.startedAt, r.id))(using Ord(Ord.desc, Ord.desc)).take(1)).map(_.headOption)

  /** Whether a run of the job that ends on `date` started at or after `since`. */
  protected def runStartedSince(job: PriceJobKey, since: Instant, date: LocalDate): IO[SQLException, Boolean] =
    run(query[JobRun].filter(r => r.job == lift(job) && r.dateTo == lift(date) && r.startedAt.atLeast(lift(since))))
      .map(_.exists(!_.wasInterrupted))

  /** Up to `limit + 1` runs of the job past the cursor in its direction, newest first for `Forward`. */
  protected def runsOf(job: PriceJobKey, page: PageRequest[RunKey]): IO[SQLException, List[JobRun]] = {
    val fetch  = page.limit + 1
    val key    = page.cursor.map(_.key)
    val hasKey = key.isDefined
    val at     = key.fold(Instant.EPOCH)(_.startedAt)
    val id     = key.fold(PriceRunId.fromLong(0L))(_.id)

    if (page.cursor.exists(_.direction == Direction.Backward))
      run(
        query[JobRun]
          .filter(r => r.job == lift(job) && after(r.startedAt, r.id)(lift(at), lift(id)))
          .sortBy(r => (r.startedAt, r.id))(using Ord(Ord.asc, Ord.asc))
          .take(lift(fetch))
      )
    else
      run(
        query[JobRun]
          .filter(r => r.job == lift(job) && (!lift(hasKey) || before(r.startedAt, r.id)(lift(at), lift(id))))
          .sortBy(r => (r.startedAt, r.id))(using Ord(Ord.desc, Ord.desc))
          .take(lift(fetch))
      )
  }

  /** The runs of the job still `Running` whose heartbeat is older than `before`. */
  protected def staleRuns(job: PriceJobKey, before: Instant): IO[SQLException, List[JobRun]] =
    run(query[JobRun].filter(r => r.job == lift(job) && r.status == lift(RunStatus.Running) && r.heartbeatAt.below(lift(before))))

  /** Saves how a run ended, unless something else already ended it; whether it was saved. */
  protected def endRun(r: JobRun): IO[SQLException, Boolean] =
    run(
      query[JobRun]
        .filter(x => x.id == lift(r.id) && x.status == lift(RunStatus.Running))
        .update(
          _.status        -> lift(r.status),
          _.heartbeatAt   -> lift(r.heartbeatAt),
          _.finishedAt    -> lift(r.finishedAt),
          _.pricesWritten -> lift(r.pricesWritten),
          _.problems      -> lift(r.problems),
          _.problemsMore  -> lift(r.problemsMore)
        )
    ).map(_ > 0)

  protected def beat(id: PriceRunId, at: Instant): IO[SQLException, Unit] =
    run(query[JobRun].filter(r => r.id == lift(id) && r.status == lift(RunStatus.Running)).update(_.heartbeatAt -> lift(at))).unit
}
