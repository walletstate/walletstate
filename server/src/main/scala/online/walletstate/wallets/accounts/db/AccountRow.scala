package online.walletstate.wallets.accounts.db

import online.walletstate.common.ids.WalletId
import online.walletstate.common.values.Tags
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.accounts.domain.*
import online.walletstate.wallets.api.{AccountId, AccountName, AccountRole, AccountType, AssetId}
import online.walletstate.wallets.folders.domain.{FolderId, Positioned}

/** The `accounts` row: the aggregate without its supported assets, which live in `account_assets`. */
final case class AccountRow(
    walletId: WalletId,
    id: AccountId,
    `type`: AccountType,
    role: Option[AccountRole],
    folderId: Option[FolderId],
    name: AccountName,
    iconId: Option[IconId],
    tags: Tags,
    idx: Int,
    isActive: Boolean
) {
  def toAccount(assets: List[AssetId]): Account =
    Account(id, walletId, `type`, role, folderId, name, assets, iconId, tags, idx, isActive)
}

object AccountRow {
  def of(a: Account): AccountRow = AccountRow(a.walletId, a.id, a.`type`, a.role, a.folderId, a.name, a.iconId, a.tags, a.idx, a.isActive)

  given Positioned[AccountRow] = new Positioned[AccountRow] {
    type Id = AccountId
    def id(a: AccountRow): AccountId                 = a.id
    def withIdx(a: AccountRow, idx: Int): AccountRow = a.copy(idx = idx)
  }
}

/** The `account_assets` row: one supported asset at its position. */
final case class AccountAsset(walletId: WalletId, accountId: AccountId, assetId: AssetId, idx: Int)
