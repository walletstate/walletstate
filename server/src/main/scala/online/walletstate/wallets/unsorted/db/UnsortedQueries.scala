package online.walletstate.wallets.unsorted.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import online.walletstate.common.paging.{Cursor, Direction, PageRequest}
import online.walletstate.wallets.api.{AccountId, Amount, AssetId, EntryId}
import online.walletstate.wallets.entries.domain.EntryKey
import online.walletstate.wallets.unsorted.domain.*
import zio.*

import java.sql.SQLException
import java.time.Instant

/** The columns of `postings` the queue reads: the entries are the entries area's, which loads them. */
final case class UnsortedPosting(
    walletId: WalletId,
    entryId: EntryId,
    idx: Int,
    datetime: Instant,
    accountId: AccountId,
    assetId: AssetId,
    amount: Amount
)

final case class PairRow(outgoing: EntryId, incoming: EntryId)

trait UnsortedQueries {
  val quill: WalletStateQuill
  import quill.*

  private inline def postingRows = quote(querySchema[UnsortedPosting]("postings"))
  private inline def mergeRows   = quote(query[EntryMerge])
  private inline def dismissals  = quote(query[UnsortedDismissal])

  // ---- the queue

  /** Up to `limit + 1` entries with a posting on `unsorted` past the cursor in its direction, newest first being the list order. */
  protected def queueKeys(unsorted: AccountId, page: PageRequest[EntryKey]): IO[SQLException, List[EntryKey]] = {
    val fetch            = page.limit + 1
    inline def entriesOn = postingRows.filter(_.accountId == lift(unsorted)).map(p => (p.datetime, p.entryId))
    page.cursor match {
      case None =>
        run(entriesOn.distinct.sortBy(k => (k._1, k._2))(using Ord(Ord.desc, Ord.desc)).take(lift(fetch)))
      case Some(Cursor(key, Direction.Forward)) =>
        run(
          entriesOn
            .filter(k => before(k._1, k._2)(lift(key.datetime), lift(key.id)))
            .distinct
            .sortBy(k => (k._1, k._2))(using Ord(Ord.desc, Ord.desc))
            .take(lift(fetch))
        )
      case Some(Cursor(key, Direction.Backward)) =>
        run(
          entriesOn
            .filter(k => after(k._1, k._2)(lift(key.datetime), lift(key.id)))
            .distinct
            .sortBy(k => (k._1, k._2))(using Ord(Ord.asc, Ord.asc))
            .take(lift(fetch))
        )
    }
  }.map(_.map((at, id) => EntryKey(at, id)))

  protected def queueSize(unsorted: AccountId): IO[SQLException, Long] =
    run(postingRows.filter(_.accountId == lift(unsorted)).map(_.entryId).distinct.size)

  /** The sums of the postings on `unsorted` per asset, zero sums left out. */
  protected def unsortedBalances(unsorted: AccountId): IO[SQLException, List[UnsortedBalance]] =
    run(
      postingRows
        .filter(_.accountId == lift(unsorted))
        .groupByMap(_.assetId)(p => (p.assetId, p.amount.total))
        .filter(r => r._2 != lift(Amount.unchecked(BigDecimal(0))))
        .sortBy(_._1)
    ).map(_.map((asset, amount) => UnsortedBalance(asset, amount)))

  // ---- pairs

  /**
   * The pairs of entries whose postings on `unsorted` are in one asset, opposite and at most `window` seconds apart, that were not dismissed and are
   * not merged transfers, the newest outgoing entry first and then the closest in time. Whether they are halves of a pair is the domain's rule; the
   * join only narrows the entries down.
   */
  protected def pairRows(unsorted: AccountId, window: Long, limit: Int, offset: Int): IO[SQLException, List[PairRow]] =
    run(
      quote(
        sql"""SELECT o.entry_id AS outgoing, i.entry_id AS incoming
                FROM postings o
                JOIN postings i ON i.wallet_id = o.wallet_id AND i.account_id = o.account_id AND i.asset_id = o.asset_id AND i.amount = -o.amount
                 AND i.datetime BETWEEN o.datetime - ${lift(window)}::bigint * interval '1 second'
                                    AND o.datetime + ${lift(window)}::bigint * interval '1 second'
               WHERE o.account_id = ${lift(unsorted)}::bigint AND o.amount > 0
                 AND NOT EXISTS (SELECT 1 FROM unsorted_dismissals d
                                  WHERE d.wallet_id = o.wallet_id AND d.outgoing_id = o.entry_id AND d.incoming_id = i.entry_id)
                 AND NOT EXISTS (SELECT 1 FROM entry_merges m
                                  WHERE m.wallet_id = o.wallet_id AND (m.entry_id = o.entry_id OR m.entry_id = i.entry_id))
               ORDER BY o.datetime DESC, o.entry_id DESC, abs(extract(epoch FROM i.datetime - o.datetime)), i.entry_id
               LIMIT ${lift(limit)}::int OFFSET ${lift(offset)}::int""".as[Query[PairRow]]
      )
    )

