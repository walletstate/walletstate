package online.walletstate.marketdata.api

import online.walletstate.common.errors.*
import online.walletstate.wallets.api.AssetId

sealed trait PriceJobError extends AppError

final case class PriceJobNotFound(job: String) extends PriceJobError, NotFound {
  def message: String = s"Price job $job not found"
}

final case class PriceRunNotFound(id: PriceRunId) extends PriceJobError, NotFound {
  def message: String = s"Price run ${id.toLong} not found"
}

final case class PriceJobHasNoMapping(job: PriceJobKey) extends PriceJobError, Conflict {
  def message: String = s"Price job $job has no list of assets"
}

/** The asset is missing, custom, retired or of a type the job does not take. */
final case class PriceJobAssetInvalid(job: PriceJobKey, asset: AssetId) extends PriceJobError, Conflict {
  def message: String = s"Asset ${asset.toLong} cannot be loaded by price job $job"
}

/** `field` is `asset` or `key`: which of the two the job's list already has. */
final case class PriceJobAssetTaken(job: PriceJobKey, field: String) extends PriceJobError, Conflict {
  def message: String = s"Price job $job already has this $field"
}

final case class PriceJobAssetNotFound(job: PriceJobKey, asset: AssetId) extends PriceJobError, NotFound {
  def message: String = s"Asset ${asset.toLong} is not in the list of price job $job"
}

final case class PriceJobRangeUnsupported(job: PriceJobKey) extends PriceJobError, Conflict {
  def message: String = s"Price job $job loads only today"
}

final case class PriceJobRunning(job: PriceJobKey) extends PriceJobError, Conflict {
  def message: String = s"Price job $job is already running"
}
