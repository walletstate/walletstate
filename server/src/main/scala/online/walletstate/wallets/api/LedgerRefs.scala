package online.walletstate.wallets.api

import online.walletstate.common.context.WalletIO
import online.walletstate.common.values.Zone

/** An account as other modules see it. */
final case class AccountRef(
    id: AccountId,
    name: AccountName,
    `type`: AccountType,
    role: Option[AccountRole],
    supportedAssets: List[AssetId],
    isActive: Boolean
) {
  def isSystem: Boolean = role.isDefined
}

/** Reads of the current wallet that other modules need; each opens its own wallet transaction. */
trait LedgerRefs {

  /** The accounts among `ids` that the wallet has, retired and system ones included. */
  def accounts(ids: Set[AccountId]): WalletIO[Nothing, List[AccountRef]]

  /** The assets among `ids` that are active in the wallet. */
  def enabledAssets(ids: Set[AssetId]): WalletIO[Nothing, Set[AssetId]]

  def systemAccount(role: AccountRole): WalletIO[Nothing, AccountId]

  def zone: WalletIO[Nothing, Zone]
}
