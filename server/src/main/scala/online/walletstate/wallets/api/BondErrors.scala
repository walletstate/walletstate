package online.walletstate.wallets.api

import online.walletstate.common.errors.*

sealed trait BondError extends AppError

final case class BondTermsNotFound(asset: AssetId) extends BondError, NotFound {
  def message: String = s"Asset ${asset.toLong} has no bond terms"
}

final case class BondAssetInvalid(asset: AssetId) extends BondError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not a bond"
}

final case class BondFaceAssetInvalid(asset: AssetId) extends BondError, Conflict {
  def message: String = s"Asset ${asset.toLong} cannot be the face asset of this bond"
}

/** `field` is `faceValue` or `coupons[i].amount`. */
final case class BondTermsAmountsInvalid(field: String) extends BondError, Conflict {
  def message: String = s"The amount of $field has more decimal places than the face asset allows"
}