  /** The entries other than `entry` with a posting on `unsorted` that cancels one of the entry's, at most `window` seconds away. */
  protected def neighbourIds(entry: EntryId, unsorted: AccountId, window: Long): IO[SQLException, List[EntryId]] =
    run(
      quote(
        sql"""SELECT DISTINCT q.entry_id
                FROM postings p
                JOIN postings q ON q.wallet_id = p.wallet_id AND q.account_id = p.account_id AND q.asset_id = p.asset_id AND q.amount = -p.amount
                 AND q.entry_id <> p.entry_id
                 AND q.datetime BETWEEN p.datetime - ${lift(window)}::bigint * interval '1 second'
                                    AND p.datetime + ${lift(window)}::bigint * interval '1 second'
               WHERE p.entry_id = ${lift(entry)}::bigint AND p.account_id = ${lift(unsorted)}::bigint""".as[Query[EntryId]]
      )
    )

  protected def dismissalsAmong(ids: List[EntryId]): IO[SQLException, List[UnsortedDismissal]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else run(dismissals.filter(d => d.outgoingId.anyOf(lift(ids.map(_.toLong))) && d.incomingId.anyOf(lift(ids.map(_.toLong)))))

  protected def insertDismissal(d: UnsortedDismissal): IO[SQLException, Unit] = run(dismissals.insertValue(lift(d)).onConflictIgnore).unit

  // ---- merges

  /** The entries among `ids` that are merged transfers. */
  protected def mergedAmong(ids: List[EntryId]): IO[SQLException, Set[EntryId]] =
    if (ids.isEmpty) ZIO.succeed(Set.empty)
    else run(mergeRows.filter(m => m.entryId.anyOf(lift(ids.map(_.toLong)))).map(_.entryId)).map(_.toSet)

  protected def mergeOf(entry: EntryId): IO[SQLException, Option[EntryMerge]] =
    run(mergeRows.filter(_.entryId == lift(entry))).map(_.headOption)

  protected def insertMerge(m: EntryMerge): IO[SQLException, Unit] = run(mergeRows.insertValue(lift(m))).unit

  protected def deleteMerge(entry: EntryId): IO[SQLException, Unit] = run(mergeRows.filter(_.entryId == lift(entry)).delete).unit

  /** Up to `limit + 1` merges past the cursor in its direction, latest first being the list order; with `of`, the merge that entry was a half of. */
  protected def mergePage(of: Option[EntryId], page: PageRequest[MergeKey]): IO[SQLException, List[EntryMerge]] = {
    val fetch      = page.limit + 1
    val restrict   = of.isDefined
    val entry      = of.getOrElse(EntryId.fromLong(0L))
    inline def sel = mergeRows.filter(m => !lift(restrict) || m.entryId == lift(entry) || m.absorbedId == lift(entry))
    page.cursor match {
      case None =>
        run(sel.sortBy(m => (m.mergedAt, m.entryId))(using Ord(Ord.desc, Ord.desc)).take(lift(fetch)))
      case Some(Cursor(key, Direction.Forward)) =>
        run(
          sel
            .filter(m => before(m.mergedAt, m.entryId)(lift(key.mergedAt), lift(key.entry)))
            .sortBy(m => (m.mergedAt, m.entryId))(using Ord(Ord.desc, Ord.desc))
            .take(lift(fetch))
        )
      case Some(Cursor(key, Direction.Backward)) =>
        run(
          sel
            .filter(m => after(m.mergedAt, m.entryId)(lift(key.mergedAt), lift(key.entry)))
            .sortBy(m => (m.mergedAt, m.entryId))(using Ord(Ord.asc, Ord.asc))
            .take(lift(fetch))
        )
    }
  }
}
