package online.walletstate.wallets.access.domain

import online.walletstate.common.errors.*
import online.walletstate.common.ids.WalletId

sealed trait AccessError extends AppError

final case class AccessTokenWalletNotFound(id: WalletId) extends AccessError, NotFound {
  def message: String = s"Wallet ${id.toLong} not found"
}

final case class AccessTokenAdminRequired() extends AccessError, Forbidden {
  def message: String = "Only an administrator can create an admin token"
}

final case class AccessTokenNotFound(id: AccessTokenId) extends AccessError, NotFound {
  def message: String = s"Access token ${id.toLong} not found"
}

final case class AccessTokenLimitReached(limit: Int) extends AccessError, Conflict {
  def message: String = s"At most $limit access tokens are allowed; revoke one first"
}
