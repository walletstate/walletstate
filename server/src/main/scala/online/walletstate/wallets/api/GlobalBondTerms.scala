package online.walletstate.wallets.api

import zio.*

/** Management of the terms of global bonds; every write runs in a system transaction inside `wallets`. */
trait GlobalBondTerms {
  def get(asset: AssetId): IO[AssetNotFound | BondTermsNotFound, BondTerms]
  def set(
      asset: AssetId,
      data: BondTermsData
  ): IO[AssetNotFound | BondAssetInvalid | BondFaceAssetInvalid | BondTermsAmountsInvalid, BondTerms]
  def remove(asset: AssetId): IO[AssetNotFound | BondTermsNotFound, Unit]
}
