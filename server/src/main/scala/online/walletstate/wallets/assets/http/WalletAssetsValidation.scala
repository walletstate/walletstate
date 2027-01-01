package online.walletstate.wallets.assets.http

import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.assets.domain.*
import online.walletstate.wallets.api.FolderId

object WalletAssetsValidation {

  val update: Validator[UpdateWalletAssetBody, WalletAssetEdit] =
    Validator(
      Validator.pass[UpdateWalletAssetBody, Option[FolderId]](_.folder),
      Validator.field("displayName", (b: UpdateWalletAssetBody) => b.displayName, Constraint.optional(AssetDisplayName.constraint)),
      Validator.field("icon", (b: UpdateWalletAssetBody) => b.icon, Constraint.optional(IconId.constraint))
    )(WalletAssetEdit.apply)

  val move: Validator[MoveWalletAssetBody, WalletAssetMove] =
    Validator(
      Validator.field("index", (b: MoveWalletAssetBody) => b.index, Constraint.range(0, Int.MaxValue)),
      Validator.pass[MoveWalletAssetBody, Option[FolderId]](_.folder)
    )((index, folder) => WalletAssetMove(folder, index))
}
