package online.walletstate.wallets.unsorted.domain

import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.paging.{CursorKey, Page}
import online.walletstate.wallets.api.{Amount, AssetId, EntryId}
import online.walletstate.wallets.entries.domain.{Entry, EntryView}
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/**
 * A transfer made of two entries: `entryId` is the entry that was kept and `absorbedId` the one that was deleted; the versions are those the two had
 * before the merge. `walletId` is internal and never leaves the server.
 */
final case class EntryMerge(
    walletId: WalletId,
    entryId: EntryId,
    absorbedId: EntryId,
    entryVersion: Int,
    absorbedVersion: Int,
    automatic: Boolean,
    mergedBy: UserId,
    mergedAt: Instant
)

/** A pair that a member said is not one, or that was unmerged. */
final case class UnsortedDismissal(walletId: WalletId, outgoingId: EntryId, incomingId: EntryId)

final case class PairedEntries(outgoing: Entry, incoming: Entry)

final case class PairView(outgoing: EntryView, incoming: EntryView)

object PairView {
  def of(p: PairedEntries): PairView = PairView(EntryView.of(p.outgoing), EntryView.of(p.incoming))

  given Schema[PairView] = DeriveSchema.gen[PairView]
}

final case class MergedTransfer(entry: Entry, merge: EntryMerge)

final case class MergeView(entry: EntryView, absorbed: EntryId, automatic: Boolean, mergedBy: UserId, mergedAt: Instant)

object MergeView {
  def of(m: MergedTransfer): MergeView = MergeView(EntryView.of(m.entry), m.merge.absorbedId, m.merge.automatic, m.merge.mergedBy, m.merge.mergedAt)

  given Schema[MergeView]       = DeriveSchema.gen[MergeView]
  given Schema[Page[MergeView]] = Page.schema[MergeView]("MergePage")
}

/** The balance of `Unsorted` in an asset; zero balances are never listed. */
final case class UnsortedBalance(asset: AssetId, amount: Amount)

object UnsortedBalance {
  given Schema[UnsortedBalance] = DeriveSchema.gen[UnsortedBalance]
}

final case class UnsortedSummary(entries: Int, balances: List[UnsortedBalance])

object UnsortedSummary {
  given Schema[UnsortedSummary] = DeriveSchema.gen[UnsortedSummary]
}

final case class MergeKey(mergedAt: Instant, entry: EntryId)

object MergeKey {
  given CursorKey[MergeKey] = new CursorKey[MergeKey] {
    def encode(key: MergeKey): String = s"${key.mergedAt}|${key.entry.toLong}"

    def decode(raw: String): Option[MergeKey] =
      raw.split('|') match {
        case Array(at, id) => for { t <- scala.util.Try(Instant.parse(at)).toOption; i <- EntryId.parse(id).toOption } yield MergeKey(t, i)
        case _             => None
      }
  }
}
