package online.walletstate.imports.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.paging.{Page, PageRequest}
import online.walletstate.common.time.WalletStateClock
import online.walletstate.common.values.Tags
import online.walletstate.imports.db.IngestQueries
import online.walletstate.imports.domain.*
import online.walletstate.wallets.api.{EntryDraft, EntryDrafts, EntryId, LedgerRefs, TransferPairs}
import zio.*

import java.nio.charset.StandardCharsets
import java.sql.SQLException

trait IngestService {

  /**
   * Stores a payload received at a public hook and processes it, for the source that has the secret. It never fails: an unknown secret or an inactive
   * source stores nothing, and a defect after the delivery is stored is logged.
   */
  def receive(secret: String, payload: String): UIO[Unit]

  def items(source: SourceId, statuses: List[ItemStatus], page: PageRequest[ItemKey]): WalletIO[SourceNotFound, Page[Item]]
  def deliveries(source: SourceId, page: PageRequest[DeliveryKey]): WalletIO[SourceNotFound, Page[DeliveryView]]
  def payload(delivery: DeliveryId): WalletIO[DeliveryNotFound, Option[String]]

  /** Writes the stored drafts of the named items, or of every pending item, as entries by the caller; the items as they are afterwards. */
  def commit(source: SourceId, items: Option[List[ItemId]]): WalletIO[SourceNotFound | ItemsNotFound | ItemsNotPending, List[Item]]

  /** Discards the named items, or every pending item; the items as they are afterwards. */
  def discard(source: SourceId, items: Option[List[ItemId]]): WalletIO[SourceNotFound | ItemsNotFound | ItemsNotPending, List[Item]]

  /** Maps the items that are not final again from their deliveries; the items per status afterwards. */
  def remap(source: SourceId): WalletIO[SourceNotFound, List[StatusCount]]
}

