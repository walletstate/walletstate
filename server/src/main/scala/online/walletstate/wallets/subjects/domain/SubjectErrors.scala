package online.walletstate.wallets.subjects.domain

import online.walletstate.wallets.api.SubjectId
import online.walletstate.common.errors.*
import online.walletstate.wallets.api.FolderId

sealed trait SubjectError extends AppError

final case class SubjectNotFound(id: SubjectId) extends SubjectError, NotFound {
  def message: String = s"Subject ${id.toLong} not found"
}

final case class SubjectFolderNotFound(folder: FolderId) extends SubjectError, NotFound {
  def message: String = s"Folder ${folder.toLong} not found for this subject"
}

/** `field` is `link.asset` or `link.account`. */
final case class SubjectLinkNotFound(field: String) extends SubjectError, NotFound {
  def message: String = s"The target of $field was not found or is not available"
}

final case class SubjectNameTaken(name: SubjectName) extends SubjectError, Conflict {
  def message: String = s"A subject named ${name.value} already exists"
}

final case class SubjectLimitReached(limit: Int) extends SubjectError, Conflict {
  def message: String = s"A wallet has at most $limit subjects"
}

final case class SubjectLinkLocked(id: SubjectId) extends SubjectError, Conflict {
  def message: String = s"Subject ${id.toLong} has deposit terms or holding settings, so its link cannot change"
}
