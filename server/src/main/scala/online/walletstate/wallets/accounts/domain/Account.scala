package online.walletstate.wallets.accounts.domain

import online.walletstate.common.ids.WalletId
import online.walletstate.common.values.{Tag, Tags}
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.api.{AccountId, AccountName, AccountRef, AccountRole, AccountType, AssetId}
import online.walletstate.wallets.folders.domain.{FolderId, Positioned}
import zio.schema.{DeriveSchema, Schema}

/** `walletId` is internal and never leaves the server; `idx` is the position among the accounts of the same folder, kept by the server. */
final case class Account(
    id: AccountId,
    walletId: WalletId,
    `type`: AccountType,
    role: Option[AccountRole],
    folderId: Option[FolderId],
    name: AccountName,
    supportedAssets: List[AssetId],
    iconId: Option[IconId],
    tags: Tags,
    idx: Int,
    isActive: Boolean
) {
  def isSystem: Boolean = role.isDefined

  def ref: AccountRef = AccountRef(id, name, `type`, role, supportedAssets, isActive)
}

object Account {
  given Positioned[Account] = new Positioned[Account] {
    type Id = AccountId
    def id(a: Account): AccountId              = a.id
    def withIdx(a: Account, idx: Int): Account = a.copy(idx = idx)
  }
}

final case class AccountView(
    id: AccountId,
    `type`: AccountType,
    role: Option[AccountRole],
    folder: Option[FolderId],
    name: AccountName,
    supportedAssets: List[AssetId],
    icon: Option[IconId],
    tags: List[Tag],
    idx: Int,
    isActive: Boolean
)

object AccountView {
  import Tags.toList

  def of(a: Account): AccountView =
    AccountView(a.id, a.`type`, a.role, a.folderId, a.name, a.supportedAssets, a.iconId, a.tags.toList, a.idx, a.isActive)

  given Schema[AccountView] = DeriveSchema.gen[AccountView]
}

/** A create body that passed validation. */
final case class NewAccount(
    `type`: AccountType,
    folder: Option[FolderId],
    name: AccountName,
    supportedAssets: List[AssetId],
    icon: Option[IconId],
    tags: Tags
)

/** An update body that passed validation; the type is not part of it. */
final case class AccountEdit(folder: Option[FolderId], name: AccountName, supportedAssets: List[AssetId], icon: Option[IconId], tags: Tags)

final case class AccountMove(folder: Option[FolderId], index: Int)
