package online.walletstate.wallets.folders.http

import online.walletstate.wallets.api.FolderId
import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.wallets.folders.domain.*
import zio.prelude.Validation

object FoldersValidation {

  val list: Validator[FolderQuery, FolderKind] =
    Validator(Validator.field("kind", (q: FolderQuery) => q.kind.getOrElse(""), FolderKind.constraint))(identity)

  val create: Validator[CreateFolderBody, NewFolder] =
    Validator(
      Validator.field("kind", (b: CreateFolderBody) => b.kind, FolderKind.constraint),
      Validator.field("name", (b: CreateFolderBody) => b.name, FolderName.constraint),
      Validator[CreateFolderBody, Option[FolderId]](Nil, b => Validation.succeed(b.parent))
    )((kind, name, parent) => NewFolder(kind, parent, name))

  val rename: Validator[RenameFolderBody, FolderName] =
    Validator(Validator.field("name", (b: RenameFolderBody) => b.name, FolderName.constraint))(identity)

  val move: Validator[MoveFolderBody, FolderMove] =
    Validator(
      Validator.field("index", (b: MoveFolderBody) => b.index, Constraint.range(0, Int.MaxValue)),
      Validator[MoveFolderBody, Option[FolderId]](Nil, b => Validation.succeed(b.parent))
    )((index, parent) => FolderMove(parent, index))
}
