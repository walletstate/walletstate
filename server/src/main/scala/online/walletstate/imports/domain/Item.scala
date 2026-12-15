package online.walletstate.imports.domain

import online.walletstate.common.ids.WalletId
import online.walletstate.common.paging.{CursorKey, Page}
import online.walletstate.wallets.api.EntryId
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** The field values of a row as text and the problems of those that could not be read. */
final case class StoredRow(fields: List[PreviewField], problems: List[ExtractProblem])

object StoredRow {
  given Schema[StoredRow] = DeriveSchema.gen[StoredRow]
}

/**
 * One row of a delivery. `outcome` is the draft with the problems the ledger found (or refused), or the skip reason; `entryId` is set exactly when
 * the item is `Committed`. `walletId` is internal and never leaves the server.
 */
final case class Item(
    walletId: WalletId,
    id: ItemId,
    deliveryId: DeliveryId,
    sourceId: SourceId,
    idx: Int,
    receivedAt: Instant,
    dedupKey: Option[String],
    status: ItemStatus,
    row: StoredRow,
    outcome: PreviewOutcome,
    entryId: Option[EntryId],
    updatedAt: Instant
)

final case class ItemView(
    id: ItemId,
    delivery: DeliveryId,
    index: Int,
    receivedAt: Instant,
    dedupKey: Option[String],
    status: ItemStatus,
    fields: List[PreviewField],
    problems: List[ExtractProblem],
    outcome: PreviewOutcome,
    entry: Option[EntryId]
)

object ItemView {
  def of(i: Item): ItemView =
    ItemView(i.id, i.deliveryId, i.idx, i.receivedAt, i.dedupKey, i.status, i.row.fields, i.row.problems, i.outcome, i.entryId)

  given Schema[ItemView]       = DeriveSchema.gen[ItemView]
  given Schema[Page[ItemView]] = Page.schema[ItemView]("ItemPage")
}

/** An item's place in the list, newest first. */
final case class ItemKey(receivedAt: Instant, delivery: DeliveryId, index: Int)

object ItemKey {
  given CursorKey[ItemKey] = new CursorKey[ItemKey] {
    def encode(key: ItemKey): String = s"${key.receivedAt}|${key.delivery.toLong}|${key.index}"

    def decode(raw: String): Option[ItemKey] =
      raw.split('|') match {
        case Array(at, delivery, index) =>
          for {
            t <- scala.util.Try(Instant.parse(at)).toOption
            d <- DeliveryId.parse(delivery).toOption
            i <- index.toIntOption
          } yield ItemKey(t, d, i)
        case _ => None
      }
  }
}

/** The items per status after re-mapping. */
final case class RemapView(counts: List[StatusCount])

object RemapView {
  given Schema[RemapView] = DeriveSchema.gen[RemapView]
}
