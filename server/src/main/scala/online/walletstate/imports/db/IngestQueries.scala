package online.walletstate.imports.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.paging.{Cursor, Direction, PageRequest}
import online.walletstate.imports.domain.*
import online.walletstate.wallets.api.EntryId
import zio.*
import zio.json.JsonCodec as ZJsonCodec
import zio.schema.Schema
import zio.schema.codec.JsonCodec

import java.sql.SQLException
import java.time.Instant

/** Sources, deliveries and items: the ingest journal. */
trait IngestQueries {
  val quill: WalletStateQuill
  import quill.*

  given ZJsonCodec[DedupKey]        = JsonCodec.jsonCodec(Schema[DedupKey])
  given ZJsonCodec[DeliveryProblem] = JsonCodec.jsonCodec(Schema[DeliveryProblem])
  given ZJsonCodec[StoredRow]       = JsonCodec.jsonCodec(Schema[StoredRow])
  given ZJsonCodec[PreviewOutcome]  = JsonCodec.jsonCodec(Schema[PreviewOutcome])

  given MappedEncoding[DedupKey, JsonbValue[DedupKey]]               = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[DedupKey], DedupKey]               = MappedEncoding(_.value)
  given MappedEncoding[DeliveryProblem, JsonbValue[DeliveryProblem]] = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[DeliveryProblem], DeliveryProblem] = MappedEncoding(_.value)
  given MappedEncoding[StoredRow, JsonbValue[StoredRow]]             = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[StoredRow], StoredRow]             = MappedEncoding(_.value)
  given MappedEncoding[PreviewOutcome, JsonbValue[PreviewOutcome]]   = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[PreviewOutcome], PreviewOutcome]   = MappedEncoding(_.value)

  protected inline def sourceRows   = quote(querySchema[Source]("import_sources"))
  protected inline def deliveryRows = quote(querySchema[Delivery]("import_deliveries"))
  protected inline def itemRows     = quote(querySchema[Item]("import_items"))

  // ---- sources

  protected def allSources: IO[SQLException, List[Source]] = run(sourceRows)

  protected def sourceById(id: SourceId): IO[SQLException, Option[Source]] = run(sourceRows.filter(_.id == lift(id))).map(_.headOption)

  /** The source that has the secret: from a transaction that named it, the only one the database lets it read. */
  protected def sourceBySecret(secret: WebhookSecret): IO[SQLException, Option[Source]] =
    run(sourceRows.filter(_.secret.exists(_ == lift(secret)))).map(_.headOption)

  protected def sourcesUsingMapper(mapper: MapperId): IO[SQLException, List[Source]] = run(sourceRows.filter(_.mapperId == lift(mapper)))

  protected def insertSource(s: Source): IO[SQLException, Unit] = run(sourceRows.insertValue(lift(s))).unit

  protected def updateSource(s: Source): IO[SQLException, Unit] =
    run(
      sourceRows
        .filter(_.id == lift(s.id))
        .update(
          _.name       -> lift(s.name),
          _.mapperId   -> lift(s.mapperId),
          _.dedup      -> lift(s.dedup),
          _.commitMode -> lift(s.commitMode),
          _.isActive   -> lift(s.isActive),
          _.updatedBy  -> lift(s.updatedBy),
          _.updatedAt  -> lift(s.updatedAt)
        )
    ).unit

  protected def updateSecret(id: SourceId, secret: WebhookSecret): IO[SQLException, Unit] =
    run(sourceRows.filter(_.id == lift(id)).update(_.secret -> lift(Option(secret)))).unit

  protected def deleteSource(id: SourceId): IO[SQLException, Unit] = run(sourceRows.filter(_.id == lift(id)).delete).unit

  protected def sourceStatusCounts(sources: List[SourceId]): IO[SQLException, Map[SourceId, List[StatusCount]]] =
    run(itemRows.filter(_.sourceId.anyOf(lift(sources.map(_.toLong)))).groupByMap(i => (i.sourceId, i.status))(i =>
      (i.sourceId, i.status, count(i.idx))
    ))
      .map(_.groupBy(_._1).view.mapValues(_.map((_, status, n) => StatusCount(status, n.toInt)).sortBy(_.status.ordinal)).toMap)

  protected def lastDeliveries(sources: List[SourceId]): IO[SQLException, Map[SourceId, Instant]] =
    run(deliveryRows.filter(_.sourceId.anyOf(lift(sources.map(_.toLong)))).groupByMap(_.sourceId)(d => (d.sourceId, max(d.receivedAt)))).map(_.toMap)

  protected def hasEntries(source: SourceId): IO[SQLException, Boolean] =
    run(
      itemRows
        .filter(i => i.sourceId == lift(source) && (i.status == lift(ItemStatus.Committing) || i.status == lift(ItemStatus.Committed)))
        .nonEmpty
    )

  // ---- deliveries

  protected def insertDelivery(d: Delivery): IO[SQLException, Unit] = run(deliveryRows.insertValue(lift(d))).unit

  protected def deliveryById(id: DeliveryId): IO[SQLException, Option[Delivery]] =
    run(deliveryRows.filter(_.id == lift(id))).map(_.headOption)

  protected def setDeliveryProblem(id: DeliveryId, problem: Option[DeliveryProblem]): IO[SQLException, Unit] =
    run(deliveryRows.filter(_.id == lift(id)).update(_.problem -> lift(problem))).unit

  /** Up to `limit + 1` deliveries past the cursor in its direction, newest first being the list order. */
  protected def deliveryPage(source: SourceId, page: PageRequest[DeliveryKey]): IO[SQLException, List[Delivery]] = {
    val fetch = page.limit + 1
    page.cursor match {
      case None =>
        run(deliveryRows.filter(_.sourceId == lift(source)).sortBy(d => (d.receivedAt, d.id))(using Ord(Ord.desc, Ord.desc)).take(lift(fetch)))
      case Some(Cursor(key, Direction.Forward)) =>
        run(
          deliveryRows
            .filter(d => d.sourceId == lift(source) && before(d.receivedAt, d.id)(lift(key.receivedAt), lift(key.id)))
            .sortBy(d => (d.receivedAt, d.id))(using Ord(Ord.desc, Ord.desc))
            .take(lift(fetch))
        )
      case Some(Cursor(key, Direction.Backward)) =>
        run(
          deliveryRows
            .filter(d => d.sourceId == lift(source) && after(d.receivedAt, d.id)(lift(key.receivedAt), lift(key.id)))
            .sortBy(d => (d.receivedAt, d.id))(using Ord(Ord.asc, Ord.asc))
            .take(lift(fetch))
        )
    }
  }

  /**
   * The deliveries a re-map reprocesses, oldest first: those with items that are not final and those that were unreadable, if they kept a payload.
   */
  protected def deliveriesToRemap(source: SourceId): IO[SQLException, List[Delivery]] =
    run(
      deliveryRows
        .filter(d =>
          d.sourceId == lift(source) && d.payload.isDefined &&
            (d.problem.isDefined || itemRows.filter(i => i.deliveryId == d.id).isEmpty ||
              itemRows.filter(i => i.deliveryId == d.id && i.status.anyOfText(lift(IngestQueries.Remappable))).nonEmpty)
        )
        .sortBy(d => (d.receivedAt, d.id))(using Ord(Ord.asc, Ord.asc))
    )

  // ---- items

  protected def itemsByIds(source: SourceId, ids: List[ItemId]): IO[SQLException, List[Item]] =
    run(itemRows.filter(i => i.sourceId == lift(source) && i.id.anyOf(lift(ids.map(_.toLong)))))

  protected def itemById(id: ItemId): IO[SQLException, Option[Item]] = run(itemRows.filter(_.id == lift(id))).map(_.headOption)

  /** The source's pending items in the order they arrived. */
  protected def pendingItems(source: SourceId): IO[SQLException, List[Item]] =
    run(
      itemRows
        .filter(i => i.sourceId == lift(source) && i.status == lift(ItemStatus.Pending))
        .sortBy(i => (i.receivedAt, i.deliveryId, i.idx))(using Ord(Ord.asc, Ord.asc, Ord.asc))
    )

  protected def itemsOfDeliveries(source: SourceId, deliveries: List[DeliveryId]): IO[SQLException, List[Item]] =
    if (deliveries.isEmpty) ZIO.succeed(Nil)
    else run(itemRows.filter(i => i.sourceId == lift(source) && i.deliveryId.anyOf(lift(deliveries.map(_.toLong)))))

  /** Up to `limit + 1` items past the cursor in its direction, newest first being the list order; no statuses is every status. */
  protected def itemPage(source: SourceId, statuses: List[ItemStatus], page: PageRequest[ItemKey]): IO[SQLException, List[Item]] = {
    val fetch    = page.limit + 1
    val named    = statuses.map(_.toString)
    val filtered = statuses.nonEmpty
    page.cursor match {
      case None =>
        run(
          itemRows
            .filter(i => i.sourceId == lift(source) && (!lift(filtered) || i.status.anyOfText(lift(named))))
            .sortBy(i => (i.receivedAt, i.deliveryId, i.idx))(using Ord(Ord.desc, Ord.desc, Ord.desc))
            .take(lift(fetch))
        )
      case Some(Cursor(key, Direction.Forward)) =>
        run(
          itemRows
            .filter(i =>
              i.sourceId == lift(source) && (!lift(filtered) || i.status.anyOfText(lift(named))) &&
                before(i.receivedAt, i.deliveryId, i.idx)(lift(key.receivedAt), lift(key.delivery), lift(key.index))
            )
            .sortBy(i => (i.receivedAt, i.deliveryId, i.idx))(using Ord(Ord.desc, Ord.desc, Ord.desc))
            .take(lift(fetch))
        )
      case Some(Cursor(key, Direction.Backward)) =>
        run(
          itemRows
            .filter(i =>
              i.sourceId == lift(source) && (!lift(filtered) || i.status.anyOfText(lift(named))) &&
                after(i.receivedAt, i.deliveryId, i.idx)(lift(key.receivedAt), lift(key.delivery), lift(key.index))
            )
            .sortBy(i => (i.receivedAt, i.deliveryId, i.idx))(using Ord(Ord.asc, Ord.asc, Ord.asc))
            .take(lift(fetch))
        )
    }
  }

  protected def insertItem(i: Item): IO[SQLException, Unit] = run(itemRows.insertValue(lift(i))).unit

  /** Inserts a row that takes a dedup key; false when the source already has a live item with the key. */
  protected def insertItemUnlessDuplicate(i: Item): IO[SQLException, Boolean] =
    run(itemRows.insertValue(lift(i)).onConflictIgnore).map(_ > 0)

  protected def deleteRemappableItems(source: SourceId, deliveries: List[DeliveryId]): IO[SQLException, Unit] =
    ZIO.when(deliveries.nonEmpty)(
      run(itemRows.filter(i =>
        i.sourceId == lift(source) && i.deliveryId.anyOf(lift(deliveries.map(_.toLong))) && i.status.anyOfText(lift(IngestQueries.Remappable))
      ).delete)
    ).unit

  /** Takes the item from `Pending` to `Committing`; false when it is not pending any more, so it must not be written. */
  protected def lockSource(id: SourceId): IO[SQLException, Boolean] =
    run(quote(sql"SELECT 1 FROM import_sources WHERE id = ${lift(id)}::bigint FOR UPDATE".as[Query[Int]])).map(_.nonEmpty)

  protected def shareSource(id: SourceId): IO[SQLException, Boolean] =
    run(quote(sql"SELECT 1 FROM import_sources WHERE id = ${lift(id)}::bigint FOR SHARE".as[Query[Int]])).map(_.nonEmpty)

  protected def claimItem(id: ItemId, now: Instant): IO[SQLException, Boolean] =
    run(
      itemRows
        .filter(i => i.id == lift(id) && i.status == lift(ItemStatus.Pending))
        .update(_.status -> lift(ItemStatus.Committing), _.updatedAt -> lift(now))
    ).map(_ > 0)

  protected def markCommitted(id: ItemId, entry: EntryId, now: Instant): IO[SQLException, Unit] =
    run(
      itemRows
        .filter(_.id == lift(id))
        .update(_.status -> lift(ItemStatus.Committed), _.entryId -> lift(Option(entry)), _.updatedAt -> lift(now))
    ).unit

  /** Whether an item of the wallet was committed as the entry, which tells an imported entry from one written by hand. */
  protected def isImportedEntry(entry: EntryId): IO[SQLException, Boolean] =
    run(itemRows.filter(i => i.status == lift(ItemStatus.Committed) && i.entryId.exists(_ == lift(entry))).nonEmpty)

  protected def markFailed(id: ItemId, outcome: PreviewOutcome, now: Instant): IO[SQLException, Unit] =
    run(
      itemRows.filter(_.id == lift(id)).update(_.status -> lift(ItemStatus.Failed), _.outcome -> lift(outcome), _.updatedAt -> lift(now))
    ).unit

  /** Discards the items that are `Pending` or `Committing`. */
  protected def discardItems(ids: List[ItemId], now: Instant): IO[SQLException, Unit] =
    run(
      itemRows
        .filter(i => i.id.anyOf(lift(ids.map(_.toLong))) && (i.status == lift(ItemStatus.Pending) || i.status == lift(ItemStatus.Committing)))
        .update(_.status -> lift(ItemStatus.Discarded), _.updatedAt -> lift(now))
    ).unit

  protected def statusCounts(source: SourceId): IO[SQLException, List[StatusCount]] =
    run(itemRows.filter(_.sourceId == lift(source)).groupByMap(_.status)(i => (i.status, count(i.idx))))
      .map(_.map((status, n) => StatusCount(status, n.toInt)).sortBy(_.status.ordinal))

  protected def deliveryCounts(source: SourceId, deliveries: List[DeliveryId]): IO[SQLException, Map[DeliveryId, List[StatusCount]]] =
    if (deliveries.isEmpty) ZIO.succeed(Map.empty)
    else
      run(
        itemRows
          .filter(i => i.sourceId == lift(source) && i.deliveryId.anyOf(lift(deliveries.map(_.toLong))))
          .groupByMap(i => (i.deliveryId, i.status))(i => (i.deliveryId, i.status, count(i.idx)))
      ).map(_.groupMap(_._1)((_, status, n) => StatusCount(status, n.toInt)).view.mapValues(_.sortBy(_.status.ordinal)).toMap)
}

object IngestQueries {

  /** The statuses of items a re-map processes again; the others are final. */
  val Remappable: List[String] = List(ItemStatus.Skipped, ItemStatus.Failed, ItemStatus.Duplicate, ItemStatus.Pending).map(_.toString)
}