final case class IngestServiceLive(quill: WalletStateQuill, ids: IdGenerator, refs: LedgerRefs, drafts: EntryDrafts, transfers: TransferPairs)
    extends IngestService,
      IngestQueries,
      MapperRefs {

  def receive(secret: String, payload: String): UIO[Unit] =
    ZIO
      .foreach(WebhookSecret.from(secret))(s => quill.bySecret(secret)(sourceBySecret(s)).orDie)
      .map(_.flatten)
      .flatMap {
        case Some(source) if source.isActive => accept(source, payload)
        case _                               => ZIO.logInfo("A webhook delivery to an unknown or inactive source was ignored")
      }
      .catchAllCause(cause => ZIO.logErrorCause("A webhook delivery failed", cause))

  // The ingest works in the source's wallet as the member who last saved the source.
  private def accept(source: Source, payload: String): UIO[Unit] =
    for {
      id  <- ids.next[DeliveryId]
      now <- WalletStateClock.now
      tooLarge = payload.getBytes(StandardCharsets.UTF_8).length > Delivery.MaxPayloadBytes
      delivery = Delivery(source.walletId, id, source.id, now, Option.unless(tooLarge)(payload), Option.when(tooLarge)(DeliveryProblem.TooLarge))
      _ <- (for {
        _     <- quill.inWallet(insertDelivery(delivery)).orDie
        items <- ZIO.unless(tooLarge)(process(source, List(delivery)))
        _     <-
          ZIO.when(source.commitMode == CommitMode.Auto)(ZIO.foreachDiscard(items.toList.flatten.filter(_.status == ItemStatus.Pending))(commitItem))
      } yield ()).uninterruptible.provideEnvironment(ZEnvironment(WalletContext.internal(source.updatedBy, source.walletId, now)))
    } yield ()

  def items(source: SourceId, statuses: List[ItemStatus], page: PageRequest[ItemKey]): WalletIO[SourceNotFound, Page[Item]] =
    quill.inWallet(
      for {
        _    <- existing(source)
        rows <- itemPage(source, statuses, page).orDie
      } yield Page.of(rows, page)(i => ItemKey(i.receivedAt, i.deliveryId, i.idx))
    )

  def deliveries(source: SourceId, page: PageRequest[DeliveryKey]): WalletIO[SourceNotFound, Page[DeliveryView]] =
    quill.inWallet(
      for {
        _    <- existing(source)
        rows <- deliveryPage(source, page).orDie
        result = Page.of(rows, page)(d => DeliveryKey(d.receivedAt, d.id))
        counts <- deliveryCounts(source, result.items.map(_.id)).orDie
      } yield result.map(d => DeliveryView.of(d, counts.getOrElse(d.id, Nil)))
    )

  def payload(delivery: DeliveryId): WalletIO[DeliveryNotFound, Option[String]] =
    quill.inWallet(deliveryById(delivery)).orDie.someOrFail(DeliveryNotFound(delivery)).map(_.payload)

  def commit(source: SourceId, items: Option[List[ItemId]]): WalletIO[SourceNotFound | ItemsNotFound | ItemsNotPending, List[Item]] =
    for {
      targets <- targets(source, items, allowed = Set(ItemStatus.Pending))
      _       <- ZIO.foreachDiscard(targets)(commitItem)
      after   <- reread(source, targets)
    } yield after

  def discard(source: SourceId, items: Option[List[ItemId]]): WalletIO[SourceNotFound | ItemsNotFound | ItemsNotPending, List[Item]] =
    for {
      targets <- targets(source, items, allowed = Set(ItemStatus.Pending, ItemStatus.Committing))
      now     <- WalletStateClock.now
      _       <- quill.inWallet(discardItems(targets.map(_.id), now)).orDie
      after   <- reread(source, targets)
    } yield after

  def remap(source: SourceId): WalletIO[SourceNotFound, List[StatusCount]] =
    for {
      found      <- quill.inWallet(sourceById(source)).orDie.someOrFail(SourceNotFound(source))
      deliveries <- quill.inWallet(deliveriesToRemap(source)).orDie
      _          <- ZIO.when(deliveries.nonEmpty)(process(found, deliveries))
      counts     <- quill.inWallet(statusCounts(source)).orDie
    } yield counts

  private def existing(source: SourceId): IO[SourceNotFound, Source] = sourceById(source).orDie.someOrFail(SourceNotFound(source))

  private def inOrder(items: List[Item]): List[Item] = items.sortBy(i => (i.receivedAt, i.deliveryId.toLong, i.idx))

  private def reread(source: SourceId, targets: List[Item]): WalletIO[Nothing, List[Item]] =
    quill.inWallet(itemsByIds(source, targets.map(_.id))).orDie.map(inOrder)

  // The items a commit or a discard acts on: the named ones, which must all be of the source and in an allowed status, or every pending one.
  private def targets(
      source: SourceId,
      named: Option[List[ItemId]],
      allowed: Set[ItemStatus]
  ): WalletIO[SourceNotFound | ItemsNotFound | ItemsNotPending, List[Item]] =
    quill.inWallet[Any, SourceNotFound | ItemsNotFound | ItemsNotPending, List[Item]](
      for {
        _     <- existing(source)
        found <- named.fold[IO[ItemsNotFound | ItemsNotPending, List[Item]]](pendingItems(source).orDie) { ids =>
          for {
            rows <- itemsByIds(source, ids.distinct).orDie
            missing = ids.distinct.filterNot(rows.map(_.id).toSet)
            _ <- ZIO.fail(ItemsNotFound(missing)).when(missing.nonEmpty)
            refused = rows.filterNot(i => allowed.contains(i.status)).map(_.id)
            _ <- ZIO.fail(ItemsNotPending(refused)).when(refused.nonEmpty)
          } yield rows
        }
      } yield inOrder(found)
    )

  /**
   * Claims the pending item, writes its stored draft to the ledger and records the answer: three steps in separate transactions, never one with the
   * ledger's. An item that is no longer pending is left alone.
   */
  private def commitItem(item: Item): WalletIO[Nothing, Unit] =
    item.outcome match {
      case PreviewOutcome.Drafted(draft, _) =>
        for {
          claimedAt <- WalletStateClock.now
          claimed <- quill.inWallet(shareSource(item.sourceId).orDie.flatMap(ZIO.when(_)(claimItem(item.id, claimedAt)).map(_.contains(true)))).orDie
          _       <- ZIO.when(claimed) {
            drafts.create(EntryDraft(draft.datetime, draft.description, draft.kind, Tags.of(draft.tags), draft.postings)).foldZIO(
              problems =>
                WalletStateClock.now.flatMap(now =>
                  quill.inWallet(markFailed(item.id, PreviewOutcome.Drafted(draft, problems.toList), now)).orDie
                ),
              entry =>
                WalletStateClock.now.flatMap(now => quill.inWallet(markCommitted(item.id, entry, now)).orDie) *> mergeWithPair(entry)
            )
          }
        } yield ()
      case PreviewOutcome.Skipped(_) => ZIO.unit
    }

  /**
   * Asks the ledger to merge the entry just written with the one partner it has, if that partner was written from an item as well. Three separate
   * steps, each in its own transaction, and never part of the commit: whatever goes wrong here is logged, and the item stays committed with its pair
   * left in the queue.
   */
  private def mergeWithPair(entry: EntryId): WalletIO[Nothing, Unit] =
    (for {
      candidate <- transfers.soleCandidate(entry)
      partner = candidate.map(c => if (c.outgoing.entry == entry) c.incoming.entry else c.outgoing.entry)
      imported <- ZIO.foreach(partner)(p => quill.inWallet(isImportedEntry(p)).orDie)
      _        <- ZIO.foreachDiscard(candidate.filter(_ => imported.contains(true)))(transfers.merge)
    } yield ()).catchAllCause(cause => ZIO.logErrorCause("Merging an imported entry with its pair failed", cause))

  // Maps the deliveries' payloads (oldest first), then writes their items in one journal transaction: the items that are not final are replaced.
  private def process(source: Source, deliveries: List[Delivery]): WalletIO[Nothing, List[Item]] =
    for {
      mapper <- quill
        .inWallet(mapperById(source.mapperId))
        .orDie
        .someOrFail(new IllegalStateException(s"The mapper of source ${source.id.toLong} is gone"))
        .orDie
      mapped <- ZIO.foreach(deliveries) { d =>
        mapPayload(mapper.format, mapper.extract, mapper.bindings, d.payload.getOrElse(""), Int.MaxValue).either.map(d -> _)
      }
      items <- quill.inWallet[Any, Nothing, List[Item]](
        (for {
          _       <- deleteRemappableItems(source.id, deliveries.map(_.id))
          kept    <- itemsOfDeliveries(source.id, deliveries.map(_.id)).map(_.map(i => (i.deliveryId, i.idx)).toSet)
          written <- ZIO.foreach(mapped) { (delivery, result) =>
            result match {
              case Left(unreadable: MapperSampleUnreadable) =>
                setDeliveryProblem(delivery.id, Some(DeliveryProblem.Unreadable(unreadable.reason))).as(Nil)
              case Left(_)        => ZIO.die(new IllegalStateException(s"A lookup of mapper ${mapper.id.toLong} is gone"))
              case Right(payload) =>
                setDeliveryProblem(delivery.id, None).when(delivery.problem.isDefined) *>
                  ZIO.foreach(payload.rows.filterNot(m => kept.contains((delivery.id, m.row.index))))(store(source, mapper, delivery, _))
            }
          }
        } yield written.flatten).orDie
      )
    } yield items

  // A row becomes an item: skipped by the mapper or for want of a dedup key, failed on a ledger problem, a duplicate of a live item, or pending.
  private def store(source: Source, mapper: Mapper, delivery: Delivery, mapped: MappedRow): IO[SQLException, Item] = {
    val key               = DedupKey.of(source.dedup, mapped.row, delivery.payload.getOrElse(""))
    val preview           = PreviewRow.of(mapped.row, mapper.extract, mapped.outcome)
    val (status, outcome) = (mapped.outcome, key) match {
      case (PreviewOutcome.Skipped(_), _) => (ItemStatus.Skipped, mapped.outcome)
      case (_, None)                      => (ItemStatus.Skipped, PreviewOutcome.Skipped(SkipReason.MissingValue("dedup")))
      case (PreviewOutcome.Drafted(_, problems), _) if problems.nonEmpty => (ItemStatus.Failed, mapped.outcome)
      case _                                                             => (ItemStatus.Pending, mapped.outcome)
    }
    for {
      id  <- ids.next[ItemId]
      now <- WalletStateClock.now
      item = Item(
        source.walletId,
        id,
        delivery.id,
        source.id,
        mapped.row.index,
        delivery.receivedAt,
        key,
        status,
        StoredRow(preview.fields, preview.problems),
        outcome,
        None,
        now
      )
      stored <-
        if (status != ItemStatus.Pending) insertItem(item).as(item)
        else
          insertItemUnlessDuplicate(item).flatMap {
            case true  => ZIO.succeed(item)
            case false => insertItem(item.copy(status = ItemStatus.Duplicate)).as(item.copy(status = ItemStatus.Duplicate))
          }
    } yield stored
  }
}

object IngestServiceLive {
  val layer = ZLayer.fromFunction(IngestServiceLive.apply)
}
