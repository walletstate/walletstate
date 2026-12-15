package online.walletstate.wallets.accounts.http

import online.walletstate.common.values.TagInput
import online.walletstate.wallets.api.AssetId
import online.walletstate.wallets.folders.domain.FolderId
import zio.schema.{DeriveSchema, Schema}

final case class CreateAccountBody(
    `type`: String,
    folder: Option[FolderId],
    name: String,
    supportedAssets: List[AssetId],
    icon: Option[String],
    tags: List[TagInput]
)

object CreateAccountBody {
  given Schema[CreateAccountBody] = DeriveSchema.gen[CreateAccountBody]
}

final case class UpdateAccountBody(folder: Option[FolderId], name: String, supportedAssets: List[AssetId], icon: Option[String], tags: List[TagInput])

object UpdateAccountBody {
  given Schema[UpdateAccountBody] = DeriveSchema.gen[UpdateAccountBody]
}

final case class MoveAccountBody(folder: Option[FolderId], index: Int)

object MoveAccountBody {
  given Schema[MoveAccountBody] = DeriveSchema.gen[MoveAccountBody]
}
