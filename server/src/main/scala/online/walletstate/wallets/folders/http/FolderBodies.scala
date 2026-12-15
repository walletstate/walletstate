package online.walletstate.wallets.folders.http

import online.walletstate.wallets.folders.domain.FolderId
import zio.schema.{DeriveSchema, Schema}

/** The query of `GET /api/folders`; the kind is required, checked by the validator. */
final case class FolderQuery(kind: Option[String])

object FolderQuery {
  given Schema[FolderQuery] = DeriveSchema.gen[FolderQuery]
}

final case class CreateFolderBody(kind: String, parent: Option[FolderId], name: String)

object CreateFolderBody {
  given Schema[CreateFolderBody] = DeriveSchema.gen[CreateFolderBody]
}

final case class RenameFolderBody(name: String)

object RenameFolderBody {
  given Schema[RenameFolderBody] = DeriveSchema.gen[RenameFolderBody]
}

final case class MoveFolderBody(parent: Option[FolderId], index: Int)

object MoveFolderBody {
  given Schema[MoveFolderBody] = DeriveSchema.gen[MoveFolderBody]
}
