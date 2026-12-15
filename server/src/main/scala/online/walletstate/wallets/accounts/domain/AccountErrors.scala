package online.walletstate.wallets.accounts.domain

import online.walletstate.common.errors.*
import online.walletstate.wallets.api.{AccountId, AccountName, AssetId}
import online.walletstate.wallets.folders.domain.FolderId
sealed trait AccountError extends AppError

final case class AccountNotFound(id: AccountId) extends AccountError, NotFound {
  def message: String = s"Account ${id.toLong} not found"
}

final case class AccountFolderNotFound(folder: FolderId) extends AccountError, NotFound {
  def message: String = s"Folder ${folder.toLong} not found for this account"
}

final case class SupportedAssetNotFound(asset: AssetId) extends AccountError, NotFound {
  def message: String = s"Asset ${asset.toLong} not found or retired"
}

final case class AccountNameTaken(name: AccountName) extends AccountError, Conflict {
  def message: String = s"An account named ${name.value} already exists"
}

final case class AccountLimitReached(limit: Int) extends AccountError, Conflict {
  def message: String = s"A wallet has at most $limit accounts in one tree"
}

final case class SystemAccountReadOnly(id: AccountId) extends AccountError, Conflict {
  def message: String = s"Account ${id.toLong} is a system account and cannot be changed"
}
