package online.walletstate.wallets.entries.domain

import online.walletstate.wallets.api.{AccountId, AssetId, EntryId, Imbalance}
import online.walletstate.common.errors.*

import online.walletstate.wallets.subjects.domain.SubjectId
sealed trait EntryError extends AppError

final case class EntryNotFound(id: EntryId) extends EntryError, NotFound {
  def message: String = s"Entry ${id.toLong} not found"
}

final case class EntryAccountNotFound(account: AccountId) extends EntryError, NotFound {
  def message: String = s"Account ${account.toLong} not found"
}

final case class EntryAssetNotEnabled(asset: AssetId) extends EntryError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not enabled in this wallet"
}

final case class EntryAssetNotSupported(account: AccountId, asset: AssetId) extends EntryError, Conflict {
  def message: String = s"Account ${account.toLong} does not support asset ${asset.toLong}"
}

final case class EntryAccountRetired(account: AccountId) extends EntryError, Conflict {
  def message: String = s"Account ${account.toLong} is retired"
}

final case class EntrySubjectNotFound(subject: SubjectId) extends EntryError, NotFound {
  def message: String = s"Subject ${subject.toLong} not found"
}

final case class EntrySubjectRetired(subject: SubjectId) extends EntryError, Conflict {
  def message: String = s"Subject ${subject.toLong} is retired"
}

final case class EntryUnbalanced(imbalances: List[Imbalance]) extends EntryError, Invalid {
  def message: String = s"Postings do not sum to zero for ${imbalances.map(_.asset.toLong).mkString(", ")}"
}

final case class EntryFormAccountMismatch(field: String, account: AccountId) extends EntryError, Invalid {
  def message: String = s"Account ${account.toLong} has the wrong type for $field"
}

final case class EntryVersionConflict(id: EntryId, current: Int) extends EntryError, Conflict {
  def message: String = s"Entry ${id.toLong} is at version $current"
}
