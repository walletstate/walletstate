package online.walletstate.wallets.assets.http

import online.walletstate.wallets.api.AssetId
import online.walletstate.wallets.folders.domain.FolderId
import zio.schema.{DeriveSchema, Schema}

final case class EnableAssetBody(asset: AssetId)

object EnableAssetBody {
  given Schema[EnableAssetBody] = DeriveSchema.gen[EnableAssetBody]
}

final case class UpdateWalletAssetBody(folder: Option[FolderId], displayName: Option[String], icon: Option[String])

object UpdateWalletAssetBody {
  given Schema[UpdateWalletAssetBody] = DeriveSchema.gen[UpdateWalletAssetBody]
}

final case class MoveWalletAssetBody(folder: Option[FolderId], index: Int)

object MoveWalletAssetBody {
  given Schema[MoveWalletAssetBody] = DeriveSchema.gen[MoveWalletAssetBody]
}
