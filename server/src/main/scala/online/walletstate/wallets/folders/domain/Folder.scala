package online.walletstate.wallets.folders.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.{IdCompanion, WalletId}
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import zio.schema.{DeriveSchema, Schema}

opaque type FolderId = Long
object FolderId extends IdCompanion[FolderId]

enum FolderKind {
  case Accounts, Assets, Income, Expense, Subjects
}

object FolderKind extends EnumCompanion[FolderKind] {
  given Schema[FolderKind] = DeriveSchema.gen[FolderKind]
}

opaque type FolderName = String

object FolderName extends ValueCompanion[String, FolderName](Constraint.text(maxLength = 64)) {
  given Example[FolderName] = Example.of("Банки")
}

/** A folder as stored: field names are the column names, so Quill maps it to `folders` without a schema. */
final case class Folder(id: FolderId, walletId: WalletId, kind: FolderKind, parentId: Option[FolderId], name: FolderName, idx: Int)

/** A folder as the API shows it: a member never sees the wallet; `idx` is the position among siblings, kept by the server. */
final case class FolderView(id: FolderId, kind: FolderKind, parent: Option[FolderId], name: FolderName, idx: Int)

object FolderView {
  def of(f: Folder): FolderView = FolderView(f.id, f.kind, f.parentId, f.name, f.idx)

  given Schema[FolderView] = DeriveSchema.gen[FolderView]
}

final case class NewFolder(kind: FolderKind, parent: Option[FolderId], name: FolderName)

final case class FolderMove(parent: Option[FolderId], index: Int)
