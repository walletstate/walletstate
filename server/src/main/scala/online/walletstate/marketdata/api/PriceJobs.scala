package online.walletstate.marketdata.api

import online.walletstate.common.ids.UserId
import online.walletstate.common.paging.{Page, PageRequest}
import online.walletstate.wallets.api.AssetId
import zio.*

import java.time.LocalDate

/** What administrators see and do with the price jobs; the jobs themselves are fixed in code. */
trait PriceJobs {
  def jobs: UIO[List[PriceJobView]]

  /** The current date in the market-data zone, the last day a run may load. */
  def today: UIO[LocalDate]

  /** The runs of a job, newest first. */
  def runs(job: PriceJobKey, page: PageRequest[RunKey]): UIO[Page[PriceRunSummary]]

  def run(id: PriceRunId): IO[PriceRunNotFound, PriceRunView]

  /** Starts a manual run in the background and returns it as `Running`; the range is already within the job's history. */
  def start(job: PriceJobKey, range: RunRange, by: UserId): IO[PriceJobRangeUnsupported | PriceJobRunning, PriceRunView]

  def mapping(job: PriceJobKey): IO[PriceJobHasNoMapping, List[MappingView]]

  def addAsset(job: PriceJobKey, data: MappingData): IO[PriceJobHasNoMapping | PriceJobAssetInvalid | PriceJobAssetTaken, MappingView]

  /** Sets the key of a mapped asset; a job without keys leaves the entry as it is. */
  def changeKey(
      job: PriceJobKey,
      asset: AssetId,
      key: Option[SourceKey]
  ): IO[PriceJobHasNoMapping | PriceJobAssetNotFound | PriceJobAssetTaken, MappingView]

  def removeAsset(job: PriceJobKey, asset: AssetId): IO[PriceJobHasNoMapping | PriceJobAssetNotFound, Unit]
}
