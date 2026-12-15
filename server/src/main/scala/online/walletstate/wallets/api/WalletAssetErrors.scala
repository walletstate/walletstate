package online.walletstate.wallets.api

import online.walletstate.common.errors.*
import online.walletstate.wallets.folders.domain.FolderId

sealed trait WalletAssetError extends AppError

final case class WalletAssetNotFound(asset: AssetId) extends WalletAssetError, NotFound {
  def message: String = s"Asset ${asset.toLong} is not enabled in this wallet"
}

final case class WalletAssetFolderNotFound(folder: FolderId) extends WalletAssetError, NotFound {
  def message: String = s"Folder ${folder.toLong} not found for wallet assets"
}

final case class WalletAssetLimitReached(limit: Int) extends WalletAssetError, Conflict {
  def message: String = s"A wallet has at most $limit assets"
}

final case class DisplayAssetCannotBeDisabled(asset: AssetId) extends WalletAssetError, Conflict {
  def message: String = s"Asset ${asset.toLong} is the wallet's reporting currency and cannot be disabled"
}

final case class DisplayAssetNotEnabled(asset: AssetId) extends WalletAssetError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not an active asset of this wallet"
}
