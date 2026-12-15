package online.walletstate.wallets.unsorted.domain

import online.walletstate.common.errors.*
import online.walletstate.wallets.api.EntryId

sealed trait UnsortedError extends AppError

final case class UnsortedPairInvalid(outgoing: EntryId, incoming: EntryId) extends UnsortedError, Conflict {
  def message: String = s"Entries ${outgoing.toLong} and ${incoming.toLong} are not the two halves of one transfer"
}

final case class UnsortedMergeNotFound(entry: EntryId) extends UnsortedError, NotFound {
  def message: String = s"Entry ${entry.toLong} is not a merged transfer"
}
