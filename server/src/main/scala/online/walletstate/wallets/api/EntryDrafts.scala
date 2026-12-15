package online.walletstate.wallets.api

import online.walletstate.common.context.WalletIO
import online.walletstate.common.values.Tags
import zio.NonEmptyChunk
import zio.schema.annotation.discriminatorName
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

final case class PostingDraft(account: AccountId, asset: AssetId, amount: Amount)

object PostingDraft {
  given Schema[PostingDraft] = DeriveSchema.gen[PostingDraft]
}

/** An entry that is not written yet. */
final case class EntryDraft(datetime: Instant, description: Option[EntryDescription], kind: EntryKind, tags: Tags, postings: List[PostingDraft])

/** What the ledger would refuse in a draft, discriminated by `kind`. */
@discriminatorName("kind")
enum DraftProblem {
  case AccountMissing(account: AccountId)
  case AccountRetired(account: AccountId)
  case AssetNotEnabled(asset: AssetId)
  case AssetNotSupported(account: AccountId, asset: AssetId)
  case Unbalanced(imbalances: List[Imbalance])
}

object DraftProblem {
  given Schema[DraftProblem] = DeriveSchema.gen[DraftProblem]
}

/** The ledger as a service other modules call: every method opens its own wallet transaction. */
trait EntryDrafts {

  /** The problems of each draft, in the order of `drafts`; opens its own wallet transaction. */
  def check(drafts: List[EntryDraft]): WalletIO[Nothing, List[List[DraftProblem]]]

  /**
   * Writes the draft as an entry authored by the context's user, in a wallet transaction of its own; what the write rules refuse comes back as
   * problems.
   */
  def create(draft: EntryDraft): WalletIO[NonEmptyChunk[DraftProblem], EntryId]
}
