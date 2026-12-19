package online.walletstate.wallets.folders.db

import online.walletstate.wallets.api.FolderId
import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.folders.domain.*
import zio.*

import java.sql.SQLException

trait FoldersQueries {
  val quill: WalletStateQuill
  import quill.*

  /** Serializes writes to one wallet's tree of a kind until the transaction ends; the wallet comes from the transaction's setting. */
  protected def lockTree(kind: FolderKind): IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(FoldersQueries.LockKey)},
                                 hashtext(current_setting('app.wallet_id', true) || ':' || ${lift(kind.toString)}))) AS locked""".as[Query[Int]]
      )
    ).unit

  /** Every folder of the kind that RLS lets the transaction see, in no particular order. */
  protected def foldersOfKind(kind: FolderKind): IO[SQLException, List[Folder]] =
    run(query[Folder].filter(_.kind == lift(kind)))

  /** The folders among `ids` that RLS shows and all their descendants, in no particular order. */
  protected def foldersWithDescendants(ids: List[FolderId]): IO[SQLException, List[Folder]] =
    run(
      quote(
        sql"""WITH RECURSIVE tree AS (
                  SELECT * FROM folders WHERE id = ANY(${lift(ids.map(_.toLong))}::bigint[])
                  UNION
                  SELECT f.* FROM folders f JOIN tree t ON f.wallet_id = t.wallet_id AND f.parent_id = t.id
                )
                SELECT wallet_id, id, kind, parent_id, name, idx FROM tree""".as[Query[Folder]]
      )
    )

  protected def folderKind(id: FolderId): IO[SQLException, Option[FolderKind]] =
    run(query[Folder].filter(_.id == lift(id)).map(_.kind)).map(_.headOption)

  protected def insertFolder(f: Folder): IO[SQLException, Unit] = run(query[Folder].insertValue(lift(f))).unit

  protected def renameFolderRow(id: FolderId, name: FolderName): IO[SQLException, Option[Folder]] =
    run(query[Folder].filter(_.id == lift(id)).update(_.name -> lift(name))).flatMap {
      case 0 => ZIO.none
      case _ => run(query[Folder].filter(_.id == lift(id))).map(_.headOption)
    }

  protected def placeFolderRow(f: Folder): IO[SQLException, Unit] =
    run(query[Folder].filter(_.id == lift(f.id)).update(_.parentId -> lift(f.parentId), _.idx -> lift(f.idx))).unit

  protected def deleteFolderRow(id: FolderId): IO[SQLException, Unit] = run(query[Folder].filter(_.id == lift(id)).delete).unit
}

object FoldersQueries {
  val LockKey: Int = 7350002
}
