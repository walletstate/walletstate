package online.walletstate.wallets.assets.http

import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.assets.domain.*
import online.walletstate.wallets.folders.domain.FolderId
import zio.prelude.Validation

object WalletAssetsValidation {

  private def passThrough[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  val update: Validator[UpdateWalletAssetBody, WalletAssetEdit] =
    Validator(
      passThrough[UpdateWalletAssetBody, Option[FolderId]](_.folder),
      Validator.field("displayName", (b: UpdateWalletAssetBody) => b.displayName, Constraint.optional(AssetDisplayName.constraint)),
      Validator.field("icon", (b: UpdateWalletAssetBody) => b.icon, Constraint.optional(IconId.constraint))
    )(WalletAssetEdit.apply)

  val move: Validator[MoveWalletAssetBody, WalletAssetMove] =
    Validator(
      Validator.field("index", (b: MoveWalletAssetBody) => b.index, Constraint.range(0, Int.MaxValue)),
      passThrough[MoveWalletAssetBody, Option[FolderId]](_.folder)
    )((index, folder) => WalletAssetMove(folder, index))
}
