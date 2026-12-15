package online.walletstate.marketdata.api

import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.ValueCompanion
import online.walletstate.common.errors.Example
import online.walletstate.wallets.api.{AssetId, AssetName, AssetType, Ticker}
import zio.schema.{DeriveSchema, Schema}

import java.time.{Instant, LocalDate}

/** The id of an asset in a job's source: a CoinGecko coin id, an Inzhur slug. */
opaque type SourceKey = String

object SourceKey extends ValueCompanion[String, SourceKey](Constraint.text(maxLength = 128)) {
  given Example[SourceKey] = Example.of("bitcoin")
}

/** A job with what it takes and its last and next runs; `nextRunAt` is empty when the scheduler is off. */
final case class PriceJobView(
    key: PriceJobKey,
    hasMapping: Boolean,
    hasKey: Boolean,
    assetTypes: List[AssetType],
    takesRange: Boolean,
    historyDays: Option[Int],
    nextRunAt: Option[Instant],
    lastRun: Option[PriceRunSummary]
)

/** The jobs and the current date in the market-data zone, the last day a run may load. */
final case class PriceJobList(today: LocalDate, jobs: List[PriceJobView])

object PriceJobList {
  given Schema[PriceJobList] = DeriveSchema.gen[PriceJobList]
}

object PriceJobView {
  given Schema[PriceJobView] = DeriveSchema.gen[PriceJobView]
}

/** One entry of a job's list of assets; `key` is empty for jobs without keys. */
final case class MappingView(
    asset: AssetId,
    ticker: Ticker,
    name: AssetName,
    `type`: AssetType,
    isActive: Boolean,
    key: Option[SourceKey]
)

object MappingView {
  given Schema[MappingView] = DeriveSchema.gen[MappingView]
}

/** A valid request to add an asset to a job's list. */
final case class MappingData(asset: AssetId, key: Option[SourceKey])
