package online.walletstate.wallets.assets.db

import online.walletstate.wallets.api.{AssetId, Frequency}
import online.walletstate.wallets.subjects.domain.SubjectId

// The columns of other areas' tables that an asset is checked against; the tables are named in `AssetsQueries`.
final case class BondTermsRef(assetId: AssetId, faceAssetId: AssetId)
final case class DistributionRef(assetId: AssetId, frequency: Frequency)
final case class DistributionPaymentRef(assetId: AssetId, paymentAssetId: AssetId)
final case class HoldingSettingsRef(assetId: AssetId, subjectId: SubjectId)
