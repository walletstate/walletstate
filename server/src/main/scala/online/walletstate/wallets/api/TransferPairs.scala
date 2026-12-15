package online.walletstate.wallets.api

import online.walletstate.common.context.WalletIO
import zio.schema.{DeriveSchema, Schema}

final case class EntryRevision(entry: EntryId, version: Int)

object EntryRevision {
  given Schema[EntryRevision] = DeriveSchema.gen[EntryRevision]
}

/** Two entries on `Unsorted` that are the two halves of one transfer: the outgoing one (money left its account) and the incoming one. */
final case class TransferCandidate(outgoing: EntryRevision, incoming: EntryRevision)

object TransferCandidate {
  given Schema[TransferCandidate] = DeriveSchema.gen[TransferCandidate]
}

/** The ledger's side of merging the two halves of a transfer after an import wrote one of them; every method opens its own wallet transaction. */
trait TransferPairs {

  /** The one partner the entry has by the automatic rule, with both versions; none when it has none or several. */
  def soleCandidate(entry: EntryId): WalletIO[Nothing, Option[TransferCandidate]]

  /** Merges the candidate when the automatic rule still holds under the locks of both entries; false when it no longer does. */
  def merge(candidate: TransferCandidate): WalletIO[Nothing, Boolean]
}
