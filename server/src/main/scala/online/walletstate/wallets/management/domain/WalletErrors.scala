package online.walletstate.wallets.management.domain

import online.walletstate.common.errors.*
import online.walletstate.common.ids.WalletId

sealed trait WalletError extends AppError

final case class WalletNotFound(id: WalletId) extends WalletError, NotFound {
  def message: String = s"Wallet ${id.toLong} not found"
}

final case class InviteNotFound() extends WalletError, NotFound {
  def message: String = "The invite code does not exist or was used"
}

final case class InviteExpired() extends WalletError, Forbidden {
  def message: String = "The invite code has expired"
}

final case class AlreadyWalletMember(wallet: WalletId) extends WalletError, Conflict {
  def message: String = s"Already a member of wallet ${wallet.toLong}"
}

final case class NotWalletOwner() extends WalletError, Forbidden {
  def message: String = "Only the wallet's Owner can rename it"
}
