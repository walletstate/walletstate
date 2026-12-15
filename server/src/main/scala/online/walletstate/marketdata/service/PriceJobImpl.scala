package online.walletstate.marketdata.service

import online.walletstate.marketdata.api.*
import online.walletstate.marketdata.domain.{Catalogue, JobAsset, JobOutcome}
import online.walletstate.wallets.api.{Asset, IdentifierKey, IdentifierValue, PriceData, PriceValue}
import zio.*

import java.time.LocalDate

/** What a run asks a job to load: the dates, the job's list of assets and the catalogue as it is now. */
final case class LoadRequest(dates: List[LocalDate], mapping: List[JobAsset], catalogue: Catalogue)

/** One job: loads the prices of its dates and assets from its source. It reports what it could not load and never fails. */
trait PriceJobImpl {
  def key: PriceJobKey
  def load(request: LoadRequest): UIO[JobOutcome]
}

object PriceJobImpl {
  val Iso4217: IdentifierKey = IdentifierKey.from("iso4217").getOrElse(throw new IllegalStateException("iso4217"))

  def isoValue(code: String): IdentifierValue = IdentifierValue.from(code).getOrElse(throw new IllegalStateException(code))

  /** The active global asset with the ISO code, or the run's problem when there is none. */
  def currency(catalogue: Catalogue, code: String): Either[JobOutcome, Asset] =
    catalogue.activeWith(Iso4217, isoValue(code)).toRight(JobOutcome.problem(None, None, s"no active global asset $code"))

  /** The assets of the job's list that it may still load, with their keys; retired ones are skipped, the others are problems. */
  def resolve(
      job: PriceJobKey,
      mapping: List[JobAsset],
      catalogue: Catalogue
  ): (List[(Asset, Option[SourceKey])], List[online.walletstate.marketdata.api.RunProblem]) = {
    val types = job.assetTypes.mkString(" or ")
    // A retired asset is skipped quietly: administrators retire the assets a deployment does not use.
    val live  = mapping.filterNot(m => catalogue.get(m.assetId).exists(!_.isActive))
    val found = live.map(m => catalogue.active(m.assetId, job.assetTypes).map(_ -> m.key).toRight(m))
    (
      found.collect { case Right(r) => r },
      found.collect { case Left(m) =>
        RunProblem(Some(m.assetId), None, s"not an active global asset of type $types")
      }
    )
  }

  /** A price from a source as the value of a price: at most 18 decimal places, above zero; none otherwise. */
  def value(raw: BigDecimal): Option[PriceValue] = {
    val rounded = raw.setScale(math.min(raw.scale, 18), BigDecimal.RoundingMode.HALF_UP)
    PriceValue.from(rounded.bigDecimal.toPlainString)
  }

  def price(base: Asset, quote: Asset, at: java.time.Instant, raw: BigDecimal): Either[RunProblem, PriceData] =
    value(raw).map(PriceData(base.id, quote.id, at, _)).toRight(RunProblem(Some(base.id), None, s"unusable price $raw"))
}
