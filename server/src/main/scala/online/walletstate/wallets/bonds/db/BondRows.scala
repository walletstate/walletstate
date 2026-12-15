package online.walletstate.wallets.bonds.db

import online.walletstate.common.ids.WalletId
import online.walletstate.wallets.api.*

import java.time.{Instant, LocalDate}

/** The `bond_terms` row; `walletId` repeats the asset's and is empty for a global bond. */
final case class BondTermsRow(
    assetId: AssetId,
    walletId: Option[WalletId],
    faceAssetId: AssetId,
    faceAssetScope: AssetScope,
    faceValue: BondAmount,
    issuedOn: LocalDate,
    maturesOn: LocalDate,
    updatedAt: Instant
) {
  def toTerms(coupons: List[BondCouponRow]): BondTerms =
    BondTerms(assetId, faceValue, faceAssetId, issuedOn, maturesOn, coupons.sortBy(_.payDate).map(c => Coupon(c.payDate, c.amount)))
}

/** The `bond_coupons` row. */
final case class BondCouponRow(assetId: AssetId, walletId: Option[WalletId], payDate: LocalDate, amount: BondAmount)

object BondRows {
  def of(wallet: Option[WalletId], asset: AssetId, face: Asset, data: BondTermsData, now: Instant): (BondTermsRow, List[BondCouponRow]) =
    (
      BondTermsRow(asset, wallet, data.faceAsset, face.scope, data.faceValue, data.issuedOn, data.maturesOn, now),
      data.coupons.map(c => BondCouponRow(asset, wallet, c.date, c.amount))
    )
}
