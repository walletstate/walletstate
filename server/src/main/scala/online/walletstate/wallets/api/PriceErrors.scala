package online.walletstate.wallets.api

import online.walletstate.common.errors.*

import java.time.Instant

sealed trait PriceError extends AppError

final case class PriceNotFound(id: PriceId) extends PriceError, NotFound {
  def message: String = s"Price ${id.toLong} not found"
}

final case class PriceTaken(base: AssetId, quote: AssetId, at: Instant) extends PriceError, Conflict {
  def message: String = s"A price of ${base.toLong} in ${quote.toLong} at $at already exists"
}

final case class PriceAssetNotEnabled(asset: AssetId) extends PriceError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not enabled in this wallet"
}

final case class PriceAssetNotGlobal(asset: AssetId) extends PriceError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not an active global asset"
}

final case class PriceSameAsset(asset: AssetId) extends PriceError, Invalid {
  def message: String = s"A price needs two different assets, got ${asset.toLong} twice"
}
