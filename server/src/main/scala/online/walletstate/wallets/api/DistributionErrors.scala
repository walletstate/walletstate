package online.walletstate.wallets.api

import online.walletstate.common.errors.*

sealed trait DistributionError extends AppError

final case class DistributionsNotFound(asset: AssetId) extends DistributionError, NotFound {
  def message: String = s"Asset ${asset.toLong} has no distributions"
}

final case class DistributionsAssetInvalid(asset: AssetId) extends DistributionError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not a fund or a stock"
}

/** `field` is `payments[i].asset`. */
final case class DistributionPaymentAssetInvalid(field: String) extends DistributionError, Conflict {
  def message: String = s"The asset of $field is not available or cannot be paid in"
}

/** `field` is `payments[i].amount`. */
final case class DistributionsAmountsInvalid(field: String) extends DistributionError, Conflict {
  def message: String = s"The amount of $field has more decimal places than its asset allows"
}
