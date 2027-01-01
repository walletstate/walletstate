package online.walletstate.marketdata.domain

import online.walletstate.common.ids.UserId
import online.walletstate.marketdata.api.*
import online.walletstate.wallets.api.{Asset, AssetId, AssetScope, AssetType, IdentifierKey, IdentifierValue, PriceData}

import java.time.{Instant, LocalDate}

/** An asset in a job's list, with its id in the source. */
final case class JobAsset(job: PriceJobKey, assetId: AssetId, key: Option[SourceKey], createdAt: Instant)

/** A run as stored; the first problems are kept and `problemsMore` counts the rest. */
final case class JobRun(
    id: PriceRunId,
    job: PriceJobKey,
    trigger: RunTrigger,
    requestedBy: Option[UserId],
    dateFrom: LocalDate,
    dateTo: LocalDate,
    startedAt: Instant,
    heartbeatAt: Instant,
    finishedAt: Option[Instant],
    status: RunStatus,
    pricesWritten: Int,
    problems: List[RunProblem],
    problemsMore: Int
) {
  def range: RunRange          = RunRange(dateFrom, dateTo)
  def problemCount: Int        = problems.size + problemsMore
  def summary: PriceRunSummary =
    PriceRunSummary(id, job, trigger, requestedBy, dateFrom, dateTo, startedAt, finishedAt, status, pricesWritten, problemCount)
  def view: PriceRunView =
    PriceRunView(id, job, trigger, requestedBy, dateFrom, dateTo, startedAt, finishedAt, status, pricesWritten, problemCount, problems)

  /** The run as it ends: `Failed` when nothing was written because of problems, `PartlyFailed` when something was, `Succeeded` otherwise. */
  def finished(at: Instant, written: Int, found: List[RunProblem]): JobRun = {
    val kept   = (problems ++ found).take(RunProblem.MaxKept)
    val status =
      if (found.isEmpty) RunStatus.Succeeded else if (written > 0) RunStatus.PartlyFailed else RunStatus.Failed
    copy(
      heartbeatAt = at,
      finishedAt = Some(at),
      status = status,
      pricesWritten = written,
      problems = kept,
      problemsMore = problemsMore + problems.size + found.size - kept.size
    )
  }

  /** Ended by a stop of the server rather than by its own result. */
  def wasInterrupted: Boolean = status == RunStatus.Failed && problems.exists(_.message == JobRun.InterruptedMessage)

  def interrupted(at: Instant): JobRun =
    finished(at, pricesWritten, List(RunProblem(None, None, JobRun.InterruptedMessage))).copy(status = RunStatus.Failed)
}

object JobRun {
  val InterruptedMessage: String = "interrupted"
}

/** What a job found for a run: the prices to write and what it could not do. */
final case class JobOutcome(prices: List[PriceData], problems: List[RunProblem]) {
  def ++(other: JobOutcome): JobOutcome = JobOutcome(prices ++ other.prices, problems ++ other.problems)
}

object JobOutcome {
  val empty: JobOutcome = JobOutcome(Nil, Nil)

  def problem(asset: Option[AssetId], date: Option[LocalDate], message: String): JobOutcome =
    JobOutcome(Nil, List(RunProblem(asset, date, message)))

  def of(results: List[Either[RunProblem, PriceData]]): JobOutcome = {
    val (problems, prices) = results.partitionMap(identity)
    JobOutcome(prices, problems)
  }
}

/** The global assets, retired ones included, as a run saw them. */
final case class Catalogue(assets: List[Asset]) {
  private val byId = assets.map(a => a.id -> a).toMap

  def get(id: AssetId): Option[Asset] = byId.get(id).filter(_.scope == AssetScope.Global)

  /** The active global asset of `types` with the id. */
  def active(id: AssetId, types: List[AssetType]): Option[Asset] = get(id).filter(a => a.isActive && types.contains(a.`type`))

  def activeWith(key: IdentifierKey, value: IdentifierValue): Option[Asset] =
    assets.find(a => a.scope == AssetScope.Global && a.isActive && a.identifiers.get(key).contains(value))

  /** The active global assets of `type` with an identifier `key`, with its value. */
  def identified(`type`: AssetType, key: IdentifierKey): List[(Asset, IdentifierValue)] =
    assets.filter(a => a.scope == AssetScope.Global && a.isActive && a.`type` == `type`).flatMap(a => a.identifiers.get(key).map(a -> _))
}
