package online.walletstate.marketdata.api

import online.walletstate.common.ids.{IdCompanion, UserId}
import online.walletstate.common.paging.{CursorKey, Page}
import online.walletstate.common.values.EnumCompanion
import online.walletstate.wallets.api.AssetId
import zio.schema.{DeriveSchema, Schema}

import java.time.temporal.ChronoUnit
import java.time.{Instant, LocalDate}

opaque type PriceRunId = Long
object PriceRunId extends IdCompanion[PriceRunId]

enum RunTrigger {
  case Schedule, Manual
}

object RunTrigger extends EnumCompanion[RunTrigger] {
  given Schema[RunTrigger] = DeriveSchema.gen[RunTrigger]
}

enum RunStatus {
  case Running, Succeeded, PartlyFailed, Failed
}

object RunStatus extends EnumCompanion[RunStatus] {
  given Schema[RunStatus] = DeriveSchema.gen[RunStatus]
}

/** Something a run could not do, for the asset and the date it was about when it is about one. */
final case class RunProblem(asset: Option[AssetId], date: Option[LocalDate], message: String)

object RunProblem {
  given Schema[RunProblem] = DeriveSchema.gen[RunProblem]

  /** At most this many problems of a run are kept; the others are counted. */
  val MaxKept: Int = 100
}

/** The dates a run loads, both included. */
final case class RunRange(from: LocalDate, to: LocalDate) {
  def days: List[LocalDate] = Iterator.iterate(from)(_.plusDays(1)).takeWhile(!_.isAfter(to)).toList
}

/** A run in a list. */
final case class PriceRunSummary(
    id: PriceRunId,
    job: PriceJobKey,
    trigger: RunTrigger,
    requestedBy: Option[UserId],
    from: LocalDate,
    to: LocalDate,
    startedAt: Instant,
    finishedAt: Option[Instant],
    status: RunStatus,
    pricesWritten: Int,
    problemCount: Int
)

object PriceRunSummary {
  given Schema[PriceRunSummary]       = DeriveSchema.gen[PriceRunSummary]
  given Schema[Page[PriceRunSummary]] = Page.schema[PriceRunSummary]("PriceRunPage")
}

/** A run with its problems: the first `RunProblem.MaxKept` of `problemCount`. */
final case class PriceRunView(
    id: PriceRunId,
    job: PriceJobKey,
    trigger: RunTrigger,
    requestedBy: Option[UserId],
    from: LocalDate,
    to: LocalDate,
    startedAt: Instant,
    finishedAt: Option[Instant],
    status: RunStatus,
    pricesWritten: Int,
    problemCount: Int,
    problems: List[RunProblem]
)

object PriceRunView {
  given Schema[PriceRunView] = DeriveSchema.gen[PriceRunView]
}

/** A position in the run history, newest first: when the run started, then its id. */
final case class RunKey(startedAt: Instant, id: PriceRunId)

object RunKey {
  given CursorKey[RunKey] = new CursorKey[RunKey] {
    def encode(key: RunKey): String = s"${ChronoUnit.MICROS.between(Instant.EPOCH, key.startedAt)}:${key.id.toLong}"

    def decode(raw: String): Option[RunKey] =
      raw.split(':') match {
        case Array(micros, id) =>
          for {
            m <- micros.toLongOption
            i <- PriceRunId.parse(id).toOption
          } yield RunKey(Instant.EPOCH.plus(m, ChronoUnit.MICROS), i)
        case _ => None
      }
  }

  val DefaultLimit: Int = 20
  val MaxLimit: Int     = 100
}
