package online.walletstate.icons.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import online.walletstate.icons.api.*
import online.walletstate.icons.domain.Icon
import zio.*

import java.sql.SQLException

trait IconsQueries {
  val quill: WalletStateQuill
  import quill.*

  // The row type is not named after its table, so the one table name is given here.
  protected inline def iconRows = quote(querySchema[IconRow]("icons"))

  /** Inserts the icon unless the wallet (or the global library) already holds that id; the number of rows inserted. */
  protected def insertIcon(row: IconRow): IO[SQLException, Long] = run(iconRows.insertValue(lift(row)).onConflictIgnore)

  /** The icons RLS shows, globals first, each group in upload order. */
  protected def visibleIcons: IO[SQLException, List[Icon]] =
    run(query[Icon].sortBy(i => (i.createdAt, i.id))).map(rows => rows.filter(_.walletId.isEmpty) ++ rows.filter(_.walletId.isDefined))

  protected def globalIcons: IO[SQLException, List[Icon]] =
    run(query[Icon].filter(_.walletId.isEmpty).sortBy(i => (i.createdAt, i.id)))

  /** The icon with the id that RLS shows; a global one wins over a wallet's copy of the same picture. */
  protected def visibleIcon(id: IconId): IO[SQLException, Option[Icon]] =
    run(query[Icon].filter(_.id == lift(id))).map(_.sortBy(_.walletId.isDefined).headOption)

  protected def visibleIconIds(ids: List[IconId]): IO[SQLException, Set[IconId]] =
    if (ids.isEmpty) ZIO.succeed(Set.empty)
    else run(query[Icon].filter(i => liftQuery(ids).contains(i.id)).map(_.id)).map(_.toSet)

  protected def globalIconIds(ids: List[IconId]): IO[SQLException, Set[IconId]] =
    if (ids.isEmpty) ZIO.succeed(Set.empty)
    else run(query[Icon].filter(i => liftQuery(ids).contains(i.id) && i.walletId.isEmpty).map(_.id)).map(_.toSet)

  /** The wallet's own copy of the id, never a global one. */
  protected def ownIcon(wallet: WalletId, id: IconId): IO[SQLException, Option[Icon]] =
    run(query[Icon].filter(i => i.id == lift(id) && i.walletId.exists(_ == lift(wallet)))).map(_.headOption)

  protected def globalIcon(id: IconId): IO[SQLException, Option[Icon]] =
    run(query[Icon].filter(i => i.id == lift(id) && i.walletId.isEmpty)).map(_.headOption)

  protected def ownIconCount(wallet: WalletId): IO[SQLException, Long] =
    run(query[Icon].filter(_.walletId.exists(_ == lift(wallet))).size)

  protected def globalIconCount: IO[SQLException, Long] = run(query[Icon].filter(_.walletId.isEmpty).size)

  protected def updateOwnIcon(wallet: WalletId, id: IconId, edit: IconEdit): IO[SQLException, Long] =
    run(
      query[Icon]
        .filter(i => i.id == lift(id) && i.walletId.exists(_ == lift(wallet)))
        .update(_.purposes -> lift(edit.purposes), _.keywords -> lift(edit.keywords))
    )

  protected def updateGlobalIcon(id: IconId, edit: IconEdit): IO[SQLException, Long] =
    run(
      query[Icon]
        .filter(i => i.id == lift(id) && i.walletId.isEmpty)
        .update(_.purposes -> lift(edit.purposes), _.keywords -> lift(edit.keywords))
    )

  /** The bytes of the icon with the id that RLS shows, a global one first. */
  protected def iconFile(id: IconId): IO[SQLException, Option[IconFile]] =
    run(iconRows.filter(_.id == lift(id)).map(r => (r.walletId, r.contentType, r.content))).map(
      _.sortBy(_._1.isDefined).headOption.map((_, tpe, bytes) => IconFile(tpe, Chunk.fromArray(bytes)))
    )

  /** Serializes the writes of one wallet's icons (`Some`) or of the global library (`None`) until the transaction ends. */
  protected def lockIcons(wallet: Option[WalletId]): IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(IconsQueries.LockKey)},
                                 hashtext(${lift(wallet.fold("global")(_.toLong.toString))}::text))) AS locked""".as[Query[Int]]
      )
    ).unit
}

object IconsQueries {
  val LockKey: Int = 7350004
}
