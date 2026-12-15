package online.walletstate.wallets.api

import zio.*

/** Management of the distributions of global funds and stocks; every write runs in a system transaction inside `wallets`. */
trait GlobalDistributions {
  def get(asset: AssetId): IO[AssetNotFound | DistributionsNotFound, Distributions]
  def set(
      asset: AssetId,
      data: DistributionsData
  ): IO[AssetNotFound | DistributionsAssetInvalid | DistributionPaymentAssetInvalid | DistributionsAmountsInvalid, Distributions]
  def remove(asset: AssetId): IO[AssetNotFound | DistributionsNotFound, Unit]
}
