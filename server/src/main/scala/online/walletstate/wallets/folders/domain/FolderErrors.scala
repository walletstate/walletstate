package online.walletstate.wallets.folders.domain

import online.walletstate.wallets.api.FolderId
import online.walletstate.common.errors.*

sealed trait FolderError extends AppError

final case class FolderNotFound(id: FolderId) extends FolderError, NotFound {
  def message: String = s"Folder ${id.toLong} not found"
}

final case class ParentFolderNotFound(parent: FolderId) extends FolderError, NotFound {
  def message: String = s"Parent folder ${parent.toLong} not found"
}

final case class FolderNameTaken(name: FolderName) extends FolderError, Conflict {
  def message: String = s"A folder named ${name.value} already exists here"
}

final case class FolderTooDeep(maxDepth: Int) extends FolderError, Conflict {
  def message: String = s"Folders nest at most $maxDepth levels"
}

final case class FolderCycle(id: FolderId, parent: FolderId) extends FolderError, Conflict {
  def message: String = s"Folder ${id.toLong} cannot move into itself or its subfolder ${parent.toLong}"
}

final case class FolderNotEmpty(id: FolderId) extends FolderError, Conflict {
  def message: String = s"Folder ${id.toLong} still has subfolders"
}

final case class FolderLimitReached(limit: Int) extends FolderError, Conflict {
  def message: String = s"A wallet has at most $limit folders of one kind"
}
